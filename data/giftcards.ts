// Gift cards. A card is one regular package at its regular price (no promo, no referral discount).
// Change the list, the validity or the limits here.
export const GIFT_PACKAGE_IDS = ["drop-in", "pack-5", "pack-10"];
export const GIFT_VALID_MONTHS = 6;          // the card must be added to an account within this time
export const GIFT_REMIND_DAYS = 30;          // reminder email this many days before the card expires
export const GIFT_STORAGE_KEY = "pt_gift";   // remembers a gift code while the receiver signs up
export const GIFT_MESSAGE_MAX = 120;
export const GIFT_NAME_MAX = 24;

import { nyCardOn, xmasCardOn } from "@/lib/season";

// Card designs. "xmas" is on sale 4 to 31 December, the "ny-" designs 29 December to 10 January (see lib/season.ts).
// A card that was already bought keeps its design for good.
export type GiftStyle = "green" | "beige" | "xmas" | "ny-midnight" | "ny-confetti" | "ny-champagne";
export const GIFT_STYLES: { id: GiftStyle; label: string; note?: string; season?: "xmas" | "ny" }[] = [
  { id: "green", label: "Green" },
  { id: "beige", label: "Beige" },
  { id: "xmas", label: "Twistmas", note: "until 31 Dec", season: "xmas" },
  { id: "ny-midnight", label: "Midnight", note: "New Year", season: "ny" },
  { id: "ny-confetti", label: "Confetti", note: "New Year", season: "ny" },
  { id: "ny-champagne", label: "Champagne", note: "New Year", season: "ny" },
];
export const isGiftStyle = (s: unknown): s is GiftStyle => GIFT_STYLES.some((x) => x.id === s);
// Can this design be bought right now?
export const styleAvailable = (id: string, now: Date = new Date()) => {
  const st = GIFT_STYLES.find((x) => x.id === id);
  if (!st) return false;
  return st.season === "xmas" ? xmasCardOn(now) : st.season === "ny" ? nyCardOn(now) : true;
};
export const normaliseGiftCode = (s: string) => s.trim().toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 20);
