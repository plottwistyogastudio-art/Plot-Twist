import { NextResponse } from "next/server";
import { requireAdmin, forbidden } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase";
import { deliver, getInvites, letterOf, saveInvites, type Guest } from "@/lib/invite";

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
  return NextResponse.json({ events: list.map((e) => ({ ...e, guests: e.guests.map(view) })), members });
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
    ev.guests = ev.guests.filter((g) => g.userId !== b.userId);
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
  if (b.action === "max") {
    const n = Math.floor(Number(b.value));
    if (!(n >= ev.guests.length && n <= 200)) return NextResponse.json({ error: `Max guests must be at least ${ev.guests.length} (the current guest list).` }, { status: 400 });
    ev.maxGuests = n;
    await saveInvites(list, admin.email ?? null);
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}
