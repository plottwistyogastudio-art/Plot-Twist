import { NextResponse } from "next/server";
import { getUser, supabaseAdmin } from "@/lib/supabase";
import { getPoints } from "@/lib/points";
import { canJoin, jakartaToday, registeredCounts, type MemberEvent } from "@/lib/events";
import type { TierId } from "@/data/points";

// { eventId, action: "register" | "cancel" }
export async function POST(req: Request) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const { eventId, action } = await req.json().catch(() => ({}));
  const db = supabaseAdmin();
  const bad = (message: string) => NextResponse.json({ ok: false, message }, { status: 400 });

  const { data: ev } = await db.from("member_events").select("*").eq("id", String(eventId ?? "")).eq("active", true).maybeSingle<MemberEvent>();
  if (!ev || ev.event_date < jakartaToday()) return bad("This event is not open anymore.");

  if (action === "cancel") {
    await db.from("member_event_registrations").delete().eq("event_id", ev.id).eq("user_id", user.id);
    return NextResponse.json({ ok: true });
  }
  const pts = await getPoints(user.id);
  if (!canJoin(pts.tier.id as TierId, ev)) return bad(ev.min_tier === "platinum" ? "This event is for Lotus members." : "This event is for Goddess and Lotus members.");
  const taken = (await registeredCounts([ev.id])).get(ev.id) ?? 0;
  if (taken >= ev.spots) return bad("Sorry, this event is full.");
  const { error } = await db.from("member_event_registrations").insert({ event_id: ev.id, user_id: user.id });
  if (error && error.code !== "23505") return bad("Could not register. Please try again.");
  // two people taking the last spot at once: the later one steps back
  if (((await registeredCounts([ev.id])).get(ev.id) ?? 0) > ev.spots) {
    await db.from("member_event_registrations").delete().eq("event_id", ev.id).eq("user_id", user.id);
    return bad("Sorry, this event is full.");
  }
  return NextResponse.json({ ok: true });
}
