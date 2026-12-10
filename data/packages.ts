export type Pkg = {
  id: string;
  tag: string;
  name: string;
  classes: number;
  price: number; // in IDR
  desc: string;
  validity: string;
  featured?: boolean;
  regularPrice?: number; // shown struck through, for deals
  oncePerPerson?: boolean; // deal can only be bought once
  fixedPrice?: boolean; // no referral discount or promo code on top
  trial?: boolean; // trial price: new members only (nothing bought before), one trial per person
};

// Regular price list. Edit prices here.
export const packages: Pkg[] = [
  {
    id: "drop-in",
    tag: "Try one",
    name: "Drop-in",
    classes: 1,
    price: 120000,
    desc: "A single class, whenever you feel like it.",
    validity: "7 days from purchase",
  },
  {
    id: "pack-5",
    tag: "Flexible",
    name: "5 Class Pack",
    classes: 5,
    price: 560000,
    desc: "Five classes to use at your own pace.",
    validity: "5 weeks from your first booking",
  },
  {
    id: "pack-10",
    tag: "Best value per class",
    name: "10 Class Pack",
    classes: 10,
    price: 1040000,
    desc: "Ten classes for a steady weekly practice.",
    validity: "10 weeks from your first booking",
    featured: true,
  },
];

// Trial prices: for new members who have not bought anything yet. One trial per person (1 OR 3 classes).
export const trials: Pkg[] = [
  {
    id: "trial-1",
    tag: "Trial price",
    name: "Trial 1",
    classes: 1,
    price: 99000,
    regularPrice: 120000, // regular drop-in
    desc: "One class to see if Plot Twist is your kind of place.",
    validity: "7 days from purchase",
    trial: true,
    fixedPrice: true,
  },
  {
    id: "trial-3",
    tag: "Trial price",
    name: "Trial 3",
    classes: 3,
    price: 291000, // IDR 97.000 per class
    regularPrice: 360000, // 3 x drop-in
    desc: "Three classes to find your favourite teacher and style.",
    validity: "3 weeks from your first booking",
    featured: true,
    trial: true,
    fixedPrice: true,
  },
];

// Opening deal: new members only, one per person.
// IDR 98.000 per class (3) and IDR 93.000 per class (5).
export const firstPlotWindow = "Until 7 November 2026";
// First Plot cannot be bought after this moment (end of 7 Nov 2026, Jakarta time)
export const FIRST_PLOT_ENDS_AT = "2026-11-07T23:59:59+07:00";
export const firstPlotOpen = () => Date.now() <= new Date(FIRST_PLOT_ENDS_AT).getTime();

export const firstPlot: Pkg[] = [
  {
    id: "first-plot-3",
    tag: "Opening deal",
    name: "First Plot 3",
    classes: 3,
    price: 294000,
    regularPrice: 360000, // 3 x drop-in
    desc: "Three classes to start your story.",
    validity: "3 weeks from your first booking",
    oncePerPerson: true,
  },
  {
    id: "first-plot-5",
    tag: "Opening deal",
    name: "First Plot 5",
    classes: 5,
    price: 465000,
    regularPrice: 560000, // regular 5 Class Pack
    desc: "Five classes to settle into your practice.",
    validity: "5 weeks from your first booking",
    oncePerPerson: true,
  },
];

// Twist of Eleven (11.11) single-date sale: on sale 10-12 November 2026 (Jakarta time) only
export const promo1111Window = "10 to 12 November 2026";
export const PROMO_1111_STARTS_AT = "2026-11-10T00:00:00+07:00";
export const PROMO_1111_ENDS_AT = "2026-11-12T23:59:59+07:00";
export const promo1111Open = () => {
  const now = Date.now();
  return now >= new Date(PROMO_1111_STARTS_AT).getTime() && now <= new Date(PROMO_1111_ENDS_AT).getTime();
};

