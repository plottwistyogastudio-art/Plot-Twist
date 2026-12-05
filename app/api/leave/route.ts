import { NextResponse } from "next/server";
import { getUser } from "@/lib/supabase";
import { createLeave, endLeave, getLeave, jakartaToday } from "@/lib/leave";
import { LEAVE_FROM, LEAVE_TO, LEAVE_MIN_DAYS } from "@/data/leave";

// Holiday leave for the signed-in member
export async function GET(req: Request) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const today = jakartaToday();
  return NextResponse.json({ leave: await getLeave(user.id), from: LEAVE_FROM, to: LEAVE_TO, minDays: LEAVE_MIN_DAYS, today, open: !!LEAVE_FROM && today <= LEAVE_TO });
}

export async function POST(req: Request) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const { start, end } = await req.json().catch(() => ({}));
  const r = await createLeave(user.id, String(start ?? ""), String(end ?? ""));
  return NextResponse.json(r.ok ? r : { error: r.message }, { status: r.ok ? 200 : 400 });
}

export async function DELETE(req: Request) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const r = await endLeave(user.id);
  return NextResponse.json(r.ok ? r : { error: r.message }, { status: r.ok ? 200 : 400 });
}
