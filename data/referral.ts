// Referral programme. Change the numbers here.
export const REFERRAL_DISCOUNT_PCT = 10;       // new member: % off their first purchase
export const REFERRAL_REWARD_POINTS = 30;      // referrer: points for EACH new member who joins (pays their first package, a trial counts)
// Can the 10% be combined with the First Plot opening deal? (true = yes)
export const REFERRAL_ON_FIRST_PLOT = false;

// Price after the referral discount, rounded DOWN to the nearest IDR 1.000 (so the friend always gets at least the %).
export function referralPrice(price: number) {
  return Math.floor((price * (100 - REFERRAL_DISCOUNT_PCT)) / 100 / 1000) * 1000;
}

export const REFERRAL_STORAGE_KEY = "pt_ref";
export const normaliseCode = (s: string) => s.trim().toUpperCase().replace(/\s+/g, "");
