// Gift cards. A card is one regular package at its regular price (no promo, no referral discount).
// Change the list, the validity or the limits here.
export const GIFT_PACKAGE_IDS = ["drop-in", "pack-5", "pack-10"];
export const GIFT_VALID_MONTHS = 6;          // the card must be added to an account within this time
export const GIFT_REMIND_DAYS = 30;          // reminder email this many days before the card expires
export const GIFT_STORAGE_KEY = "pt_gift";   // remembers a gift code while the receiver signs up
export const GIFT_MESSAGE_MAX = 120;
export const GIFT_NAME_MAX = 24;

export type GiftStyle = "green" | "beige" | "xmas";
export const GIFT_STYLES: { id: GiftStyle; label: string; note?: string }[] = [
  { id: "green", label: "Green" },
  { id: "beige", label: "Beige" },
  { id: "xmas", label: "Twistmas", note: "until 31 Dec" },
];
export const isGiftStyle = (s: unknown): s is GiftStyle => s === "green" || s === "beige" || s === "xmas";
export const normaliseGiftCode = (s: string) => s.trim().toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 20);