export const promo1111: Pkg[] = [
  {
    id: "promo-1111-3",
    tag: "Twist of Eleven",
    name: "Twist of Eleven · 3 Classes",
    classes: 3,
    price: 297000,
    regularPrice: 360000, // 3 x drop-in
    desc: "Three classes at a Twist of Eleven price.",
    validity: "3 weeks from your first booking",
    fixedPrice: true,
  },
  {
    id: "promo-1111-5",
    tag: "Twist of Eleven",
    name: "Twist of Eleven · 5 Classes",
    classes: 5,
    price: 480000,
    regularPrice: 560000, // regular 5 Class Pack
    desc: "Five classes at a Twist of Eleven price.",
    validity: "5 weeks from your first booking",
    fixedPrice: true,
  },
  {
    id: "promo-1111-11",
    tag: "Twist of Eleven",
    name: "Twist of Eleven · 11 + 1 Classes",
    classes: 12,
    price: 1111000,
    regularPrice: 1440000, // 12 x drop-in
    desc: "Buy 11 classes, get 1 free: 12 classes in total.",
    validity: "12 weeks from your first booking",
    featured: true,
    fixedPrice: true,
  },
];

// Grand Opening Week: on sale 18 to 30 November 2026 (Jakarta time) only, for everyone
export const grandOpeningWindow = "18 to 30 November 2026";
export const GRAND_OPENING_STARTS_AT = "2026-11-18T00:00:00+07:00";
export const GRAND_OPENING_ENDS_AT = "2026-11-30T23:59:59+07:00";
export const grandOpeningOpen = () => {
  const now = Date.now();
  return now >= new Date(GRAND_OPENING_STARTS_AT).getTime() && now <= new Date(GRAND_OPENING_ENDS_AT).getTime();
};

export const grandOpening: Pkg[] = [
  {
    id: "grand-3",
    tag: "Grand Opening Week",
    name: "Grand Opening · 3 Credits",
    classes: 3,
    price: 297000, // IDR 99.000 per class
    regularPrice: 360000, // 3 x drop-in
    desc: "Three classes to get started.",
    validity: "3 weeks from your first booking",
    fixedPrice: true,
  },
  {
    id: "grand-5",
    tag: "Grand Opening Week",
    name: "Grand Opening · 5 Credits",
    classes: 5,
    price: 485000, // IDR 97.000 per class
    regularPrice: 560000, // regular 5 Class Pack
    desc: "Five classes to settle into your practice.",
    validity: "5 weeks from your first booking",
    fixedPrice: true,
  },
  {
    id: "grand-10",
    tag: "Grand Opening Week",
    name: "Grand Opening · 10 Credits",
    classes: 10,
    price: 950000, // IDR 95.000 per class
    regularPrice: 1040000, // regular 10 Class Pack
    desc: "Ten classes for a steady weekly practice.",
    validity: "10 weeks from your first booking",
    featured: true,
    fixedPrice: true,
  },
];

// Twistmas (Christmas promo): on sale 4 to 31 December 2026 (Jakarta time). The dates are not shown on the website.
export const TWISTMAS_STARTS_AT = "2026-12-04T00:00:00+07:00";
export const TWISTMAS_ENDS_AT = "2026-12-31T23:59:59+07:00";
export const twistmasOpen = () => {
  const now = Date.now();
  return now >= new Date(TWISTMAS_STARTS_AT).getTime() && now <= new Date(TWISTMAS_ENDS_AT).getTime();
};

export const twistmas: Pkg[] = [
  {
    id: "twistmas-5",
    tag: "Twistmas",
    name: "Twistmas · 5 Classes",
    classes: 5,
    price: 490000, // IDR 98.000 per class
    regularPrice: 560000, // regular 5 Class Pack
    desc: "Five classes at a Twistmas price.",
    validity: "5 weeks from your first booking",
    fixedPrice: true,
  },
  {
    id: "twistmas-10",
    tag: "Twistmas",
    name: "Twistmas · 10 Classes",
    classes: 10,
    price: 940000, // IDR 94.000 per class
    regularPrice: 1040000, // regular 10 Class Pack
    desc: "Ten classes at a Twistmas price.",
    validity: "10 weeks from your first booking",
    fixedPrice: true,
  },
  {
    id: "twistmas-20",
    tag: "Twistmas",
    name: "Twistmas · 20 Classes",
    classes: 20,
    price: 1780000, // IDR 89.000 per class
    regularPrice: 2080000, // 20 classes at the regular 10 Class Pack rate
    desc: "Twenty classes for a whole season of practice.",
    validity: "25 weeks from your first booking",
    featured: true,
    fixedPrice: true,
  },
];

// 1040000 -> "IDR 1.040.000"
export function formatIDR(n: number) {
  return "IDR " + n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export function perClass(p: Pkg) {
  return Math.round(p.price / p.classes);
}
