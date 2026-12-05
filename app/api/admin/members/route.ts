import { NextResponse } from "next/server";
import { requireAdmin, forbidden } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase";
import { packLabel } from "@/lib/booking-shared";
import { jakartaToday } from "@/lib/leave";

export async function GET(req: Request) {
  if (!(await requireAdmin(req))) return forbidden();
  const q = (new URL(req.url).searchParams.get("q") ?? "").replace(/[%,()]/g, " ").trim();
  const db = supabaseAdmin();
  let query = db.from("profiles").select("id,full_name,email,whatsapp,created_at").order("created_at", { ascending: false }).limit(40);
  if (q) query = query.or(`full_name.ilike.%${q}%,email.ilike.%${q}%,whatsapp.ilike.%${q}%`);
  const { data: members } = await query;
  const ids = (members ?? []).map((m) => m.id);
  const { data: packs } = ids.length
    ? await db.from("credit_packs").select("user_id,package_id,remaining,expires_at").in("user_id", ids).gt("remaining", 0)
    : { data: [] };
  const now = Date.now();
  // Holiday leave: everyone whose leave is running or still to come
  const today = jakartaToday();
  const { data: lv } = await db.from("leaves").select("user_id,start_date,end_date").gte("end_date", today).order("start_date");
  const lvIds = (lv ?? []).map((l) => l.user_id);
  const { data: lvProfiles } = lvIds.length ? await db.from("profiles").select("id,full_name,email").in("id", lvIds) : { data: [] };
  const leaves = (lv ?? []).map((l) => {
    const p = (lvProfiles ?? []).find((x) => x.id === l.user_id);
    return { id: l.user_id, name: p?.full_name ?? p?.email ?? "Member", start: l.start_date as string, end: l.end_date as string, state: today >= l.start_date ? "on" : "planned" };
  });
  return NextResponse.json({
    leaves,
    members: (members ?? []).map((m) => {
      const mine = (packs ?? []).filter((p) => p.user_id === m.id && (!p.expires_at || new Date(p.expires_at).getTime() > now));
      const lm = leaves.find((l) => l.id === m.id);
      return { ...m, credits: mine.reduce((n, p) => n + p.remaining, 0), leave: lm ? { start: lm.start, end: lm.end, state: lm.state } : null, summary: mine.length ? mine.map((p) => `${packLabel(p.package_id)} · ${p.remaining} left`).join(", ") : "No credits" };
    }),
  });
}
