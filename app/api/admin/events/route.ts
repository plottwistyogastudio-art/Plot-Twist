import { NextResponse } from "next/server";
import { requireAdmin, forbidden } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase";
import type { MemberEvent } from "@/lib/events";

const bad = (error: string) => NextResponse.json({ error }, { status: 400 });

export async function GET(req: Request) {
  if (!(await requireAdmin(req))) return forbidden();
  const db = supabaseAdmin();
  const [{ data: events, error }, { data: regs }] = await Promise.all([
    db.from("member_events").select("*").order("event_date", { ascending: false }).limit(100),
    db.from("member_event_registrations").select("id,event_id,user_id,created_at"),
  ]);
  if (error) return NextResponse.json({ error: "Could not load. Did you run the events SQL in Supabase? (end of supabase/schema.sql)" }, { status: 500 });
  const ids = [...new Set((regs ?? []).map((r) => r.user_id))];
  const { data: profs } = ids.length ? await db.from("profiles").select("id,full_name,email,whatsapp").in("id", ids) : { data: [] };
  type Prof = { id: string; full_name: string | null; email: string | null; whatsapp: string | null };
  const who = new Map(((profs ?? []) as Prof[]).map((p) => [p.id, p]));
  return NextResponse.json({
    events: ((events ?? []) as MemberEvent[]).map((e) => ({
      ...e,
      people: (regs ?? []).filter((r) => r.event_id === e.id).map((r) => ({ id: r.id, name: who.get(r.user_id)?.full_name ?? who.get(r.user_id)?.email ?? "Member", whatsapp: who.get(r.user_id)?.whatsapp ?? null })),
    })),
  });
}

// { action: "save", id?, title, kind, date, time, place, description, minTier, spots, price }
// { action: "active", id, active }   { action: "delete", id }   { action: "remove", regId }
export async function POST(req: Request) {
  if (!(await requireAdmin(req))) return forbidden();
  const b = await req.json().catch(() => null);
  if (!b) return bad("Bad request.");
  const db = supabaseAdmin();

  if (b.action === "save") {
    const title = String(b.title ?? "").trim().slice(0, 100);
    const date = String(b.date ?? "");
    const time = String(b.time ?? "").trim().slice(0, 10);
    const spots = Math.round(Number(b.spots));
    const price = Math.round(Number(b.price || 0));
    if (!title) return bad("Give the event a name.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return bad("Pick a date.");
    if (!time) return bad("Add a start time, for example 17.00.");
    if (!Number.isFinite(spots) || spots < 1 || spots > 500) return bad("Spots must be a whole number from 1.");
    if (!Number.isFinite(price) || price < 0 || price > 100_000_000) return bad("Price must be 0 or more.");
    const row = {
      title, kind: b.kind === "off" ? "off" : "on", event_date: date, event_time: time,
      place: String(b.place ?? "").trim().slice(0, 120) || null, description: String(b.description ?? "").trim().slice(0, 400) || null,
      min_tier: b.minTier === "platinum" ? "platinum" : "gold", spots, price,
    };
    const { error } = b.id ? await db.from("member_events").update(row).eq("id", String(b.id)) : await db.from("member_events").insert(row);
    return error ? bad("Could not save. Did you run the events SQL in Supabase?") : NextResponse.json({ ok: true });
  }
  if (b.action === "active") {
    const { error } = await db.from("member_events").update({ active: b.active === true }).eq("id", String(b.id));
    return error ? bad("Could not update.") : NextResponse.json({ ok: true });
  }
  if (b.action === "delete") {
    const { error } = await db.from("member_events").delete().eq("id", String(b.id));
    return error ? bad("Could not delete.") : NextResponse.json({ ok: true });
  }
  if (b.action === "remove") {
    const { error } = await db.from("member_event_registrations").delete().eq("id", String(b.regId));
    return error ? bad("Could not update.") : NextResponse.json({ ok: true });
  }
  return bad("Unknown action.");
}
