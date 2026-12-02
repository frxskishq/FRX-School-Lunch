import { db } from "./db";
export type Line = { lunch_date: string; item_name: string; price_cents: number; student: string; grade?: string | null; email: string };
// Orders on one paid invoice, read live: matched by stored payment id; older orders without one fall back to the family's earliest paid invoice for that school covering their month (same rule as refunds). Only used to backfill invoices billed before snapshots existed.
async function liveLines(inv: { family_id: number; school: string; square_payment_id: string }): Promise<Line[]> {
  const p = await db();
  return (await p.query(`select lunch_date, item_name, price_cents, student, grade, email from (select o.lunch_date, o.item_name, o.price_cents, s.name student, s.grade, f.email,
      coalesce(o.square_payment_id, (select i.square_payment_id from invoices i where i.family_id=o.family_id and i.school=o.school and i.status='paid' and i.month>=to_char(o.lunch_date,'YYYY-MM') order by i.month limit 1)) pid
    from orders o join students s on s.id=o.student_id join families f on f.id=o.family_id where o.family_id=$1 and o.school=$2 and o.billed_at is not null) x
    where pid=$3 order by lunch_date, student`, [inv.family_id, inv.school, inv.square_payment_id])).rows;
}
/** Frozen order lines for every paid invoice of a month and school. Invoices from before snapshots existed are backfilled from live data the first time they are read, then frozen. */
export async function invoiceLines(month: string, school: string): Promise<Line[]> {
  const p = await db(); const out: Line[] = [];
  const invs = (await p.query("select id, family_id, school, square_payment_id, lines from invoices where month=$1 and school=$2 and status='paid' and square_payment_id is not null order by id", [month, school])).rows;
  for (const i of invs) {
    let lines: Line[] = i.lines;
    if (!lines) { lines = await liveLines(i); await p.query("update invoices set lines=$2 where id=$1 and lines is null", [i.id, JSON.stringify(lines)]); }
    out.push(...lines);
  }
  return out.sort((a, b) => a.email.localeCompare(b.email) || a.lunch_date.localeCompare(b.lunch_date) || a.student.localeCompare(b.student));
}
