import { db } from "@/lib/db"; import { setSession } from "@/lib/auth"; import { redirect } from "next/navigation";
export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token"); const p = await db();
  const { rows } = await p.query("delete from login_tokens where token=$1 and expires_at>now() returning email, location", [token]);
  if (!rows[0]) redirect("/login");
  const f = await p.query("insert into families(email,location) values($1,$2) on conflict(email) do update set location=coalesce(families.location, excluded.location) returning id, location", [rows[0].email, rows[0].location || "ketchum"]);
  await setSession("p", String(f.rows[0].id)); redirect(f.rows[0].location === "jackson" ? "/jackson" : "/");
}
