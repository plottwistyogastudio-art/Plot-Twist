// Server only: the coach portal (/coach). Coaches sign up, pick their name, an admin approves them,
// then they see their own fees and fill in a theme + photo for each class in the next 30 days.
// Everything lives in site_config, so no database change is needed:
//   "coach_links"            who is which coach
//   "coach_themes_<coachId>" that coach's themes (one key per coach, so two coaches never overwrite each other)
import { supabaseAdmin } from "@/lib/supabase";
import { getConfig } from "@/lib/config";
import { OPENING_DATE } from "@/data/schedule";
import { WEEKDAYS } from "@/lib/dates";

export const THEME_DAYS = 30;
export const PHOTO_BUCKET = "teachers";
export type CoachLink = { userId: string; email: string; teacherId: string; status: "pending" | "approved"; at: string };
export type ThemeEntry = { theme: string; photo: string };
export type CoachClass = { key: string; date: string; weekday: string; time: string; name: string; type: string; cover: boolean };

const jakartaToday = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);

async function readKey(key: string): Promise<unknown> {
  try {
    const { data } = await supabaseAdmin().from("site_config").select("value").eq("key", key).maybeSingle();
    return data?.value ?? null;
  } catch {
    return null;
  }
}
const writeKey = (key: string, value: unknown, email: string | null) =>
  supabaseAdmin().from("site_config").upsert({ key, value, updated_at: new Date().toISOString(), updated_by: email });

export async function getLinks(): Promise<CoachLink[]> {
  const raw = (await readKey("coach_links")) as { items?: Partial<CoachLink>[] } | null;
  const out: CoachLink[] = [];
  for (const l of (raw?.items ?? []).slice(0, 300)) {
    if (!l?.userId || !l.teacherId || (l.status !== "pending" && l.status !== "approved")) continue;
    out.push({ userId: String(l.userId), email: String(l.email ?? "").slice(0, 120), teacherId: String(l.teacherId).slice(0, 40), status: l.status, at: String(l.at ?? "") });
  }
  return out;
}
export const saveLinks = (items: CoachLink[], email: string | null) => writeKey("coach_links", { items }, email);

export async function getThemes(teacherId: string): Promise<Record<string, ThemeEntry>> {
  const raw = (await readKey(`coach_themes_${teacherId}`)) as { items?: Record<string, Partial<ThemeEntry>> } | null;
  const out: Record<string, ThemeEntry> = {};
  for (const [k, v] of Object.entries(raw?.items ?? {}).slice(0, 2000)) {
    if (/^\d{4}-\d{2}-\d{2}_\d{2}:\d{2}$/.test(k)) out[k] = { theme: String(v?.theme ?? "").slice(0, 80), photo: String(v?.photo ?? "").slice(0, 400) };
  }
  return out;
}
export async function saveThemes(teacherId: string, items: Record<string, ThemeEntry>, email: string | null) {
  // keep only recent entries so the list never grows forever
  const cutoff = new Date(Date.now() + 7 * 3600_000 - 60 * 86400_000).toISOString().slice(0, 10);
  const kept = Object.fromEntries(Object.entries(items).filter(([k]) => k.slice(0, 10) >= cutoff));
  return writeKey(`coach_themes_${teacherId}`, { items: kept }, email);
}

