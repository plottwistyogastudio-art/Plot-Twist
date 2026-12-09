import { NextResponse } from "next/server";
import { getUser } from "@/lib/supabase";
import { getInvites, todayJ } from "@/lib/invite";

// Upcoming invitation events. Everybody sees that they exist (greyed out), only guests can open them.
export async function GET(req: Request) {
  const user = await getUser(req).catch(() => null);
  const list = await getInvites();
  return NextResponse.json({
    events: list.filter((e) => e.date >= todayJ()).map((e) => {
      const me = user ? e.guests.find((g) => g.userId === user.id) : undefined;
      return { id: e.id, title: e.title, date: e.date, time: e.time, place: e.place, rsvpBy: e.rsvpBy, blurb: me ? e.blurb : "", invited: !!me, status: me?.status ?? null };
    }),
    signedIn: !!user,
  });
}
