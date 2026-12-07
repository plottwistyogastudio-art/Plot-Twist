import { NextResponse } from "next/server";
import { getUser } from "@/lib/supabase";
import { approvedLink, checkinOpen, classTeacherId, rosterFor } from "@/lib/coach";

// GET ?key=YYYY-MM-DD_HH:MM  names of the people booked in one of this coach's own classes
export async function GET(req: Request) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const link = await approvedLink(user.id);
  if (!link) return NextResponse.json({ error: "Your coach account is not approved yet." }, { status: 403 });
  const key = new URL(req.url).searchParams.get("key") ?? "";
  if ((await classTeacherId(key)) !== link.teacherId) return NextResponse.json({ error: "That class is not yours." }, { status: 403 });
  return NextResponse.json({ people: await rosterFor(key), open: checkinOpen(key) });
}
