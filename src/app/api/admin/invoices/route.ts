import { isAdmin } from "@/lib/auth"; import { schoolById } from "@/lib/schools"; import { invoiceLines } from "@/lib/invoices";
export async function GET(req: Request) {
  if (!(await isAdmin())) return new Response("Forbidden", { status: 403 });
  const u = new URL(req.url); const month = u.searchParams.get("month") || ""; const sc = schoolById(u.searchParams.get("school"));
  if (!/^\d{4}-\d{2}$/.test(month) || !sc) return new Response("Bad request", { status: 400 });
  const q = (s: string) => `"${String(s).replace(/"/g, '""')}"`;
  const rows = await invoiceLines(month, sc.id);
  const csv = "Family,Date,Student,Lunch,Price,Refunded\n" + rows.map(r => [q(r.email), r.lunch_date, q(r.student), q(r.item_name), (r.price_cents / 100).toFixed(2), r.refunded ? "yes" : ""].join(",")).join("\n") + "\n";
  return new Response(csv, { headers: { "Content-Type": "text/csv", "Content-Disposition": `attachment; filename="frx-invoice-${month}-${sc.id}.csv"` } });
}
