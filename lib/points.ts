import { supabaseAdmin } from "@/lib/supabase";
import { findPackage } from "@/lib/booking-shared";
import { POINTS_PER_CREDIT } from "@/data/points";

export type PointsItem = { order_id: string; package_id: string; credits: number; points: number; date: string };

// Points are worked out from the member's PAID orders, so everything bought since the opening counts,
// and nothing extra needs to be stored. (Spending points on rewards will come with its own ledger.)
export async function getPoints(userId: string) {
  const { data } = await supabaseAdmin().from("orders")
    .select("id,package_id,paid_at,created_at").eq("user_id", userId).eq("status", "paid")
    .order("paid_at", { ascending: false, nullsFirst: false }).limit(500);
  const items: PointsItem[] = [];
  for (const o of data ?? []) {
    const credits = findPackage(o.package_id)?.classes ?? 0;
    if (credits <= 0) continue;
    items.push({ order_id: o.id, package_id: o.package_id, credits, points: credits * POINTS_PER_CREDIT, date: o.paid_at ?? o.created_at });
  }
  return { total: items.reduce((n, i) => n + i.points, 0), perCredit: POINTS_PER_CREDIT, items };
}
