import { db } from "@/lib/db"; import { isAdmin, setSession, clearSession } from "@/lib/auth"; import { SCHOOLS, schoolById } from "@/lib/schools"; import { chargeCard, refundPayment } from "@/lib/square"; import { sendMail } from "@/lib/mail"; import { sendKitchenReport } from "@/lib/report"; import { money, fmtDate } from "@/lib/time"; import { invoiceEmail } from "@/lib/invoiceEmail"; import { emailAdminInvoice } from "@/lib/invoiceReport";
export async function POST(req: Request) {
  const b = await req.json();
  if (b.action === "login") { if (b.password && b.password === process.env.ADMIN_PASSWORD) { await setSession("a", "admin"); return Response.json({ ok: true }); } return Response.json({ error: "Wrong password" }, { status: 401 }); }
  if (!(await isAdmin())) return Response.json({ error: "Forbidden" }, { status: 403 });
  if (b.action === "logout") { await clearSession(); return Response.json({ ok: true }); }
  const p = await db();
  if (b.action === "emailReport") { if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date)) return Response.json({ error: "Bad date" }, { status: 400 }); const ok = await sendKitchenReport(b.date); return ok ? Response.json({ ok: true }) : Response.json({ error: "Email failed" }, { status: 500 }); }
  if (b.action === "emailInvoice") { // re-sends the stored month-end invoice (CSV + PDF) to the admin address; charges nothing
    const sc = schoolById(b.school); if (!sc || !/^\d{4}-\d{2}$/.test(b.month)) return Response.json({ error: "Bad request" }, { status: 400 });
    const ok = await emailAdminInvoice(b.month, sc); return ok ? Response.json({ ok: true }) : Response.json({ error: "No paid invoices for that month, or the email failed" }, { status: 400 });
  }
  if (b.action === "price") { await p.query("update menu_items set price_cents=$2, name=$3, active=$4 where id=$1", [b.id, b.price_cents, b.name, b.active]); return Response.json({ ok: true }); }
  if (b.action === "updateOrder" || b.action === "deleteOrder" || b.action === "refundOrder") {
    const o = (await p.query("select * from orders where id=$1", [Number(b.id)])).rows[0]; if (!o) return Response.json({ error: "Order not found" }, { status: 404 });
    const fam = (await p.query("select email from families where id=$1", [o.family_id])).rows[0];
    const stu = (await p.query("select name from students where id=$1", [o.student_id])).rows[0]?.name || "your student";
    if (b.action === "updateOrder") {
      if (o.billed_at) return Response.json({ error: "Already billed; refund it instead" }, { status: 400 });
      const m = (await p.query("select * from menu_items where id=$1", [Number(b.menuItemId)])).rows[0]; if (!m) return Response.json({ error: "Bad menu item" }, { status: 400 });
      await p.query("update orders set menu_item_id=$2, item_name=$3, price_cents=$4 where id=$1", [o.id, m.id, m.name, m.price_cents]);
      await sendMail(fam.email, `FRX Lunch order changed for ${fmtDate(o.lunch_date)}`, `Your order for ${stu} on ${fmtDate(o.lunch_date)} was changed by FRX staff.\nWas: ${o.item_name} ${money(o.price_cents)}\nNow: ${m.name} ${money(m.price_cents)}\nYou'll be billed the new price at month-end.`); return Response.json({ ok: true });
    }
    if (b.action === "deleteOrder") {
      if (o.billed_at && !o.refunded_at) return Response.json({ error: "Already billed; refund it first" }, { status: 400 });
      await p.query("delete from orders where id=$1", [o.id]);
      if (!o.refunded_at) await sendMail(fam.email, `FRX Lunch order cancelled for ${fmtDate(o.lunch_date)}`, `Your order for ${stu} on ${fmtDate(o.lunch_date)} (${o.item_name}, ${money(o.price_cents)}) was cancelled by FRX staff. You will not be billed for it.`);
      return Response.json({ ok: true });
    }
    if (!o.billed_at) return Response.json({ error: "Not billed yet; just remove the order" }, { status: 400 });
    if (o.refunded_at) return Response.json({ error: "Already refunded" }, { status: 400 });
    // Orders billed since payment ids were recorded know their payment; older ones fall back to the family's earliest paid invoice for that month or later.
    let paymentId: string | null = o.square_payment_id;
    if (!paymentId) paymentId = (await p.query("select square_payment_id from invoices where family_id=$1 and school=$3 and status='paid' and month>=to_char($2::date,'YYYY-MM') order by month limit 1", [o.family_id, o.lunch_date, o.school])).rows[0]?.square_payment_id ?? null;
    if (!paymentId) return Response.json({ error: "No paid invoice found for this order" }, { status: 400 });
    const r = await refundPayment({ paymentId, cents: o.price_cents, key: `frx-refund-${o.id}`, reason: "FRX School Lunch order refund" });
    if (!r.ok) return Response.json({ error: "Refund failed: " + (r as any).error }, { status: 400 });
    await p.query("update orders set refunded_cents=price_cents, refunded_at=now() where id=$1", [o.id]);
    await sendMail(fam.email, "FRX Lunch refund", `Refunded ${money(o.price_cents)} for ${o.item_name} on ${fmtDate(o.lunch_date)}.`);
    return Response.json({ ok: true });
  }
  if (b.action === "bill") { // month = YYYY-MM; bills all unbilled orders up to the end of that month, once per family per school. No school = each school in turn, billed separately.
    const month: string = b.month; if (!/^\d{4}-\d{2}$/.test(month)) return Response.json({ error: "Bad month" }, { status: 400 });
    const targets = b.school ? [schoolById(b.school)].filter(Boolean) as typeof SCHOOLS[number][] : [...SCHOOLS];
    if (!targets.length) return Response.json({ error: "Bad school" }, { status: 400 });
    const results: any[] = [];
    for (const sc of targets) {
      const fams = (await p.query(`select f.*, sum(o.price_cents)::int total from families f join orders o on o.family_id=f.id where o.school=$2 and o.billed_at is null and o.refunded_at is null and to_char(o.lunch_date,'YYYY-MM')<=$1 group by f.id`, [month, sc.id])).rows;
      for (const f of fams) {
        const done = await p.query("select 1 from invoices where family_id=$1 and month=$2 and school=$3 and status='paid'", [f.id, month, sc.id]);
        if (done.rowCount) continue;
        const r = await chargeCard({ customerId: f.square_customer_id, cardId: f.square_card_id, cents: f.total, key: `frx-${f.id}-${month}-${sc.id}`, note: `FRX School Lunch ${sc.name} ${month}` });
        await p.query("insert into invoices(family_id,month,school,total_cents,status,square_payment_id) values($1,$2,$3,$4,$5,$6) on conflict(family_id,month,school) do update set status=excluded.status, total_cents=excluded.total_cents, square_payment_id=excluded.square_payment_id", [f.id, month, sc.id, f.total, r.ok ? "paid" : "failed", r.ok ? r.id : null]);
        if (r.ok) {
          const lines = (await p.query(`select o.*, s.name student, s.grade from orders o join students s on s.id=o.student_id where o.family_id=$1 and o.school=$3 and o.billed_at is null and o.refunded_at is null and to_char(o.lunch_date,'YYYY-MM')<=$2 order by lunch_date`, [f.id, month, sc.id])).rows;
          await p.query("update invoices set lines=$4 where family_id=$1 and month=$2 and school=$3", [f.id, month, sc.id, JSON.stringify(lines.map((l: any) => ({ lunch_date: l.lunch_date, item_name: l.item_name, price_cents: l.price_cents, student: l.student, grade: l.grade ?? null, email: f.email })))]);
          await p.query(`update orders set billed_at=now(), square_payment_id=$4 where family_id=$1 and school=$3 and billed_at is null and refunded_at is null and to_char(lunch_date,'YYYY-MM')<=$2`, [f.id, month, sc.id, r.id]);
          const em = invoiceEmail({ month, school: sc.name, lines, total: f.total, paymentId: r.id }); await sendMail(f.email, em.subject, em.text, { html: em.html });
        }
        results.push({ email: f.email, school: sc.name, total: money(f.total), status: r.ok ? "paid" : "failed: " + (r as any).error });
      }
    }
    for (const sc of targets) { // one admin email per school that had new successful charges this run
      if (!results.some(r => r.school === sc.name && r.status === "paid")) continue;
      const failed = results.filter(r => r.school === sc.name && r.status !== "paid").map(r => ({ email: r.email, error: r.status }));
      try { await emailAdminInvoice(month, sc, failed); } catch (e) { console.error("[admin invoice email]", e); }
    }
    return Response.json({ ok: true, results });
  }
  return Response.json({ error: "Bad request" }, { status: 400 });
}
