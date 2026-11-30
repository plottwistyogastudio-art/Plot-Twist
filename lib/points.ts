import { supabaseAdmin } from "@/lib/supabase";
import { findPackage } from "@/lib/booking-shared";
import { POINTS_PER_CREDIT, TIER_WINDOW_DAYS, nextTier, tierFor } from "@/data/points";

export type PointsItem = { order_id: string; package_id: string; credits: number; points: number; multiplier: number; tier: string; date: string };
export type LedgerItem = { id: string; delta: number; kind: string; reward_title: string | null; status: string; note: string | null; created_at: string };

const DAY = 86400_000;

// Points EARNED come from the member's PAID orders (so everything since the opening counts).
// Each purchase is multiplied by the tier the member had at that moment, which follows the points earned in the 12 months before it.
// Points SPENT or adjusted live in the point_ledger table.
export async function getPoints(userId: string) {
  const db = supabaseAdmin();
  const [{ data: orders }, { data: ledger }] = await Promise.all([
    db.from("orders").select("id,package_id,paid_at,created_at").eq("user_id", userId).eq("status", "paid").limit(1000),
    db.from("point_ledger").select("id,delta,kind,reward_title,status,note,created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(300),
  ]);
  const paid = (orders ?? [])
    .map((o) => ({ ...o, at: Date.parse(o.paid_at ?? o.created_at) }))
    .sort((a, b) => a.at - b.at);
  const items: PointsItem[] = [];
  for (const o of paid) {
    const credits = findPackage(o.package_id)?.classes ?? 0;
    if (credits <= 0) continue;
    const windowPts = items.filter((i) => Date.parse(i.date) > o.at - TIER_WINDOW_DAYS * DAY).reduce((n, i) => n + i.points, 0);
    const tier = tierFor(windowPts);
    items.push({
      order_id: o.id, package_id: o.package_id, credits, multiplier: tier.multiplier, tier: tier.name,
      points: Math.round(credits * POINTS_PER_CREDIT * tier.multiplier), date: new Date(o.at).toISOString(),
    });
  }
  const earned = items.reduce((n, i) => n + i.points, 0);
  const ledgerSum = (ledger ?? []).reduce((n, l) => n + l.delta, 0);
  const windowNow = items.filter((i) => Date.parse(i.date) > Date.now() - TIER_WINDOW_DAYS * DAY).reduce((n, i) => n + i.points, 0);
  const tier = tierFor(windowNow);
  const next = nextTier(tier);
  return {
    balance: Math.max(0, earned + ledgerSum), raw: earned + ledgerSum, earned, windowPoints: windowNow,
    tier: { id: tier.id, name: tier.name, multiplier: tier.multiplier, blurb: tier.blurb },
    next: next ? { name: next.name, multiplier: next.multiplier, toGo: Math.max(0, next.min - windowNow), min: next.min } : null,
    perCredit: POINTS_PER_CREDIT,
    items: items.reverse(),
    ledger: (ledger ?? []) as LedgerItem[],
  };
}
