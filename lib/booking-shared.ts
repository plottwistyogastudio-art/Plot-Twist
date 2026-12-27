// Safe to import in the browser (no database code)
import { firstPlot, grandOpening, packages, promo1111, trials, twistmas } from "@/data/packages";
export const findPackage = (id: string) => [...packages, ...trials, ...firstPlot, ...promo1111, ...grandOpening, ...twistmas].find((p) => p.id === id);

export const packLabel = (id: string): string =>
  id === "photoshoot-credit" ? "Photoshoot free credit" : id.startsWith("photoshoot") ? "Light & Dark Twist photoshoot" :
  id.startsWith("gift-") ? `Gift · ${packLabel(id.slice(5))}` :
  findPackage(id)?.name ?? (id === "manual" ? "Added by studio" : id === "referral-reward" ? "Referral reward" : id === "points-reward" ? "Points reward" : id === "birthday-gift" ? "Birthday gift" : id);

// Hours before class when cancelling still returns the credit (also used in lib/booking.ts)
export const CANCEL_HOURS = 12;

import { defaultConfig, getClasses, type ClassSession, type SiteConfig } from "@/data/schedule";
import { parseISO } from "@/lib/dates";

export function findClass(key: string, cfg: SiteConfig = defaultConfig): { iso: string; session: ClassSession } | null {
  const [iso, time] = key.split("_");
  if (!iso || !time || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const session = getClasses(parseISO(iso), cfg).find((c) => c.time === time);
  return session ? { iso, session } : null;
}

// Studio is in Jakarta (UTC+7)
export const classStart = (key: string) => {
  const [iso, time] = key.split("_");
  return new Date(`${iso}T${time}:00+07:00`);
};
