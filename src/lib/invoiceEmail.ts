import { money, fmtDate } from "./time";
type L = { lunch_date: string; student: string; grade?: string | null; item_name: string; price_cents: number };
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const monthName = (m: string) => new Date(m + "-01T12:00:00Z").toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
/** Itemized invoice + thank-you for one family's month-end charge at one school. */
export function invoiceEmail(o: { month: string; school: string; lines: L[]; total: number; paymentId?: string | null }) {
  const students = [...new Set(o.lines.map(l => l.student))].sort();
  const gl = (s: string) => { const g = o.lines.find(l => l.student === s && l.grade)?.grade; return g ? `${s} (Grade ${g})` : s; };
  const sub = (s: string) => o.lines.filter(l => l.student === s);
  const sum = (ls: L[]) => ls.reduce((a, l) => a + l.price_cents, 0);
  const ref = `FRX-${o.month}-${(o.paymentId || "").slice(-6).toUpperCase() || "INV"}`;
  const thanks = "Thank you for being part of the FRX School Lunch program. We appreciate your support, and we are grateful to feed your family. - The FRX Team";
  const text = [`Invoice ${ref}`, `FRX School Lunch - ${o.school}, ${monthName(o.month)}`, "",
    ...students.flatMap(s => [gl(s), ...sub(s).map(l => `  ${fmtDate(l.lunch_date)}  ${l.item_name}  ${money(l.price_cents)}`), `  Subtotal: ${money(sum(sub(s)))}`, ""]),
    `Total charged to your card on file: ${money(o.total)}`, "", thanks].join("\n");
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#1d1d1b">
<h2 style="margin-bottom:4px">FRX School Lunch invoice</h2>
<div style="color:#666">${esc(o.school)} &middot; ${esc(monthName(o.month))} &middot; ${esc(ref)}</div>
${students.map(s => `<h3 style="margin:18px 0 6px">${esc(gl(s))}</h3><table style="width:100%;border-collapse:collapse">${sub(s).map(l => `<tr><td style="padding:3px 0">${esc(fmtDate(l.lunch_date))}</td><td>${esc(l.item_name)}</td><td style="text-align:right">${money(l.price_cents)}</td></tr>`).join("")}<tr><td colspan="2" style="border-top:1px solid #ccc;padding-top:4px"><b>Subtotal</b></td><td style="border-top:1px solid #ccc;text-align:right"><b>${money(sum(sub(s)))}</b></td></tr></table>`).join("")}
<p style="font-size:18px;margin:20px 0"><b>Total charged to your card on file: ${money(o.total)}</b></p>
<p style="background:#f6f4ec;padding:14px;border-radius:8px">${esc(thanks)}</p></div>`;
  return { subject: `FRX Lunch invoice for ${o.school}, ${monthName(o.month)}`, text, html };
}
