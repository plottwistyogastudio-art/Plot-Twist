import { NextResponse } from "next/server";
import { requireAdmin, forbidden } from "@/lib/admin";
import { getConfig } from "@/lib/config";
import { THEME_DAYS, bookedCounts, coachClasses, getDecisions, getOffs, getThemes } from "@/lib/coach";
import { MIN_PEOPLE, classWindows } from "@/lib/coachNotify";

// What the studio still has to do about coaches: classes under the minimum to decide, time-off requests to answer, themes missing
export async function GET(req: Request) {
  if (!(await requireAdmin(req))) return forbidden();
  const cfg = await getConfig();
  const now = Date.now();
  const name = (id: string) => cfg.teachers.find((t) => t.id === id)?.name ?? "Coach";
  const className = (key: string) => {
    const [iso, time] = key.split("_");
    return [...(cfg.week[new Date(`${iso}T00:00:00Z`).getUTCDay()] ?? []), ...(cfg.extraClasses[iso] ?? [])].find((c) => c.time === time)?.name ?? "Class";
  };

  const wins = classWindows(cfg, now).filter((w) => now >= w.first);
  const [counts, decisions] = [await bookedCounts(wins.map((w) => w.key)), await getDecisions()];
  const decisionsList = wins
    .filter((w) => (counts[w.key] ?? 0) < MIN_PEOPLE && !decisions[w.key])
    .map((w) => ({ key: w.key, date: w.iso, time: w.time, name: w.name, teacher: name(w.teacherId), booked: counts[w.key] ?? 0, deadline: w.deadlineLabel }));

  const offs = (await getOffs())
    .filter((o) => o.status === "pending" && Date.parse(`${o.key.slice(0, 10)}T${o.key.slice(11, 16)}:00+07:00`) > now)
    .map((o) => ({ id: o.id, key: o.key, date: o.key.slice(0, 10), time: o.key.slice(11, 16), name: className(o.key), teacher: name(o.teacherId), teacherId: o.teacherId, suggest: o.suggest ?? "" }));
  const covers = (await getOffs())
    .filter((o) => o.status === "approved" && o.sub && o.sub !== "none" && Date.parse(`${o.key.slice(0, 10)}T${o.key.slice(11, 16)}:00+07:00`) > now)
    .sort((a, b) => a.key.localeCompare(b.key))
    .map((o) => ({ id: o.id, key: o.key, date: o.key.slice(0, 10), time: o.key.slice(11, 16), name: className(o.key), teacher: name(o.teacherId), teacherId: o.teacherId, sub: cfg.substitutes[o.key] ?? o.sub ?? "" }));

  const start = new Date(now + 7 * 3600_000).toISOString().slice(0, 10);
  const end = new Date(Date.parse(`${start}T00:00:00Z`) + 7 * 86400_000).toISOString().slice(0, 10);
  const themes: { coach: string; missing: number }[] = [];
  for (const t of cfg.teachers) {
    const list = (await coachClasses(t.id, 0, Math.min(THEME_DAYS, 8))).filter((c) => c.date <= end);
    if (!list.length) continue;
    const th = await getThemes(t.id);
    const missing = list.filter((c) => !(th[c.key]?.theme && th[c.key]?.photo)).length;
    if (missing) themes.push({ coach: t.name, missing });
  }
  return NextResponse.json({ decisions: decisionsList, offs, covers, themes, teachers: cfg.teachers.map((t) => ({ id: t.id, name: t.name })) });
}
