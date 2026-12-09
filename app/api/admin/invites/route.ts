import { NextResponse } from "next/server";
import { requireAdmin, forbidden } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase";
import { classKeyOf, deliver, getInvites, letterOf, saveInvites, syncBooking, type Guest } from "@/lib/invite";
import { getConfig, saveConfig } from "@/lib/config";

const view = (g: Guest) => ({ ...g, letter: letterOf(g.name) });

export async function GET(req: Request) {
  if (!(await requireAdmin(req))) return forbidden();
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").replace(/[%,()]/g, " ").trim();
  const list = await getInvites();
  let members: { id: string; name: string; whatsapp: string; email: string }[] | undefined;
  if (q) {
    const { data } = await supabaseAdmin().from("profiles").select("id,full_name,email,whatsapp").or(`full_name.ilike.%${q}%,email.ilike.%${q}%`).limit(12);
    members = (data ?? []).map((m) => ({ id: m.id, name: m.full_name || m.email || "Member", whatsapp: m.whatsapp || "", email: m.email || "" }));
  }
  const cfg = await getConfig();
  return NextResponse.json({
    events: list.map((e) => ({ ...e, guests: e.guests.map(view), onSchedule: (cfg.extraClasses[e.date] ?? []).some((s) => s.invite === e.id) })),
    members,
  });
}

// POST { eventId, action: "invite" | "remove" | "remind" | "max" | "rsvpBy", ... }
export async function POST(req: Request) {
  const admin = await requireAdmin(req);
  if (!admin) return forbidden();
  const b = await req.json().catch(() => ({}));
  const list = await getInvites();
  const ev = list.find((e) => e.id === b.eventId);
  if (!ev) return NextResponse.json({ error: "Event not found." }, { status: 404 });
  const now = new Date().toISOString();

  if (b.action === "invite") {
    const ids: string[] = Array.isArray(b.userIds) ? b.userIds : [];
    const fresh = ids.filter((id) => !ev.guests.some((g) => g.userId === id));
    if (ev.guests.length + fresh.length > ev.maxGuests) return NextResponse.json({ error: `That would be more than ${ev.maxGuests} guests. Raise "Max guests" first.` }, { status: 400 });
    const { data } = fresh.length ? await supabaseAdmin().from("profiles").select("id,full_name,email,whatsapp").in("id", fresh) : { data: [] };
    const results: { name: string; via: string }[] = [];
    for (const m of data ?? []) {
      const g: Guest = { userId: m.id, name: m.full_name || m.email || "Member", whatsapp: m.whatsapp || "", email: m.email || "", status: "invited", bring: "", invitedAt: now };
      g.sentVia = await deliver(ev, g, "invite");
      if (g.sentVia !== "none") g.sentAt = new Date().toISOString();
      ev.guests.push(g);
      results.push({ name: g.name, via: g.sentVia });
    }
    await saveInvites(list, admin.email ?? null);
    return NextResponse.json({ ok: true, results });
  }
  if (b.action === "remove") {
    const gone = ev.guests.find((g) => g.userId === b.userId);
    ev.guests = ev.guests.filter((g) => g.userId !== b.userId);
    if (gone) await syncBooking(ev, { ...gone, status: "declined" }).catch(() => {});
    await saveInvites(list, admin.email ?? null);
    return NextResponse.json({ ok: true });
  }
  if (b.action === "remind") {
    const todo = ev.guests.filter((g) => g.status === "invited");
    const results: { name: string; via: string }[] = [];
    for (const g of todo) {
      const via = await deliver(ev, g, "reminder");
      if (via !== "none") g.remindedAt = new Date().toISOString();
      results.push({ name: g.name, via });
    }
    await saveInvites(list, admin.email ?? null);
    return NextResponse.json({ ok: true, results });
  }
  if (b.action === "schedule") {
    // Put the event on the schedule as an invitation-only class (taught by Betty) and book everyone who already said yes
    const cfg = await getConfig();
    if ((cfg.extraClasses[ev.date] ?? []).some((s) => s.invite === ev.id)) return NextResponse.json({ error: "It is already on the schedule." }, { status: 400 });
    const betty = cfg.teachers.find((t) => /betty/i.test(t.name));
    const clash = [...(cfg.week[new Date(`${ev.date}T00:00:00Z`).getUTCDay()] ?? []), ...(cfg.extraClasses[ev.date] ?? [])].find((s) => s.time === ev.time);
    if (clash) return NextResponse.json({ error: `There is already a class at ${ev.time} on that day (${clash.name}). Move or remove it first.` }, { status: 400 });
    const next = { ...cfg, extraClasses: { ...cfg.extraClasses, [ev.date]: [...(cfg.extraClasses[ev.date] ?? []), { time: ev.time, name: ev.title, type: "Vinyasa" as const, duration: "120 min", level: "All levels", teacherId: betty?.id ?? "", free: true, invite: ev.id }] } };
    const { error } = await saveConfig(next, admin.email ?? null);
    if (error) return NextResponse.json({ error: "Could not save the schedule." }, { status: 500 });
    for (const g of ev.guests.filter((x) => x.status === "going")) await syncBooking(ev, g).catch(() => {});
    return NextResponse.json({ ok: true, key: classKeyOf(ev), betty: !!betty });
  }
  if (b.action === "max") {
    const n = Math.floor(Number(b.value));
    if (!(n >= ev.guests.length && n <= 200)) return NextResponse.json({ error: `Max guests must be at least ${ev.guests.length} (the current guest list).` }, { status: 400 });
    ev.maxGuests = n;
    await saveInvites(list, admin.email ?? null);
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}
