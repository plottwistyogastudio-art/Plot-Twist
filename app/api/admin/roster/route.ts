import { NextResponse } from "next/server";
import { requireAdmin, forbidden } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase";
import { rosterFor } from "@/lib/coach";

// GET ?key=  who was booked and who was checked in for a class (to recheck a coach's fee)
export async function GET(req: Request) {
  const admin = await requireAdmin(req);
  if (!admin) return forbidden();
  const key = new URL(req.url).searchParams.get("key") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}_\d{2}:\d{2}$/.test(key)) return NextResponse.json({ error: "Bad class." }, { status: 400 });
  return NextResponse.json({ people: await rosterFor(key) });
}

// POST { key, bookingId, checked }  the studio fixes a check-in at any time. The fee is worked out from check-ins, so it follows.
export async function POST(req: Request) {
  const admin = await requireAdmin(req);
  if (!admin) return forbidden();
  const body = await req.json().catch(() => ({}));
  const id = String(body?.bookingId ?? "");
  const db = supabaseAdmin();
  const { data: b } = await db.from("bookings").select("id,class_key,status").eq("id", id).maybeSingle();
  if (!b || b.status !== "booked" || b.class_key !== String(body?.key ?? "")) return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  await db.from("bookings").update({ checked_in_at: body?.checked ? new Date().toISOString() : null }).eq("id", id);
  return NextResponse.json({ ok: true });
}
