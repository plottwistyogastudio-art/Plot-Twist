import { NextResponse } from "next/server";
import { getUser } from "@/lib/supabase";
import { chosenBy, getCatalog, redeemedCounts } from "@/lib/rewards";
import { getPoints } from "@/lib/points";

// What the member can trade points for, and how many points they have.
export async function GET(req: Request) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const [catalog, counts, pts, chosen] = await Promise.all([getCatalog(), redeemedCounts(), getPoints(user.id), chosenBy(user.id)]);
  const rewards = catalog.filter((r) => r.active).map((r) => ({
    id: r.id, title: r.title, desc: r.desc, kind: r.kind, points: r.points, minTier: r.minTier ?? null, image: r.image ?? null, credits: r.credits ?? null, discountPct: r.discountPct ?? null, validDays: r.validDays ?? null,
    done: !r.repeatable && chosen.has(r.id),
    left: r.stock === null ? null : Math.max(0, r.stock - (counts.get(r.id) ?? 0)),
  }));
  return NextResponse.json({ rewards, balance: pts.balance, tier: pts.tier.id });
}
