import { NextResponse } from "next/server";
import { getUser, supabaseAdmin } from "@/lib/supabase";
import { getPoints } from "@/lib/points";
import { canJoin, jakartaToday, registeredCounts, type MemberEvent } from "@/lib/events";
import type { TierId } from "@/data/points";

// Upcoming member events and whether this member can join / is registered.
export async function GET(req: Request) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const db = supabaseAdmin();
  const [pts, { data: events }] = await Promise.all([
    getPoints(user.id),
    db.from("member_events").select("*").eq("active", true).gte("event_date", jakartaToday()).order("event_date").order("event_time"),
  ]);
  const list = (events ?? []) as MemberEvent[];
  const ids = list.map((e) => e.id);
  const [counts, { data: mine }] = await Promise.all([
    registeredCounts(ids),
    ids.length ? db.from("member_event_registrations").select("event_id").eq("user_id", user.id).in("event_id", ids) : Promise.resolve({ data: [] as { event_id: string }[] }),
  ]);
  const mineSet = new Set((mine ?? []).map((r) => r.event_id));
  const tier = pts.tier.id as TierId;
  return NextResponse.json({
    tier, tierName: pts.tier.name,
    events: list.map((e) => ({
      id: e.id, title: e.title, kind: e.kind, date: e.event_date, time: e.event_time, place: e.place, description: e.description,
      minTier: e.min_tier, price: e.price, left: Math.max(0, e.spots - (counts.get(e.id) ?? 0)),
      allowed: canJoin(tier, e), registered: mineSet.has(e.id),
    })),
  });
}
