import { NextResponse } from "next/server";
import { requireAdmin, forbidden } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase";
import { cleanCatalog, getCatalog, redeemedCounts, saveCatalog } from "@/lib/rewards";

const bad = (error: string) => NextResponse.json({ error }, { status: 400 });

export async function GET(req: Request) {
  if (!(await requireAdmin(req))) return forbidden();
  const db = supabaseAdmin();
  const [catalog, counts, { data: rows, error }] = await Promise.all([
    getCatalog(), redeemedCounts(),
    db.from("point_ledger").select("id,user_id,delta,kind,reward_title,status,note,admin_email,created_at").order("created_at", { ascending: false }).limit(100),
  ]);
  if (error) return NextResponse.json({ error: "Could not load. Did you run the points SQL in Supabase? (end of supabase/schema.sql)" }, { status: 500 });
  const ids = [...new Set((rows ?? []).map((r) => r.user_id))];
  const { data: profs } = ids.length ? await db.from("profiles").select("id,full_name,email,whatsapp").in("id", ids) : { data: [] };
  type Prof = { id: string; full_name: string | null; email: string | null; whatsapp: string | null };
  const who = new Map(((profs ?? []) as Prof[]).map((p) => [p.id, p]));
  return NextResponse.json({
    rewards: catalog.map((r) => ({ ...r, redeemed: counts.get(r.id) ?? 0 })),
    ledger: (rows ?? []).map((r) => ({ ...r, name: who.get(r.user_id)?.full_name ?? who.get(r.user_id)?.email ?? "Member", whatsapp: who.get(r.user_id)?.whatsapp ?? null })),
  });
}

// { action: "save", rewards: [...] }   { action: "handed", id }   { action: "adjust", email, delta, note }
export async function POST(req: Request) {
  const admin = await requireAdmin(req);
  if (!admin) return forbidden();
  const b = await req.json().catch(() => null);
  if (!b) return bad("Bad request.");
  const db = supabaseAdmin();

  if (b.action === "save") {
    const c = cleanCatalog(b.rewards);
    if (c.error) return bad(c.error);
    const { error } = await saveCatalog(c.list!, admin.email!);
    return error ? bad("Could not save.") : NextResponse.json({ ok: true });
  }
  if (b.action === "handed") {
    const { error } = await db.from("point_ledger").update({ status: "handed" }).eq("id", String(b.id)).eq("status", "pending");
    return error ? bad("Could not update.") : NextResponse.json({ ok: true });
  }
  if (b.action === "adjust") {
    const delta = Math.round(Number(b.delta));
    const email = String(b.email ?? "").trim().toLowerCase();
    const note = String(b.note ?? "").trim().slice(0, 140);
    if (!email) return bad("Type the member's email.");
    if (!Number.isFinite(delta) || delta === 0 || Math.abs(delta) > 100000) return bad("Points must be a whole number, not 0.");
    if (!note) return bad("Add a short reason.");
    const { data: p } = await db.from("profiles").select("id").ilike("email", email).maybeSingle();
    if (!p) return bad("No member with that email.");
    const { error } = await db.from("point_ledger").insert({ user_id: p.id, delta, kind: "adjust", note, admin_email: admin.email });
    return error ? bad("Could not save. Did you run the points SQL in Supabase?") : NextResponse.json({ ok: true });
  }
  return bad("Unknown action.");
}
