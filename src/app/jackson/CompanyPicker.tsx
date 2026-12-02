"use client";
import { useState } from "react";
export default function CompanyPicker({ companies }: { companies: { id: number; name: string }[] }) {
  const [id, setId] = useState<number | "">(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  if (!companies.length) return <div className="card muted">No companies have been set up yet. Please contact FRX to be added, then check back.</div>;
  return <div className="card"><b>Which company are you with?</b><div className="muted">Choose once; it is saved to your email. If your company isn't listed, contact FRX.</div>
    {err && <div className="err">{err}</div>}
    <select value={id} onChange={e => setId(e.target.value ? +e.target.value : "")}><option value="">Select your company</option>{companies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
    <button disabled={busy || id === ""} onClick={async () => { setBusy(true); const r = await fetch("/api/jackson/company", { method: "POST", body: JSON.stringify({ companyId: id }) }); if (r.ok) location.reload(); else { setErr((await r.json()).error); setBusy(false); } }}>Save company</button></div>;
}
