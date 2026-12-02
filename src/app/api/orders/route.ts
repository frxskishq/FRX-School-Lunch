import { db } from "@/lib/db"; import { parentId } from "@/lib/auth"; import { isOpenFor } from "@/lib/time"; import { schoolById } from "@/lib/schools"; import { saveCard, squareConfigured } from "@/lib/square"; import { sendMail } from "@/lib/mail"; import { money, fmtDate } from "@/lib/time";
export async function POST(req: Request) {
  const fid = await parentId(); if (!fid) return Response.json({ error: "Not signed in" }, { status: 401 });
  const b = await req.json(); const p = await db();
  const date = String(b.date || ""); const school = schoolById(b.school);
  if (b.action === "order" && !school) return Response.json({ error: "Choose a school" }, { status: 400 });
  if (b.action === "order" && !isOpenFor(date, new Date(), [school!.day])) return Response.json({ error: /^\d{4}-\d{2}-\d{2}$/.test(date) && !isNaN(Date.parse(date)) ? "Ordering is closed for " + fmtDate(date) : "Choose a lunch date" }, { status: 400 });
  switch (b.action) {
    case "student": {
      const n = String(b.name || "").trim(); if (!n) return Response.json({ error: "Name required" }, { status: 400 });
      if (!school) return Response.json({ error: "Choose a school" }, { status: 400 });
      const gr = String(b.grade || "").trim().slice(0, 20); if (!gr) return Response.json({ error: "Grade required" }, { status: 400 });
      await p.query("insert into students(family_id,name,school,grade) values($1,$2,$3,$4)", [fid, n, school.id, gr]); return Response.json({ ok: true });
    }
    case "grade": {
      const gr = String(b.grade || "").trim().slice(0, 20); if (!gr) return Response.json({ error: "Grade required" }, { status: 400 });
      await p.query("update students set grade=$3 where id=$1 and family_id=$2", [Number(b.studentId), fid, gr]); return Response.json({ ok: true });
    }
    case "card": {
      const f = (await p.query("select * from families where id=$1", [fid])).rows[0];
      if (!squareConfigured()) { await p.query("update families set square_card_id=coalesce(square_card_id,'stub-card') where id=$1", [fid]); return Response.json({ ok: true }); }
      if (!b.sourceId) return Response.json({ error: "Missing card token" }, { status: 400 });
      const r = await saveCard({ email: f.email, customerId: f.square_customer_id, sourceId: b.sourceId, key: "fam" + fid });
      if (!r.ok) return Response.json({ error: r.error }, { status: 400 });
      await p.query("update families set square_customer_id=$2, square_card_id=$3 where id=$1", [fid, r.customerId, r.cardId]); return Response.json({ ok: true });
    }
    case "order": {
      const f = (await p.query("select * from families where id=$1", [fid])).rows[0];
      if (!f.square_card_id) return Response.json({ error: "Add a card before ordering" }, { status: 400 });
      const items: { studentId: number; menuItemId: number }[] = b.items || [];
      if (!items.length) return Response.json({ error: "Pick a lunch" }, { status: 400 });
      const c = await p.connect(); let total = 0; const lines: string[] = [];
      try {
        await c.query("begin");
        for (const i of items) {
          const s = await c.query("select name from students where id=$1 and family_id=$2 and school=$3", [i.studentId, fid, school!.id]);
          const m = await c.query("select * from menu_items where id=$1 and active", [i.menuItemId]);
          if (!s.rows[0] || !m.rows[0]) throw new Error("Invalid selection");
          await c.query("insert into orders(family_id,student_id,menu_item_id,item_name,price_cents,lunch_date,school) values($1,$2,$3,$4,$5,$6,$7)", [fid, i.studentId, i.menuItemId, m.rows[0].name, m.rows[0].price_cents, date, school!.id]);
          total += m.rows[0].price_cents; lines.push(`${s.rows[0].name}: ${m.rows[0].name} ${money(m.rows[0].price_cents)}`);
        }
        await c.query("commit");
      } catch (e: any) { await c.query("rollback"); return Response.json({ error: e.message }, { status: 400 }); } finally { c.release(); }
      await sendMail(f.email, `FRX Lunch confirmation for ${fmtDate(date)} (${school!.name})`, lines.join("\n") + `\nTotal ${money(total)}, billed at month-end. Orders are final.`);
      return Response.json({ ok: true });
    }
  }
  return Response.json({ error: "Bad request" }, { status: 400 });
}
