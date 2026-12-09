import { NextResponse } from "next/server";
import { getUser } from "@/lib/supabase";
import { getInvites, letterOf, saveInvites, syncBooking } from "@/lib/invite";
import { notifyStudio } from "@/lib/notify";

async function load(req: Request, id: string) {
  const user = await getUser(req).catch(() => null);
  if (!user) return { error: NextResponse.json({ error: "Please log in to see your invitation." }, { status: 401 }) } as const;
  const list = await getInvites();
  const ev = list.find((e) => e.id === id);
  const me = ev?.guests.find((g) => g.userId === user.id);
  if (!ev || !me) return { error: NextResponse.json({ error: "This is an invitation-only event and we could not find your invitation." }, { status: 403 }) } as const;
  return { user, list, ev, me } as const;
}

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const r = await load(req, (await ctx.params).id);
  if ("error" in r) return r.error;
  const { ev, me } = r;
  return NextResponse.json({
    event: { id: ev.id, title: ev.title, blurb: ev.blurb, date: ev.date, time: ev.time, place: ev.place, rsvpBy: ev.rsvpBy, poster: ev.poster, potluck: ev.potluck },
    me: { name: me.name, letter: letterOf(me.name), status: me.status, bring: me.bring },
    going: ev.guests.filter((g) => g.status === "going").length,
    bringing: ev.potluck ? ev.guests.filter((g) => g.status === "going" && g.bring && g.userId !== me.userId).map((g) => ({ letter: letterOf(g.name), bring: g.bring })).sort((a, b) => a.letter.localeCompare(b.letter)) : [],
  });
}

// POST { status: "going" | "declined", bring?: string }
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const r = await load(req, (await ctx.params).id);
  if ("error" in r) return r.error;
  const { list, ev, me } = r;
  const body = await req.json().catch(() => ({}));
  const status = body?.status === "going" ? "going" : body?.status === "declined" ? "declined" : null;
  if (!status) return NextResponse.json({ error: "Please choose going or can't make it." }, { status: 400 });
  const bring = status === "going" && ev.potluck ? String(body?.bring ?? "").trim().slice(0, 60) : "";
  if (status === "going" && ev.potluck && bring && letterOf(bring) !== letterOf(me.name)) {
    return NextResponse.json({ error: `Your name starts with ${letterOf(me.name)}, so please pick something that starts with ${letterOf(me.name)} 🙂` }, { status: 400 });
  }
  me.status = status; me.bring = bring; me.respondedAt = new Date().toISOString();
  await saveInvites(list, null);
  await syncBooking(ev, me).catch((e) => console.error("Invite booking sync failed", e));
  const going = ev.guests.filter((g) => g.status === "going").length;
  notifyStudio(`${ev.title}: ${me.name} ${status === "going" ? `is going${bring ? `, bringing ${bring}` : ""}` : "can't make it"}.\n${going} going so far, ${ev.guests.filter((g) => g.status === "invited").length} not replied.`);
  return NextResponse.json({ ok: true, status, bring });
}
