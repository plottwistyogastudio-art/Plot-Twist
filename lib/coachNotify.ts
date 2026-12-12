// Server only: automatic messages to coaches and the studio about classes, themes and time off.
//   Classes before 12:00 (morning): first message 19:00 the day before, final decision 21:00 the day before.
//   Classes from 12:00 (afternoon): first message 10:00 the same day, final decision 12:00 the same day.
//   3 or more people booked: "class is on" right away. Fewer: the coach is told we confirm by the deadline,
//   and the STUDIO decides (Admin > Today: Run or Cancel); the coach is told the moment the studio taps.
//   Saturday 12:00: reminder to coaches for next week's themes and photos. Sunday 18:00: list to the studio of who is missing.
// Called from the same scheduler job as the member reminders (app/api/cron/reminders).
import { getConfig } from "@/lib/config";
import { WEEKDAYS } from "@/lib/dates";
import { emailEnabled, sendEmail } from "@/lib/email";
import { notifyStudio, send, waEnabled } from "@/lib/notify";
import { bookedCounts, getCoachPhone, getDecisions, getLinks, getSent, getThemes, markSent, THEME_DAYS, coachClasses, type Decision } from "@/lib/coach";
import { siteUrl } from "@/lib/site";
import type { SiteConfig } from "@/data/schedule";

export const MIN_PEOPLE = 3;

const SIGN = "\n\nPlot Twist Studio";
const jakartaIso = (ms: number) => new Date(ms + 7 * 3600_000).toISOString();
const dayIso = (ms: number) => jakartaIso(ms).slice(0, 10);
const at = (iso: string, hhmm: string) => new Date(`${iso}T${hhmm}:00+07:00`).getTime();
const plusDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);

export type ClassWindow = {
  key: string; iso: string; time: string; name: string; teacherId: string;
  start: number; first: number; deadline: number; deadlineLabel: string;
};

// Classes starting in the next ~2 days that are not cancelled, with their message times
export function classWindows(cfg: SiteConfig, nowMs: number): ClassWindow[] {
  const out: ClassWindow[] = [];
  const today = dayIso(nowMs);
  for (let i = 0; i <= 2; i++) {
    const iso = plusDays(today, i);
    if (cfg.closedDates.includes(iso)) continue;
    const dow = new Date(`${iso}T00:00:00Z`).getUTCDay();
    for (const s of [...(cfg.week[dow] ?? []), ...(cfg.extraClasses[iso] ?? [])]) {
      const key = `${iso}_${s.time}`;
      if ((cfg.cancelledClasses ?? []).includes(key)) continue;
      const start = at(iso, s.time);
      if (start <= nowMs) continue;
      const morning = s.time < "12:00";
      const prev = plusDays(iso, -1);
      out.push({
        key, iso, time: s.time, name: s.name, teacherId: cfg.substitutes[key] || s.teacherId, start,
        first: morning ? at(prev, "19:00") : at(iso, "10:00"),
        deadline: morning ? at(prev, "21:00") : at(iso, "12:00"),
        deadlineLabel: morning ? "21:00" : "12:00",
      });
    }
  }
  return out;
}

async function contact(teacherId: string) {
  const link = (await getLinks()).find((l) => l.teacherId === teacherId && l.status === "approved");
  return { phone: await getCoachPhone(teacherId), email: link?.email ?? "" };
}

// WhatsApp when the coach gave a number (and WhatsApp is connected), otherwise email
export async function sendToCoach(teacherId: string, subject: string, text: string): Promise<boolean> {
  const c = await contact(teacherId);
  let ok = false;
  if (waEnabled() && c.phone) ok = (await send(c.phone, text)).ok;
  if (!ok && emailEnabled() && c.email) ok = (await sendEmail(c.email, subject, text, { toMember: true })).ok;
  return ok;
}

async function teacherFirst(cfg: SiteConfig, id: string) {
  return (cfg.teachers.find((t) => t.id === id)?.name ?? "coach").trim().split(/\s+/)[0];
}

const whenWord = (iso: string, nowMs: number) => (iso === dayIso(nowMs) ? "today's" : iso === plusDays(dayIso(nowMs), 1) ? "tomorrow's" : `${WEEKDAYS[new Date(`${iso}T00:00:00Z`).getUTCDay()]}'s`);
const msgOn = (first: string, w: ClassWindow, n: number, nowMs: number, update: boolean) =>
  `${update ? "Update: " : ""}Hi ${first}, ${whenWord(w.iso, nowMs)} ${w.name} at ${w.time} is ON ✅ ${n} booked. See you there!${SIGN}`;
const msgWait = (first: string, w: ClassWindow, n: number, nowMs: number) =>
  `Hi ${first}, ${whenWord(w.iso, nowMs)} ${w.name} at ${w.time} has ${n} booked so far (we need ${MIN_PEOPLE}). We'll let you know by ${w.deadlineLabel} whether it runs.${SIGN}`;

