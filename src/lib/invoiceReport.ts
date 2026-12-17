import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { invoiceLines, type Line } from "./invoices";
import { sendMail } from "./mail";
import { money, fmtDate } from "./time";
const q = (s: string) => `"${String(s).replace(/"/g, '""')}"`;
export const monthName = (m: string) => new Date(m + "-01T12:00:00Z").toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
export function invoiceCsv(lines: Line[]) {
  return "Family,Date,Student,Grade,Lunch,Price\n" + lines.map(r => [q(r.email), r.lunch_date, q(r.student), q(r.grade || ""), q(r.item_name), (r.price_cents / 100).toFixed(2)].join(",")).join("\n") + "\n";
}
/** One-document month-end invoice: every charged order grouped by family, with family subtotals and a grand total. */
export async function invoicePdf(lines: Line[], month: string, school: string) {
  const pdf = await PDFDocument.create(); const font = await pdf.embedFont(StandardFonts.Helvetica); const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const W = 612, H = 792, M = 50; let page = pdf.addPage([W, H]); let y = H - M;
  const ascii = (s: string) => s.replace(/[^\x20-\x7e]/g, "?");
  const text = (s: string, x: number, f = font, size = 10) => page.drawText(ascii(s), { x, y, size, font: f, color: rgb(0.11, 0.11, 0.1) });
  const right = (s: string, x: number, f = font, size = 10) => text(s, x - f.widthOfTextAtSize(ascii(s), size), f, size);
  const need = (h: number) => { if (y - h < M) { page = pdf.addPage([W, H]); y = H - M; } };
  text("FRX School Lunch - Month-End Invoice", M, bold, 16); y -= 20;
  text(`${school}  |  ${monthName(month)}`, M, font, 11); y -= 14;
  text(`Generated ${new Date().toISOString().slice(0, 10)}`, M, font, 9); y -= 24;
  const fams = [...new Set(lines.map(l => l.email))].sort(); let grand = 0;
  for (const e of fams) {
    const ls = lines.filter(l => l.email === e); const sub = ls.reduce((a, l) => a + l.price_cents, 0); grand += sub;
    need(40); text(e, M, bold, 11); y -= 15;
    for (const l of ls) { need(14); text(fmtDate(l.lunch_date), M + 10); text(l.grade ? `${l.student} (Gr ${l.grade})` : l.student, M + 150); text(l.item_name, M + 320); right(money(l.price_cents), W - M); y -= 13; }
    need(20); text("Family total", M + 320, bold); right(money(sub), W - M, bold); y -= 22;
  }
  need(30); page.drawLine({ start: { x: M, y: y + 8 }, end: { x: W - M, y: y + 8 }, thickness: 1, color: rgb(0.2, 0.2, 0.2) });
  text(`Grand total (${fams.length} families, ${lines.length} orders)`, M, bold, 12); right(money(grand), W - M, bold, 12);
  return Buffer.from(await pdf.save());
}
/** Emails the admin the month-end invoice for one school (all paid invoices for the month) as CSV and PDF. */
export async function emailAdminInvoice(month: string, school: { id: string; name: string }, failed: { email: string; error: string }[] = []) {
  const lines = await invoiceLines(month, school.id); if (!lines.length) return false;
  const total = lines.reduce((a, l) => a + l.price_cents, 0); const fams = new Set(lines.map(l => l.email)).size;
  const famList = [...new Set(lines.map(l => l.email))].sort().map(e => {
    const ls = lines.filter(l => l.email === e); const kids = [...new Set(ls.map(l => l.grade ? `${l.student} (Gr ${l.grade})` : l.student))].sort();
    return `- ${e}: ${kids.join(", ")} - ${ls.length} orders, ${money(ls.reduce((a, l) => a + l.price_cents, 0))}`;
  }).join("\n");
  const base = `frx-invoice-${month}-${school.id}`;
  const body = `Month-end invoice for ${school.name}, ${monthName(month)}.\n\n${fams} families charged, ${lines.length} orders, ${money(total)} total.\n\nFamilies (parent email: children):\n${famList}\n\nThe full list of orders is attached as a PDF and a CSV.` +
    (failed.length ? `\n\nCharges that failed this run (not included):\n${failed.map(f => `- ${f.email}: ${f.error}`).join("\n")}` : "");
  return sendMail(process.env.INVOICE_REPORT_TO || "admin@frxskishq.com", `FRX Lunch month-end invoice: ${school.name}, ${monthName(month)}`, body,
    { attachments: [{ filename: base + ".pdf", content: await invoicePdf(lines, month, school.name) }, { filename: base + ".csv", content: invoiceCsv(lines) }] });
}
