import { db } from "@/lib/db"; import { parentId } from "@/lib/auth";
export async function POST(req: Request) {
  const fid = await parentId(); if (!fid) return Response.json({ error: "Not signed in" }, { status: 401 });
  const b = await req.json(); const p = await db();
  const f = (await p.query("select jackson_company_id from families where id=$1", [fid])).rows[0];
  if (f?.jackson_company_id) return Response.json({ error: "Your company is already set. Contact FRX to change it." }, { status: 400 });
  const r = await p.query("update families set jackson_company_id=$2, location='jackson' where id=$1 and exists (select 1 from jackson_companies where id=$2 and active)", [fid, Number(b.companyId)]);
  return r.rowCount ? Response.json({ ok: true }) : Response.json({ error: "Choose your company" }, { status: 400 });
}
