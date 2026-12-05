import { supabaseAdmin } from "@/lib/supabase";
import { LEAVE_FROM, LEAVE_TO, LEAVE_MIN_DAYS } from "@/data/leave";

// Holiday leave. While a member is on leave:
//  - their active packs are frozen: the expiry date moves later by the number of leave days,
//  - they cannot book classes that fall inside the leave dates,
//  - the leave is refused if they still hold a booking or waitlist spot inside it (they cancel those first, the usual 12-hour rule applies).
// One leave per member. It can be cancelled before it starts, or ended early (the unused days are taken back).
const DAY = 86400_000;
const iso = /^\d{4}-\d{2}-\d{2}$/;
const ms = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
export const daysBetween = (a: string, b: string) => Math.round((ms(b) - ms(a)) / DAY) + 1; // inclusive
const addDay = (d: string, n: number) => new Date(ms(d) + n * DAY).toISOString().slice(0, 10);
export const jakartaToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

export type Leave = { start: string; end: string; days: number; endedEarly: boolean };
type Row = { start_date: string; end_date: string; ext: Record<string, number> | null; ended_at: string | null };

export async function getLeave(userId: string): Promise<Leave | null> {
  const { data } = await supabaseAdmin().from("leaves").select("start_date,end_date,ended_at").eq("user_id", userId).maybeSingle();
  if (!data) return null;
  return { start: data.start_date, end: data.end_date, days: daysBetween(data.start_date, data.end_date), endedEarly: !!data.ended_at };
}

// Is this member on leave on a given class date (YYYY-MM-DD)?
export async function onLeaveOn(userId: string, dateIso: string): Promise<Leave | null> {
  const l = await getLeave(userId);
  return l && dateIso >= l.start && dateIso <= l.end ? l : null;
}

async function shiftPacks(ext: Record<string, number>, sign: 1 | -1) {
  const db = supabaseAdmin();
  for (const [id, days] of Object.entries(ext)) {
    const { data: p } = await db.from("credit_packs").select("expires_at").eq("id", id).maybeSingle();
    if (!p?.expires_at) continue;
    await db.from("credit_packs").update({ expires_at: new Date(new Date(p.expires_at).getTime() + sign * days * DAY).toISOString() }).eq("id", id);
  }
}

export async function createLeave(userId: string, start: string, end: string): Promise<{ ok: true; leave: Leave; packs: number } | { ok: false; message: string }> {
  if (!LEAVE_FROM) return { ok: false, message: "Holiday leave is not open right now." };
  if (!iso.test(start) || !iso.test(end)) return { ok: false, message: "Please pick a start and an end date." };
  const today = jakartaToday();
  if (today > LEAVE_TO) return { ok: false, message: "Holiday leave is closed." };
  if (start < LEAVE_FROM || end > LEAVE_TO) return { ok: false, message: "Leave has to be between 10 Dec and 10 Jan." };
  if (start < today) return { ok: false, message: "The start date can't be in the past." };
  if (end < start) return { ok: false, message: "The end date has to be after the start date." };
  const days = daysBetween(start, end);
  if (days < LEAVE_MIN_DAYS) return { ok: false, message: `Leave is at least ${LEAVE_MIN_DAYS} days.` };

  const db = supabaseAdmin();
  if (await getLeave(userId)) return { ok: false, message: "You already have a leave. It can only be used once." };

  // Bookings or waitlist spots inside the leave: the member cancels those first
  const { count } = await db.from("bookings").select("id", { count: "exact", head: true })
    .eq("user_id", userId).in("status", ["booked", "waitlist"]).gte("class_key", `${start}_00:00`).lte("class_key", `${end}_99:99`);
  if ((count ?? 0) > 0) return { ok: false, message: `You still have ${count} ${count === 1 ? "class" : "classes"} booked between ${start} and ${end}. Cancel ${count === 1 ? "it" : "them"} first, then pause.` };

  // Freeze: push the expiry of every running package later by the leave days
  const { data: packs } = await db.from("credit_packs").select("id,expires_at").eq("user_id", userId).gt("remaining", 0).not("expires_at", "is", null).gt("expires_at", new Date().toISOString());
  const ext: Record<string, number> = {};
  for (const p of packs ?? []) ext[p.id] = days;
  const { error } = await db.from("leaves").insert({ user_id: userId, start_date: start, end_date: end, ext });
  if (error) return { ok: false, message: "Could not save your leave. Please try again." };
  await shiftPacks(ext, 1);
  return { ok: true, leave: { start, end, days, endedEarly: false }, packs: Object.keys(ext).length };
}

// Before it starts: the leave is removed. While it runs: it ends today and the unused days are taken back.
export async function endLeave(userId: string): Promise<{ ok: true; removed: boolean } | { ok: false; message: string }> {
  const db = supabaseAdmin();
  const { data } = await db.from("leaves").select("start_date,end_date,ext,ended_at").eq("user_id", userId).maybeSingle();
  const row = data as Row | null;
  if (!row) return { ok: false, message: "No leave to end." };
  const today = jakartaToday();
  if (today > row.end_date || row.ended_at) return { ok: false, message: "This leave is already over." };
  const ext = row.ext ?? {};
  if (today <= row.start_date) {
    await shiftPacks(ext, -1);
    await db.from("leaves").delete().eq("user_id", userId);
    return { ok: true, removed: true };
  }
  const newEnd = addDay(today, -1);                 // today's classes can be booked again
  const takeBack = daysBetween(newEnd, row.end_date) - 1; // days that were not used
  const back: Record<string, number> = {};
  for (const id of Object.keys(ext)) back[id] = takeBack;
  await shiftPacks(back, -1);
  await db.from("leaves").update({ end_date: newEnd, ended_at: new Date().toISOString() }).eq("user_id", userId);
  return { ok: true, removed: false };
}
