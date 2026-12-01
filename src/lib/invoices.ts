import { db } from "./db";
// Orders on an invoice: matched by the payment id stored when billed; older orders without one fall back to the family's earliest paid invoice for that school covering their month (same rule as refunds).
export async function invoiceLines(month: string, school: string) {
  const p = await db();
  return (await p.query(`select * from (select o.lunch_date, o.item_name, o.price_cents, o.refunded_at is not null refunded, s.name student, f.email,
      coalesce(o.square_payment_id, (select i.square_payment_id from invoices i where i.family_id=o.family_id and i.school=o.school and i.status='paid' and i.month>=to_char(o.lunch_date,'YYYY-MM') order by i.month limit 1)) pid
    from orders o join students s on s.id=o.student_id join families f on f.id=o.family_id where o.school=$2 and o.billed_at is not null) x
    where pid in (select square_payment_id from invoices where month=$1 and school=$2 and status='paid' and square_payment_id is not null)
    order by email, lunch_date, student`, [month, school])).rows as { lunch_date: string; item_name: string; price_cents: number; refunded: boolean; student: string; email: string }[];
}
