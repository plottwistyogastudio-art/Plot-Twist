// "Light & Dark Twist" yoga photoshoot, Saturday 30 January 2027 at Plot Twist Studio.
// Everything about the event lives here: dates, prices, slots. Change it here and the site follows.

export const SHOOT_DATE = "2027-01-30";
export const SHOOT_PRICE_ID = { early: "photoshoot-early", regular: "photoshoot-regular" } as const;
export const isShootPackage = (id: string) => id.startsWith("photoshoot");

// Bookings are open (and the slide shows on the home page) from SHOW_FROM until the day of the shoot.
export const SHOW_FROM = "2026-12-27";
export const SHOW_UNTIL = SHOOT_DATE;

export const EARLY_UNTIL = "2027-01-03";   // early bird price up to and including this day
export const EARLY_PRICE = 699000;         // per person, 30 minutes in front of the camera
export const REGULAR_PRICE = 799000;
export const SLOT_SEATS = 2;               // 2 people share each 60-minute slot
export const HOLD_MIN = 35;                // an unpaid QRIS holds its seats this long

export type Backdrop = "light" | "dark";
export type Slot = { id: string; start: string; end: string; backdrop: Backdrop };
export const SLOTS: Slot[] = [
  { id: "10:00", start: "10:00", end: "11:00", backdrop: "light" },
  { id: "11:10", start: "11:10", end: "12:10", backdrop: "light" },
  { id: "13:00", start: "13:00", end: "14:00", backdrop: "light" },
  { id: "14:10", start: "14:10", end: "15:10", backdrop: "light" },
  { id: "15:20", start: "15:20", end: "16:20", backdrop: "light" },
  { id: "17:00", start: "17:00", end: "18:00", backdrop: "dark" },
  { id: "18:10", start: "18:10", end: "19:10", backdrop: "dark" },
  { id: "19:20", start: "19:20", end: "20:20", backdrop: "dark" },
];
export const findSlot = (id: string) => SLOTS.find((s) => s.id === id);
export const BACKDROP_HOURS = { light: "10:00 – 16:20", dark: "17:00 – 20:20" } as const;

export const jakartaDay = (now = Date.now()) => new Date(now + 7 * 3600_000).toISOString().slice(0, 10);
export const shootOpen = (now = Date.now()) => { const d = jakartaDay(now); return d >= SHOW_FROM && d < SHOOT_DATE; };
export const showSlide = (now = Date.now()) => { const d = jakartaDay(now); return d >= SHOW_FROM && d <= SHOW_UNTIL; };
export const earlyBird = (now = Date.now()) => jakartaDay(now) <= EARLY_UNTIL;
export const pricePerSeat = (now = Date.now()) => (earlyBird(now) ? EARLY_PRICE : REGULAR_PRICE);
export const priceIdNow = (now = Date.now()) => (earlyBird(now) ? SHOOT_PRICE_ID.early : SHOOT_PRICE_ID.regular);
