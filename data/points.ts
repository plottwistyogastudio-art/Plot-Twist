// Member points and tiers. Edit names, thresholds and multipliers here.
export const POINTS_PER_CREDIT = 10; // before the tier multiplier

export type Tier = { id: "silver" | "gold" | "platinum"; name: string; min: number; multiplier: number; blurb: string };

// Sephora style: min = points earned (before the multiplier) within one calendar year, 1 Jan to 31 Dec, Jakarta time.
// A tier is kept for the rest of that year AND the whole next year. After that the member must earn it again.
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
