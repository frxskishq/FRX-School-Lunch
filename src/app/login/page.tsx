"use client";
import { useState } from "react";
export default function Login() {
  const [email, setEmail] = useState(""); const [loc, setLoc] = useState<"ketchum" | "jackson">("ketchum"); const [msg, setMsg] = useState<any>(null); const [busy, setBusy] = useState(false);
  async function go(e: React.FormEvent) { e.preventDefault(); setBusy(true);
    const r = await fetch("/api/login", { method: "POST", body: JSON.stringify({ email, location: loc }) }); setMsg(await r.json()); setBusy(false); }
  return <>
    <h1>FRX Online Ordering</h1><p className="muted">Choose your location, then sign in with your email. We'll send you a link, no password needed.</p>
    <form className="card" onSubmit={go}>
      <label>Location</label>
      <div style={{display:"flex",gap:8}}>{(["ketchum", "jackson"] as const).map(l => <button type="button" key={l} className={loc === l ? "" : "sec"} style={{marginTop:4}} onClick={() => setLoc(l)}>{l === "ketchum" ? "Ketchum" : "Jackson"}</button>)}</div>
      <div className="muted" style={{marginTop:6}}>{loc === "ketchum" ? "School lunches (Hemingway and Community schools)" : "Catered burrito orders for companies"}</div>
      <label>Email</label><input type="email" required value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" />
      <button disabled={busy}>Email me a sign-in link</button>
      {msg?.ok && <div className="ok" style={{marginTop:12}}>Check your email for the link.{msg.devLink && <> Dev mode: <a href={msg.devLink}>open sign-in link</a></>}</div>}
    </form>
    <p className="muted"><a href="/reminders">Sign up for ordering reminder</a> · <a href="/admin">FRX staff login</a></p>
  </>;
}
