// Christmas mode: snow, Santa hats on the logo and Twisty, and the Christmas favicon.
// Active every year from 4 to 31 December (Jakarta time), then switches itself off.
export const XMAS_FROM_DAY = 4;

export function xmasOn(now: Date = new Date()): boolean {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", month: "numeric", day: "numeric" }).formatToParts(now);
  const month = Number(p.find((x) => x.type === "month")?.value);
  const day = Number(p.find((x) => x.type === "day")?.value);
  return month === 12 && day >= XMAS_FROM_DAY;
}
