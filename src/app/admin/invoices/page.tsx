import { db } from "@/lib/db"; import { isAdmin } from "@/lib/auth"; import { SCHOOLS } from "@/lib/schools"; import { EmailInvoiceButton } from "../Client"; import { money, fmtDate } from "@/lib/time"; import { invoiceLines } from "@/lib/invoices";
export const dynamic = "force-dynamic";
export default async function Invoices() {
  if (!(await isAdmin())) return <><h1>FRX staff</h1><a href="/admin">Log in</a></>;
  const p = await db();
  const groups = (await p.query("select month, school, count(*) filter (where status='paid')::int paid, count(*) filter (where status<>'paid')::int failed, coalesce(sum(total_cents) filter (where status='paid'),0)::int total from invoices group by month, school order by month desc, school")).rows;
  const failed = (await p.query("select i.month, i.school, f.email, i.total_cents from invoices i join families f on f.id=i.family_id where i.status<>'paid' order by i.month desc, f.email")).rows;
  const detail = await Promise.all(groups.map(async (g: any) => ({ ...g, lines: await invoiceLines(g.month, g.school) })));
  return <>
    <p className="noprint"><a href="/admin">Back to admin</a></p>
    <h1>Month-end invoices</h1>
    {!groups.length && <div className="card muted">No invoices yet.</div>}
    {detail.map((g: any, idx: number) => { const sc = SCHOOLS.find(s => s.id === g.school); const byFam: Record<string, any[]> = {}; g.lines.forEach((l: any) => (byFam[l.email] ||= []).push(l));
      const yearHead = idx === 0 || detail[idx - 1].month.slice(0, 4) !== g.month.slice(0, 4);
      return <div key={g.month + g.school}>{yearHead && <h2>{g.month.slice(0, 4)}</h2>}<div className="card">
        <div style={{display:"flex",justifyContent:"space-between",gap:8}}><b>{new Date(g.month + "-01T12:00:00Z").toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })}: {sc?.name || g.school}</b><span><EmailInvoiceButton month={g.month} school={g.school} /> <a href={`/api/admin/invoices?month=${g.month}&school=${g.school}`}>Download CSV</a></span></div>
        <div className="muted">{g.paid} families charged, {money(g.total)} total{g.failed ? `, ${g.failed} failed` : ""}</div>
        <details><summary>Orders ({g.lines.length})</summary>
          {Object.entries(byFam).map(([email, ls]) => <div key={email}><b>{email}</b><table><tbody>{ls.map((l: any, i: number) => <tr key={i}><td>{fmtDate(l.lunch_date)}</td><td>{l.student}</td><td>{l.item_name}</td><td>{money(l.price_cents)}</td></tr>)}</tbody></table></div>)}
        </details>
      </div></div>; })}
    {failed.length > 0 && <div className="card"><b>Failed charges</b><table><tbody>{failed.map((f: any, i: number) => <tr key={i}><td>{f.month}</td><td>{f.school}</td><td>{f.email}</td><td>{money(f.total_cents)}</td></tr>)}</tbody></table></div>}
  </>;
}
