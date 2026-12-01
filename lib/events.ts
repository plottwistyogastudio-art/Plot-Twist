import { supabaseAdmin } from "@/lib/supabase";
import { tierRank, type TierId } from "@/data/points";

export type MemberEvent = {
  id: string; title: string; kind: "on" | "off"; event_date: string; event_time: string; place: string | null;
  description: string | null; min_tier: "gold" | "platinum"; spots: number; price: number; active: boolean;
};

export const jakartaToday = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
export const canJoin = (tier: TierId, e: Pick<MemberEvent, "min_tier">) => tierRank(tier) >= tierRank(e.min_tier);

export async function registeredCounts(ids: string[]) {
  const m = new Map<string, number>();
  if (!ids.length) return m;
  const { data } = await supabaseAdmin().from("member_event_registrations").select("event_id").in("event_id", ids);
  for (const r of data ?? []) m.set(r.event_id, (m.get(r.event_id) ?? 0) + 1);
  return m;
}
