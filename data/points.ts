// Member points, tiers and perks. Edit names, thresholds, multipliers and gifts here.
export const POINTS_PER_CREDIT = 10; // before the tier multiplier
export const POINTS_EXPIRE_DAYS = 365; // points go back to 0 after this many days without buying a package

export type TierId = "silver" | "gold" | "platinum";
export type Tier = { id: TierId; name: string; min: number; multiplier: number; blurb: string };

// min = points earned (before the multiplier) within one season. Names are yoga words.
// A tier is kept for the rest of the season AND the whole next season; after that the member must earn it again.
export const TIERS: Tier[] = [
  { id: "silver", name: "Warrior", min: 0, multiplier: 1, blurb: "Strong and showing up." },
  { id: "gold", name: "Goddess", min: 720, multiplier: 1, blurb: "Grounded and growing." },
  { id: "platinum", name: "Lotus", min: 1200, multiplier: 1.5, blurb: "Rooted and rising. Points count 1.5x." },
];

// The first season runs from the opening until 31 December 2027. After that a season is one calendar year (Jakarta time).
export const FIRST_SEASON = 2027;

// Birthday gift, claimed by the member in their birthday month (needs a birthdate in My account)
export const BIRTHDAY_GIFT: Record<TierId, { points?: number; credits?: number; text: string }> = {
  silver: { points: 50, text: "50 bonus points" },
  gold: { credits: 1, text: "1 free class" },
  platinum: { credits: 3, text: "3 free classes" },
};
export const BIRTHDAY_CREDIT_VALID_DAYS = 60;

export const tierRank = (id: TierId) => TIERS.findIndex((t) => t.id === id);
export function tierFor(points: number): Tier {
  let t = TIERS[0];
  for (const x of TIERS) if (points >= x.min) t = x;
  return t;
}
export function nextTier(t: Tier): Tier | null {
  return TIERS[tierRank(t.id) + 1] ?? null;
}

// Every member gets these once, as a thank-you for joining (new sign-ups and existing members alike)
export const WELCOME_POINTS = 20;

// Holiday bonus: extra points for every class a member actually attends (checked in by the coach or studio).
// Classes dated from `from` to `to` (Jakarta dates, both included). No daily limit.
export const HOLIDAY_BONUS = { points: 10, from: "2026-12-21", to: "2027-01-02", title: "Holiday bonus", label: "21 Dec to 2 Jan" };
