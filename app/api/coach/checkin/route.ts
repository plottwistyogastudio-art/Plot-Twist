import { NextResponse } from "next/server";
import { getUser, supabaseAdmin } from "@/lib/supabase";
import { approvedLink, checkinOpen, classTeacherId } from "@/lib/coach";

// { bookingId, checked }  tick a person off in one of this coach's own classes (1 hour before class until 7 days after)
export async function POST(req: Request) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const link = await approvedLink(user.id);
  if (!link) return NextResponse.json({ error: "Your coach account is not approved yet." }, { status: 403 });
  const body = await req.json().catch(() => null);
  const id = String(body?.bookingId ?? "");
  const db = supabaseAdmin();
  const { data: b } = await db.from("bookings").select("id,class_key,status").eq("id", id).maybeSingle();
  if (!b || b.status !== "booked") return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  if ((await classTeacherId(b.class_key)) !== link.teacherId) return NextResponse.json({ error: "That class is not yours." }, { status: 403 });
  if (!checkinOpen(b.class_key)) return NextResponse.json({ error: "Check-in opens 1 hour before class and closes 7 days after. Ask the studio if you forgot." }, { status: 400 });
  await db.from("bookings").update({ checked_in_at: body?.checked ? new Date().toISOString() : null }).eq("id", id);
  return NextResponse.json({ ok: true });
}