// Classes a coach teaches from `back` days ago for `days` days (covers included, cancelled classes left out)
export async function coachClasses(teacherId: string, back: number, days: number): Promise<CoachClass[]> {
  const cfg = await getConfig();
  const start = new Date(Date.parse(`${jakartaToday()}T00:00:00Z`) - back * 86400_000).toISOString().slice(0, 10);
  const out: CoachClass[] = [];
  for (let i = 0; i < days; i++) {
    const iso = new Date(Date.parse(`${start}T00:00:00Z`) + i * 86400_000).toISOString().slice(0, 10);
    if (iso < OPENING_DATE || cfg.closedDates.includes(iso)) continue;
    const dow = new Date(`${iso}T00:00:00Z`).getUTCDay();
    for (const s of [...(cfg.week[dow] ?? []), ...(cfg.extraClasses[iso] ?? [])]) {
      const key = `${iso}_${s.time}`;
      if ((cfg.cancelledClasses ?? []).includes(key)) continue;
      const sub = cfg.substitutes[key];
      if ((sub || s.teacherId) !== teacherId) continue;
      out.push({ key, date: iso, weekday: WEEKDAYS[dow], time: s.time, name: s.name, type: s.type, cover: !!sub && sub !== s.teacherId });
    }
  }
  return out.sort((a, b) => a.key.localeCompare(b.key));
}

// Classes from today for the next THEME_DAYS days (themes and photos)
export const upcomingClasses = (teacherId: string) => coachClasses(teacherId, 0, THEME_DAYS);

