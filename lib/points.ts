import { createHash } from "crypto";
import { supabaseAdmin } from "@/lib/supabase";
import { findPackage } from "@/lib/booking-shared";
import { isShootPackage } from "@/data/photoshoot";
import { FIRST_SEASON, HOLIDAY_BONUS, POINTS_EXPIRE_DAYS, POINTS_PER_CREDIT, WELCOME_POINTS, nextTier, tierFor } from "@/data/points";

export type PointsItem = { order_id: string; package_id: string; credits: number; base: number; year: number; points: number; multiplier: number; tier: string; date: string };
export type ExpiredItem = { date: string; points: number };
export type LedgerItem = { id: string; delta: number; kind: string; reward_title: string | null; status: string; note: string | null; created_at: string };

const DAY = 86400_000;

// Season = calendar year in Jakarta, except the first season which covers everything up to 31 Dec 2027
const yearOf = (ms: number) => Math.max(FIRST_SEASON, new Date(ms + 7 * 3600_000).getUTCFullYear());

// Points EARNED come from the member's PAID orders (so everything since the opening counts).
// Tiers work like Sephora: the points earned (before the multiplier) within one season decide the tier.
// A tier is good for the rest of that season and the whole next season; each purchase is multiplied by the tier the member had at that moment.
// Points SPENT or adjusted live in the point_ledger table and never lower a tier.
export async function getPoints(userId: string) {
  const db = supabaseAdmin();
  const [{ data: orders }, { data: ledger }] = await Promise.all([
    db.from("orders").select("id,package_id,amount,paid_at,created_at").eq("user_id", userId).eq("status", "paid").limit(1000),
    db.from("point_ledger").select("id,delta,kind,reward_title,status,note,created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(300),
  ]);
  const paid = (orders ?? [])
    .map((o) => ({ ...o, at: Date.parse(o.paid_at ?? o.created_at) }))
    .sort((a, b) => a.at - b.at);
  const items: PointsItem[] = [];
  const baseIn = (y: number) => items.filter((i) => i.year === y).reduce((n, i) => n + i.base, 0);
  const best = (a: ReturnType<typeof tierFor>, b: ReturnType<typeof tierFor>) => (a.min >= b.min ? a : b);
  for (const o of paid) {
    // A photoshoot earns points from its price (about the same rate as class packs); everything else from its credits
    const shoot = isShootPackage(o.package_id);
    const credits = shoot ? 0 : findPackage(o.package_id)?.classes ?? 0;
    if (!shoot && credits <= 0) continue;
    const y = yearOf(o.at);
    const tier = best(tierFor(baseIn(y)), tierFor(baseIn(y - 1)));
    const base = shoot ? Math.round((o.amount ?? 0) / 12000) : credits * POINTS_PER_CREDIT;
    items.push({
      order_id: o.id, package_id: o.package_id, credits, base, year: y, multiplier: tier.multiplier, tier: tier.name,
      points: Math.round(base * tier.multiplier), date: new Date(o.at).toISOString(),
    });
  }
  const earned = items.reduce((n, i) => n + i.points, 0);

  // Points balance, replayed in time order. Points go back to 0 when a whole year passes without buying a package.
  // Only buying a package counts as activity; trading points, gifts and hand adjustments do not.
  const DAYS = POINTS_EXPIRE_DAYS * DAY;
  const events = [
    ...items.map((i) => ({ at: Date.parse(i.date), delta: i.points, active: true })),
    ...(ledger ?? []).map((l) => ({ at: Date.parse(l.created_at), delta: l.delta, active: false })),
  ].sort((a, b) => a.at - b.at);
  let bal = 0;
  let last: number | null = null;
  const expired: ExpiredItem[] = [];
  const expire = (when: number) => { if (bal > 0) expired.push({ date: new Date(when).toISOString(), points: -bal }); bal = 0; };
  for (const e of events) {
    if (last !== null && e.at - last > DAYS) expire(last + DAYS);
    bal += e.delta;
    if (e.active) last = e.at;
  }
  if (last !== null && Date.now() - last > DAYS) expire(last + DAYS);
  const expiresAt = last !== null && bal > 0 ? new Date(last + DAYS).toISOString() : null;

  const year = yearOf(Date.now());
  const yearPoints = baseIn(year);
  const tCur = tierFor(yearPoints), tPrev = tierFor(baseIn(year - 1));
  const tier = best(tCur, tPrev);
  const next = nextTier(tier);
  // earned this year -> good through 31 Dec next year; carried over from last year -> good through 31 Dec this year
  const validUntil = tier.min === 0 ? null : tCur.min >= tPrev.min ? `${year + 1}-12-31` : `${year}-12-31`;
  return {
    balance: Math.max(0, bal), raw: bal, earned, expiresAt, expired, yearPoints, year,
    tier: { id: tier.id, name: tier.name, multiplier: tier.multiplier, blurb: tier.blurb, validUntil },
    next: next ? { name: next.name, multiplier: next.multiplier, toGo: Math.max(0, next.min - yearPoints), min: next.min } : null,
    perCredit: POINTS_PER_CREDIT,
    items: items.reverse(),
    ledger: (ledger ?? []) as LedgerItem[],
  };
}

// One-time welcome points. Safe to call on every visit: it only adds them if the member has none yet.
export async function ensureWelcomePoints(userId: string) {
  const db = supabaseAdmin();
  const has = async () => {
    const { data } = await db.from("point_ledger").select("id,created_at").eq("user_id", userId).eq("reward_id", "welcome").order("created_at").order("id");
    return data ?? [];
  };
  if ((await has()).length) return;
  // fixed id per member: if two requests insert at the same moment, the second one is refused
  const h = createHash("sha1").update(`welcome:${userId}`).digest("hex");
  const id = `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
  await db.from("point_ledger").insert({
    id, user_id: userId, delta: WELCOME_POINTS, kind: "adjust", reward_id: "welcome", reward_title: "Welcome points", note: "Thank you for joining", status: "done",
  });
  // two requests at the same moment: keep only the first
  const rows = await has();
  for (const extra of rows.slice(1)) await db.from("point_ledger").delete().eq("id", extra.id);
}

// Holiday bonus: +10 points for every class the member attended (checked in) between the promo dates.
// Safe to call on every visit: each class gets a fixed id, so a class can never be paid twice.
// Bonus points sit in the ledger, so they never count toward a tier and never extend the points expiry.
export async function ensureHolidayBonus(userId: string) {
  const db = supabaseAdmin();
  const { data: rows } = await db.from("bookings").select("id,class_key,checked_in_at")
    .eq("user_id", userId).eq("status", "booked").not("checked_in_at", "is", null)
    .gte("class_key", `${HOLIDAY_BONUS.from}_00:00`).lte("class_key", `${HOLIDAY_BONUS.to}_23:59`).limit(200);
  if (!rows?.length) return;
  const dayLabel = (key: string) => new Date(`${key.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const entries = rows.map((r) => {
    const h = createHash("sha1").update(`holiday:${r.id}`).digest("hex");
    return {
      id: `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`,
      user_id: userId, delta: HOLIDAY_BONUS.points, kind: "adjust", reward_id: "holiday-bonus", reward_title: HOLIDAY_BONUS.title,
      note: `Attended class on ${dayLabel(r.class_key)}`, status: "done", created_at: r.checked_in_at,
    };
  });
  await db.from("point_ledger").upsert(entries, { onConflict: "id", ignoreDuplicates: true });
}