// The studio taps Run or Cancel for a class under the minimum: tell the coach straight away
export async function announceDecision(key: string, action: Decision, teacherId: string) {
  const cfg = await getConfig();
  const first = await teacherFirst(cfg, teacherId);
  const n = (await bookedCounts([key]))[key] ?? 0;
  const [iso, time] = key.split("_");
  const name = [...(cfg.week[new Date(`${iso}T00:00:00Z`).getUTCDay()] ?? []), ...(cfg.extraClasses[iso] ?? [])].find((c) => c.time === time)?.name ?? "class";
  const w = { key, iso, time, name, teacherId, start: 0, first: 0, deadline: 0, deadlineLabel: "" } as ClassWindow;
  const now = Date.now();
  const text = action === "run"
    ? msgOn(first, w, n, now, true)
    : `Update: ${whenWord(iso, now)} ${name} at ${time} is cancelled, only ${n} booked. We've let the booked members know. Thank you ${first} 🙏${SIGN}`;
  await sendToCoach(teacherId, `Class update: ${name}`, text);
  await markSent(`${action === "run" ? "on" : "cancel"}:${key}`);
}

// What the cron job runs every few minutes
export async function processCoachCron(): Promise<{ sent: number }> {
  const now = Date.now();
  const cfg = await getConfig();
  const sent = await getSent();
  const decisions = await getDecisions();
  let count = 0;

  const wins = classWindows(cfg, now).filter((w) => now >= w.first);
  const booked = await bookedCounts(wins.map((w) => w.key));
  for (const w of wins) {
    const first = await teacherFirst(cfg, w.teacherId);
    const n = booked[w.key] ?? 0;
    const d = decisions[w.key];
    if (d === "cancel") continue;
    if (n >= MIN_PEOPLE || d === "run") {
      if (!sent[`on:${w.key}`] && (await sendToCoach(w.teacherId, `Class update: ${w.name}`, msgOn(first, w, n, now, !!sent[`wait:${w.key}`])))) { await markSent(`on:${w.key}`); count++; }
    } else {
      if (!sent[`wait:${w.key}`] && (await sendToCoach(w.teacherId, `Class update: ${w.name}`, msgWait(first, w, n, now)))) { await markSent(`wait:${w.key}`); count++; }
      if (now >= w.deadline && !sent[`nudge:${w.key}`]) {
        notifyStudio(`Menunggu keputusanmu: ${w.name}, ${w.iso} ${w.time}\n${n} orang booked (minimal ${MIN_PEOPLE}). Jalan atau batal? Admin > Today.`);
        await markSent(`nudge:${w.key}`); count++;
      }
    }
  }

  // Themes: Saturday from 12:00 (to coaches) and Sunday from 18:00 (summary to the studio), both for the coming Monday to Sunday
  const jak = new Date(now + 7 * 3600_000);
  const dow = jak.getUTCDay();
  const hour = jak.getUTCHours();
  const today = dayIso(now);
  if ((dow === 6 && hour >= 12) || (dow === 0 && hour >= 18)) {
    const monday = plusDays(today, dow === 6 ? 2 : 1);
    const missing: { id: string; name: string; n: number }[] = [];
    for (const t of cfg.teachers) {
      const list = (await coachClasses(t.id, 0, THEME_DAYS)).filter((c) => c.date >= monday && c.date <= plusDays(monday, 6));
      if (!list.length) continue;
      const themes = await getThemes(t.id);
      const n = list.filter((c) => !(themes[c.key]?.theme && themes[c.key]?.photo)).length;
      if (n > 0) missing.push({ id: t.id, name: t.name, n });
    }
    if (dow === 6) {
      for (const m of missing) {
        const id = `themes:${monday}:${m.id}`;
        if (sent[id]) continue;
        const text = `Hi ${m.name.trim().split(/\s+/)[0]} 🌿 Time to set next week's themes! ${m.n} of your classes next week still need a theme and photo. You can fill in up to a month ahead: ${siteUrl()}/coach${SIGN}`;
        if (await sendToCoach(m.id, "Themes for next week", text)) { await markSent(id); count++; }
      }
    } else if (missing.length && !sent[`themesum:${monday}`]) {
      notifyStudio(`Tema minggu depan belum lengkap:\n${missing.map((m) => `${m.name}: ${m.n} kelas`).join("\n")}`);
      await markSent(`themesum:${monday}`); count++;
    }
  }
  return { sent: count };
}


// Tell everyone involved when the sub for one class is set or swapped
export async function notifySubChange(cfg: SiteConfig, key: string, teacherId: string, before: string | undefined, after: string | undefined) {
  const [iso, time] = key.split("_");
  const cls = [...(cfg.week[new Date(`${iso}T00:00:00Z`).getUTCDay()] ?? []), ...(cfg.extraClasses[iso] ?? [])].find((c) => c.time === time);
  const label = `${WEEKDAYS[new Date(`${iso}T00:00:00Z`).getUTCDay()]} ${iso.slice(8)}/${iso.slice(5, 7)}, ${time} ${cls?.name ?? ""}`.trim();
  const owner = (cfg.teachers.find((t) => t.id === teacherId)?.name ?? "the coach");
  const first = (id: string) => teacherFirst(cfg, id);
  if (after && after !== before) await sendToCoach(after, "You are subbing a class", `Hi ${await first(after)}, you're subbing ${label} (for ${owner}). Thank you!\n\nPlot Twist Studio`);
  if (before && before !== after) await sendToCoach(before, "Sub update", `Hi ${await first(before)}, you're no longer subbing ${label}. Thank you!\n\nPlot Twist Studio`);
  if (after && after !== before) {
    const subName = cfg.teachers.find((t) => t.id === after)?.name ?? "a sub";
    await sendToCoach(teacherId, "Your sub changed", `Hi ${await first(teacherId)}, your class ${label} will be covered by ${subName}.\n\nPlot Twist Studio`);
  }
}