// Who teaches this class (a sub counts), or null when the class does not exist
export async function classTeacherId(key: string): Promise<string | null> {
  const [iso, time] = key.split("_");
  if (!iso || !time || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const cfg = await getConfig();
  if (cfg.closedDates.includes(iso)) return null;
  const dow = new Date(`${iso}T00:00:00Z`).getUTCDay();
  const slot = [...(cfg.week[dow] ?? []), ...(cfg.extraClasses[iso] ?? [])].find((x) => x.time === time);
  return slot ? cfg.substitutes[key] || slot.teacherId : null;
}

// ---- WhatsApp number (so the studio can message the coach) ----
export async function getCoachPhone(teacherId: string): Promise<string> {
  const raw = (await readKey(`coach_profile_${teacherId}`)) as { whatsapp?: string } | null;
  return String(raw?.whatsapp ?? "").replace(/[^\d]/g, "").slice(0, 15);
}
export const saveCoachPhone = (teacherId: string, whatsapp: string, email: string | null) =>
  writeKey(`coach_profile_${teacherId}`, { whatsapp }, email);

// ---- Time-off requests (the studio approves, then picks a sub) ----
export const OFF_HOURS = 48; // a coach can ask for time off up to 48 hours before the class
export type CoachOff = { id: string; teacherId: string; key: string; at: string; status: "pending" | "approved" | "declined" | "cancelled"; sub?: string; suggest?: string };
export async function getOffs(): Promise<CoachOff[]> {
  const raw = (await readKey("coach_off")) as { items?: Partial<CoachOff>[] } | null;
  const ok = ["pending", "approved", "declined", "cancelled"];
  const out: CoachOff[] = [];
  for (const o of (raw?.items ?? []).slice(0, 500)) {
    if (!o?.id || !o.teacherId || !o.key || !ok.includes(String(o.status))) continue;
    out.push({ id: String(o.id), teacherId: String(o.teacherId), key: String(o.key), at: String(o.at ?? ""), status: o.status as CoachOff["status"], ...(o.sub ? { sub: String(o.sub) } : {}) });
  }
  return out;
}
export async function saveOffs(items: CoachOff[], email: string | null) {
  const cutoff = new Date(Date.now() + 7 * 3600_000 - 45 * 86400_000).toISOString().slice(0, 10);
  return writeKey("coach_off", { items: items.filter((o) => o.key.slice(0, 10) >= cutoff).slice(-400) }, email);
}

// ---- The studio's run / cancel decision for classes under the minimum, and the messages already sent ----
export type Decision = "run" | "cancel";
export async function getDecisions(): Promise<Record<string, Decision>> {
  const raw = (await readKey("coach_decisions")) as { items?: Record<string, string> } | null;
  const out: Record<string, Decision> = {};
  for (const [k, v] of Object.entries(raw?.items ?? {})) if (/^\d{4}-\d{2}-\d{2}_\d{2}:\d{2}$/.test(k) && (v === "run" || v === "cancel")) out[k] = v;
  return out;
}
export async function setDecision(key: string, d: Decision, email: string | null) {
  const items = await getDecisions();
  items[key] = d;
  const cutoff = new Date(Date.now() + 7 * 3600_000 - 30 * 86400_000).toISOString().slice(0, 10);
  return writeKey("coach_decisions", { items: Object.fromEntries(Object.entries(items).filter(([k]) => k.slice(0, 10) >= cutoff)) }, email);
}
export async function getSent(): Promise<Record<string, string>> {
  const raw = (await readKey("coach_sent")) as { items?: Record<string, string> } | null;
  return raw?.items && typeof raw.items === "object" ? raw.items : {};
}
export async function markSent(id: string) {
  const items = await getSent();
  items[id] = new Date().toISOString();
  const cutoff = Date.now() - 14 * 86400_000;
  const kept = Object.fromEntries(Object.entries(items).filter(([, v]) => Date.parse(v) > cutoff).slice(-600));
  return writeKey("coach_sent", { items: kept }, null);
}

// ---- Roster of one class (names only) ----
export type RosterPerson = { id: string; name: string; walkIn: boolean; checkedIn: boolean };
export async function rosterFor(key: string): Promise<RosterPerson[]> {
  const db = supabaseAdmin();
  const { data: rows } = await db.from("bookings").select("id,user_id,guest_name,guest_whatsapp,checked_in_at,created_at").eq("class_key", key).eq("status", "booked").order("created_at");
  const ids = [...new Set((rows ?? []).map((r) => r.user_id).filter(Boolean))] as string[];
  const { data: profs } = ids.length ? await db.from("profiles").select("id,full_name").in("id", ids) : { data: [] as { id: string; full_name: string | null }[] };
  return (rows ?? []).map((r) => ({
    id: r.id,
    name: r.user_id ? (profs?.find((p) => p.id === r.user_id)?.full_name || "Member") : (r.guest_name || "Guest"),
    walkIn: !r.user_id && !r.guest_whatsapp,
    checkedIn: !!r.checked_in_at,
  }));
}

export async function bookedCounts(keys: string[]): Promise<Record<string, number>> {
  const out: Record<string, number> = Object.fromEntries(keys.map((k) => [k, 0]));
  if (!keys.length) return out;
  const { data } = await supabaseAdmin().from("bookings").select("class_key").in("class_key", keys).eq("status", "booked");
  for (const r of data ?? []) out[r.class_key] = (out[r.class_key] ?? 0) + 1;
  return out;
}

// Check-in is open from 1 hour before class until 7 days after it starts
export function checkinOpen(key: string, nowMs = Date.now()) {
  const [iso, time] = key.split("_");
  const start = new Date(`${iso}T${time}:00+07:00`).getTime();
  return nowMs >= start - 3600_000 && nowMs <= start + 7 * 86400_000;
}

export function photoPrefix() {
  const base = supabaseAdmin().storage.from(PHOTO_BUCKET).getPublicUrl("x").data.publicUrl;
  return base.slice(0, -1) + "coach/";
}

export async function uploadPhoto(buf: Buffer, teacherId: string) {
  const db = supabaseAdmin();
  const path = `coach/${teacherId.replace(/[^\w-]/g, "")}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  let { error } = await db.storage.from(PHOTO_BUCKET).upload(path, buf, { contentType: "image/jpeg", cacheControl: "31536000" });
  if (error && /not found/i.test(error.message)) {
    await db.storage.createBucket(PHOTO_BUCKET, { public: true });
    ({ error } = await db.storage.from(PHOTO_BUCKET).upload(path, buf, { contentType: "image/jpeg", cacheControl: "31536000" }));
  }
  return error ? null : db.storage.from(PHOTO_BUCKET).getPublicUrl(path).data.publicUrl;
}

// The signed-in user's approved coach link, or null
export async function approvedLink(userId: string) {
  return (await getLinks()).find((l) => l.userId === userId && l.status === "approved") ?? null;
}
