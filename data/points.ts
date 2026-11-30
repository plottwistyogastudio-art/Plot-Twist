// Member points and tiers. Edit names, thresholds and multipliers here.
export const POINTS_PER_CREDIT = 10; // before the tier multiplier
export const TIER_WINDOW_DAYS = 365; // a member's tier follows the points earned in this many last days

export type Tier = { id: "silver" | "gold" | "platinum"; name: string; min: number; multiplier: number; blurb: string };

// min = points earned in the last 12 months. Names are yoga words: change them freely.
export const TIERS: Tier[] = [
  { id: "silver", name: "Warrior", min: 0, multiplier: 1, blurb: "Strong and showing up." },
  { id: "gold", name: "Goddess", min: 300, multiplier: 1.5, blurb: "Grounded and growing. Points count 1.5x." },
  { id: "platinum", name: "Lotus", min: 800, multiplier: 2, blurb: "Rooted and rising. Points count 2x." },
];

export function tierFor(windowPoints: number): Tier {
  let t = TIERS[0];
  for (const x of TIERS) if (windowPoints >= x.min) t = x;
  return t;
}
export function nextTier(t: Tier): Tier | null {
  const i = TIERS.findIndex((x) => x.id === t.id);
  return TIERS[i + 1] ?? null;
}
