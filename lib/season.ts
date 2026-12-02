// Seasonal looks. Everything switches itself on and off by date (Jakarta time) and repeats every year.
//   Christmas theme (snow, Santa hats, Christmas favicon):    3 to 28 December
//   New Year theme (confetti, party hats, New Year favicon):  29 December to 2 January
//   Gift card "Twistmas" designs on sale:                     3 to 31 December
//   Gift card "New Year" designs on sale:                     29 December to 10 January
// A gift card that was bought keeps its design for good, whatever the date.
export type Theme = "xmas" | "ny" | null;

function jakartaMD(now: Date): { m: number; d: number } {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", month: "numeric", day: "numeric" }).formatToParts(now);
  return { m: Number(p.find((x) => x.type === "month")?.value), d: Number(p.find((x) => x.type === "day")?.value) };
}

export function seasonTheme(now: Date = new Date()): Theme {
  const { m, d } = jakartaMD(now);
  if (m === 12 && d >= 3 && d <= 28) return "xmas";
  if ((m === 12 && d >= 29) || (m === 1 && d <= 2)) return "ny";
  return null;
}

export const xmasCardOn = (now: Date = new Date()) => { const { m, d } = jakartaMD(now); return m === 12 && d >= 3; };
export const nyCardOn = (now: Date = new Date()) => { const { m, d } = jakartaMD(now); return (m === 12 && d >= 29) || (m === 1 && d <= 10); };

// Kept only so the two old files (components/Christmas.tsx, components/XmasImg.tsx) still compile if they are still in the repo. They are no longer used and can be deleted.
export const xmasOn = (now: Date = new Date()) => seasonTheme(now) === "xmas";
