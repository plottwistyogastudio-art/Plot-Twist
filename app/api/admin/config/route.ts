import { NextResponse } from "next/server";
import { requireAdmin, forbidden } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase";
import { getConfig, saveConfig, validateConfig } from "@/lib/config";
import { findClass } from "@/lib/booking-shared";
import { formatFullDay, parseISO } from "@/lib/dates";
import { freezePastClasses } from "@/lib/coachFees";
import { getOffs, saveOffs } from "@/lib/coach";
import { notifySubChange } from "@/lib/coachNotify";

export async function GET(req: Request) {
  if (!(await requireAdmin(req))) return forbidden();
  return NextResponse.json({ config: await getConfig() });
}

export async function PUT(req: Request) {
  const admin = await requireAdmin(req);
  if (!admin) return forbidden();
  const body = await req.json().catch(() => null);
  const v = validateConfig(body?.config);
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });

  // Never remove a class that members have already booked: list them so they can be cancelled first
  const old = await getConfig();
  const todayJakarta = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
  const { data: rows } = await supabaseAdmin()
    .from("bookings").select("class_key")
    .in("status", ["booked", "waitlist"]).gte("class_key", `${todayJakarta}_00:00`);
  const counts = new Map<string, number>();
  for (const r of rows ?? []) counts.set(r.class_key, (counts.get(r.class_key) ?? 0) + 1);
  const conflicts = [...counts.entries()]
    .filter(([key]) => findClass(key, old) && !findClass(key, v.config))
    .map(([key, count]) => {
      const [iso, time] = key.split("_");
      return { key, count, label: `${formatFullDay(parseISO(iso))}, ${time}` };
    })
    .sort((a, b) => a.key.localeCompare(b.key));
  if (conflicts.length) {
    return NextResponse.json({
      error: "Some classes you removed already have bookings. Cancel those bookings first (credits are returned), then save again.",
      conflicts,
    }, { status: 409 });
  }

  // keep the classes that already ran exactly as they were, so coach fees do not change with the new timetable
  await freezePastClasses(old, admin.email ?? null);

  const { error } = await saveConfig(v.config, admin.email ?? null);
  if (error) {
    const missing = /site_config|relation|schema cache/i.test(error.message);
    return NextResponse.json({
      error: missing ? "The site_config table does not exist yet. Run the new SQL from supabase/schema.sql in Supabase." : "Could not save. Try again.",
    }, { status: 500 });
  }
  // subs set or swapped by hand in the schedule: tell the coaches and keep the time-off records in step
  try {
    const nowKey = `${todayJakarta}_00:00`;
    const keys = new Set([...Object.keys(old.substitutes), ...Object.keys(v.config.substitutes)].filter((k) => k >= nowKey));
    const offs = await getOffs();
    let touched = false;
    for (const key of keys) {
      const before = old.substitutes[key], after = v.config.substitutes[key];
      if (before === after) continue;
      const off = offs.find((o) => o.key === key && o.status === "approved");
      if (off && after) { off.sub = after; touched = true; }
      const [iso, time] = key.split("_");
      const slot = [...(v.config.week[new Date(`${iso}T00:00:00Z`).getUTCDay()] ?? []), ...(v.config.extraClasses[iso] ?? [])].find((x) => x.time === time);
      const owner = off?.teacherId ?? slot?.teacherId ?? "";
      if (!slot) continue;
      await notifySubChange(v.config, key, owner, before, after);
    }
    if (touched) await saveOffs(offs, admin.email ?? null);
  } catch { /* messages are best effort */ }
  return NextResponse.json({ ok: true, config: v.config });
}
