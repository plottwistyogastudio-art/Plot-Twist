import { OPENING_DATE, CLASS_CAPACITY } from "@/data/schedule";
import { firstPlot, grandOpening, packages, promo1111, trials, twistmas } from "@/data/packages";
import { supabaseAdmin } from "@/lib/supabase";

import { CANCEL_HOURS, findClass as findClassIn, classStart } from "@/lib/booking-shared";
import { getConfig, saveConfig } from "@/lib/config";
import { qualifyReferral } from "@/lib/referral";
import { activateGift } from "@/lib/giftcards";
import { isShootPackage } from "@/data/photoshoot";
import { onLeaveOn } from "@/lib/leave";
import { notifyBooked, notifyCancelled, notifyClassCancelled, notifyClassCancelledStudio, notifyPurchase, notifyPhotoshoot, normalisePhone, notifyGuestBooked, notifyGuestCancelled, notifyClassCancelledGuest } from "@/lib/notify";
export { CANCEL_HOURS, classStart };

// Looks the class up in the live (admin-edited) schedule
export async function findClass(key: string) {
  return findClassIn(key, await getConfig());
}
const allPackages = [...packages, ...trials, ...firstPlot, ...promo1111, ...grandOpening, ...twistmas];

// Validity rules.
// "purchase": the clock starts when the package is bought.
// "first_booking": the clock starts when the first class is booked with it.
const VALIDITY: Record<string, { days: number; from: "purchase" | "first_booking" }> = {
  "drop-in": { days: 7, from: "purchase" },
  "pack-5": { days: 35, from: "first_booking" },
  "pack-10": { days: 70, from: "first_booking" },
  "trial-1": { days: 7, from: "purchase" },
  "trial-3": { days: 21, from: "first_booking" },
  "first-plot-3": { days: 21, from: "first_booking" },
  "first-plot-5": { days: 35, from: "first_booking" },
  "promo-1111-3": { days: 21, from: "first_booking" },
  "promo-1111-5": { days: 35, from: "first_booking" },
  "promo-1111-11": { days: 84, from: "first_booking" },
  "grand-3": { days: 21, from: "first_booking" },
  "grand-5": { days: 35, from: "first_booking" },
  "grand-10": { days: 70, from: "first_booking" },
  "twistmas-5": { days: 35, from: "first_booking" },
  "twistmas-10": { days: 70, from: "first_booking" },
  "twistmas-20": { days: 175, from: "first_booking" },
};
const addDays = (days: number) => new Date(Date.now() + days * 86400_000).toISOString();

export const findPackage = (id: string) => allPackages.find((p) => p.id === id);

// Credit pack fields for a package (total, remaining and when it expires), used for purchases and gift cards
export function packFields(pkgId: string) {
  const pkg = findPackage(pkgId);
  if (!pkg) return null;
  const rule = VALIDITY[pkg.id] ?? { days: 30, from: "purchase" as const };
  return {
    total: pkg.classes, remaining: pkg.classes,
    expires_at: rule.from === "purchase" ? addDays(rule.days) : null,
    valid_days: rule.from === "first_booking" ? rule.days : null,
  };
}
export const classKey = (iso: string, time: string) => `${iso}_${time}`;

export type BookResult =
  | { status: "booked" | "waitlist"; bookingId: string; packRemaining: number | null }
  | { status: "needs_payment" }
  | { status: "error"; message: string };

async function usablePack(userId: string) {
  const db = supabaseAdmin();
  const { data } = await db
    .from("credit_packs")
    .select("*")
    .eq("user_id", userId)
    .gt("remaining", 0)
    .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
    .order("expires_at", { ascending: true, nullsFirst: false })
    .limit(1);
  return data?.[0] ?? null;
}

// Takes one credit. If the pack's validity starts at the first booking, start the clock now.
function useCredit(pack: { remaining: number; expires_at: string | null; valid_days: number | null }) {
  return {
    remaining: pack.remaining - 1,
    expires_at: pack.expires_at ?? (pack.valid_days ? addDays(pack.valid_days) : null),
  };
}

export async function spotsLeft(key: string) {
  const { count } = await supabaseAdmin()
    .from("bookings")
    .select("id", { count: "exact", head: true })
    .eq("class_key", key)
    .eq("status", "booked");
  return Math.max(0, CLASS_CAPACITY - (count ?? 0));
}

// Studio mats already taken for a class (booked and waitlisted members who chose a studio mat)
export async function studioMatsTaken(key: string, excludeBookingId?: string) {
  let q = supabaseAdmin().from("bookings").select("id", { count: "exact", head: true })
    .eq("class_key", key).eq("mat", "studio").in("status", ["booked", "waitlist"]);
  if (excludeBookingId) q = q.neq("id", excludeBookingId);
  const { count } = await q;
  return count ?? 0;
}

export async function bookClass(userId: string, key: string): Promise<BookResult> {
  const db = supabaseAdmin();
  const cls = await findClass(key);
  if (!cls) return { status: "error", message: "This class does not exist." };
  if (cls.iso < OPENING_DATE) return { status: "error", message: "Bookings are not open for this date." };
  if (cls.session.cancelled) return { status: "error", message: "This class has been cancelled." };
  if (cls.session.invite) return { status: "error", message: "This is an invitation-only event. Open your invitation in Events and reply there." };
  const start = classStart(key);
  if (start.getTime() < Date.now()) return { status: "error", message: "This class has already started." };

  const { data: existing } = await db
    .from("bookings").select("id").eq("user_id", userId).eq("class_key", key).in("status", ["booked", "waitlist"]).limit(1);
  if (existing?.length) return { status: "error", message: "You already have a spot in this class." };
  // Holiday leave: packages are paused, so no booking on those dates
  const leave = await onLeaveOn(userId, cls.iso);
  if (leave) return { status: "error", message: `Your packages are paused from ${leave.start} to ${leave.end}. End your leave in Account > Packages to book this class.` };

  // Free (0 credit) classes: any signed-in member can book, no credit is used.
  const free = !!cls.session.free;
  const pack = free ? null : await usablePack(userId);
  if (!free && !pack) return { status: "needs_payment" };

  const left = await spotsLeft(key);
  if (left === 0) {
    // Waitlist closes CANCEL_HOURS before class. No credit is used until a spot opens.
    if (start.getTime() - Date.now() < CANCEL_HOURS * 3600_000)
      return { status: "error", message: "This class is full and the waitlist has closed." };
    const { data, error } = await db.from("bookings").insert({ user_id: userId, class_key: key, status: "waitlist" }).select("id").single();
    if (error) return { status: "error", message: "Could not join the waitlist." };
    notifyBooked(userId, key, "waitlist");
    return { status: "waitlist", bookingId: data.id, packRemaining: pack?.remaining ?? 0 };
  }

  // Take the credit first, only if still available (guards against double use)
  let takenRemaining = 0;
  if (pack) {
    const { data: taken } = await db.from("credit_packs")
      .update(useCredit(pack)).eq("id", pack.id).eq("remaining", pack.remaining).select("remaining").single();
    if (!taken) return { status: "error", message: "Please try again." };
    takenRemaining = taken.remaining;
  }

  const { data, error } = await db.from("bookings")
    .insert({ user_id: userId, class_key: key, status: "booked", pack_id: pack?.id ?? null }).select("id").single();
  if (error) {
    if (pack) await db.from("credit_packs").update({ remaining: pack.remaining, expires_at: pack.expires_at }).eq("id", pack.id);
    return { status: "error", message: "Could not book this class." };
  }

  // Two people may tap the last spot at the same moment. Check again after saving:
  // whoever is beyond the capacity (by booking order) is released and gets their credit back.
  const { data: order } = await db.from("bookings").select("id").eq("class_key", key).eq("status", "booked").order("created_at").order("id");
  const position = (order ?? []).findIndex((r) => r.id === data.id);
  if (position >= CLASS_CAPACITY) {
    await db.from("bookings").update({ status: "cancelled" }).eq("id", data.id);
    if (pack) await db.from("credit_packs").update({ remaining: pack.remaining, expires_at: pack.expires_at }).eq("id", pack.id);
    return { status: "error", message: "Sorry, someone just took the last spot. Please try again to join the waitlist." };
  }
  notifyBooked(userId, key, "booked");
  return { status: "booked", bookingId: data.id, packRemaining: pack ? takenRemaining : null };
}

// Cancel a booking. Credit is returned only up to CANCEL_HOURS before class.
export async function cancelBooking(userId: string, bookingId: string, opts: { refundAlways?: boolean; classCancelled?: boolean } = {}) {
  const db = supabaseAdmin();
  const { data: b } = await db.from("bookings").select("*").eq("id", bookingId).eq("user_id", userId).single();
  if (!b || b.status === "cancelled") return { ok: false, message: "Booking not found." };

  const hoursLeft = (classStart(b.class_key).getTime() - Date.now()) / 3600_000;
  const refund = b.status === "booked" && !!b.pack_id && (opts.refundAlways || hoursLeft >= CANCEL_HOURS);
  if (b.status === "booked" && hoursLeft < 0 && !opts.refundAlways) return { ok: false, message: "This class has already started." };

  await db.from("bookings").update({ status: "cancelled" }).eq("id", bookingId);
  if (refund && b.pack_id) {
    const { data: p } = await db.from("credit_packs").select("remaining").eq("id", b.pack_id).single();
    if (p) await db.from("credit_packs").update({ remaining: p.remaining + 1 }).eq("id", b.pack_id);
  }
  // If this was the booking that started the pack's validity clock and the credit
  // came back, the pack counts as unused again: the clock starts over at the next booking.
  if (refund && b.pack_id) {
    const { data: p } = await db.from("credit_packs").select("valid_days").eq("id", b.pack_id).single();
    if (p?.valid_days) {
      const { count } = await db.from("bookings").select("id", { count: "exact", head: true }).eq("pack_id", b.pack_id).eq("status", "booked");
      if ((count ?? 0) === 0) await db.from("credit_packs").update({ expires_at: null }).eq("id", b.pack_id);
    }
  }
  // A seat freed up (even a late cancel frees the seat, just no refund)
  if (opts.classCancelled) {
    notifyClassCancelled(userId, b.class_key, b.status === "booked");
    return { ok: true, refunded: refund };
  }
  if (b.status === "booked") await promoteWaitlist(b.class_key);
  notifyCancelled(userId, b.class_key, b.status === "booked", refund);
  return { ok: true, refunded: refund };
}

// Studio cancels ONE class on ONE date (the weekly timetable stays as it is).
// The class stays visible as "Cancelled", nobody can book it, every booking is cancelled,
// credits go back in full, and the waitlist is cleared. Everyone is notified.
export async function cancelClassSession(key: string, adminEmail: string | null) {
  const cfg = await getConfig();
  const cls = findClassIn(key, cfg);
  if (!cls) return { ok: false as const, message: "This class does not exist." };
  if (cls.session.cancelled) return { ok: false as const, message: "This class is already cancelled." };

  // 1. close it first so nobody can book while we cancel
  const next = { ...cfg, cancelledClasses: [...(cfg.cancelledClasses ?? []), key].sort() };
  const { error } = await saveConfig(next, adminEmail);
  if (error) return { ok: false as const, message: "Could not cancel the class. Try again." };

  // 2. cancel everyone (credit always returned, nobody is promoted from the waitlist)
  const db = supabaseAdmin();
  const { data: rows } = await db.from("bookings").select("id,user_id,status,guest_name,guest_whatsapp").eq("class_key", key).in("status", ["booked", "waitlist"]);
  let booked = 0, waitlist = 0;
  for (const r of rows ?? []) {
    if (!r.user_id) {
      // WhatsApp guest: no account and no credit, just cancel and tell them
      await db.from("bookings").update({ status: "cancelled" }).eq("id", r.id);
      if (r.guest_whatsapp) notifyClassCancelledGuest(r.guest_name ?? "", r.guest_whatsapp, key);
      if (r.status === "booked") booked++; else waitlist++;
      continue;
    }
    const res = await cancelBooking(r.user_id, r.id, { refundAlways: true, classCancelled: true });
    if (res.ok) { if (r.status === "booked") booked++; else waitlist++; }
  }
  notifyClassCancelledStudio(key, booked, waitlist);
  return { ok: true as const, booked, waitlist };
}

// Put a cancelled class back on sale (members who were cancelled are not re-booked)
export async function reopenClassSession(key: string, adminEmail: string | null) {
  const cfg = await getConfig();
  if (!(cfg.cancelledClasses ?? []).includes(key)) return { ok: false as const, message: "This class is not cancelled." };
  const { error } = await saveConfig({ ...cfg, cancelledClasses: cfg.cancelledClasses.filter((k) => k !== key) }, adminEmail);
  return error ? { ok: false as const, message: "Could not reopen the class. Try again." } : { ok: true as const };
}

// Admin adds someone who booked by WhatsApp and has no account: just a name and a number, no credit.
// They take a mat like everyone else (so capacity, check-in and coach fees all count them).
export async function bookGuest(
  rawName: string, rawPhone: string, key: string,
  opts: { mat?: "studio" | "own" | null; notify?: boolean } = {},
): Promise<{ ok: true; phone: string } | { ok: false; message: string }> {
  const db = supabaseAdmin();
  const name = rawName.replace(/\s+/g, " ").trim();
  if (name.length < 2 || name.length > 80) return { ok: false, message: "Please type the person's name." };
  const phone = normalisePhone(rawPhone);
  if (!phone || phone.endsWith("@g.us") || phone.length < 9 || phone.length > 15) return { ok: false, message: "That WhatsApp number does not look right. Use for example 0812 3456 7890." };

  const cls = await findClass(key);
  if (!cls) return { ok: false, message: "This class does not exist." };
  if (cls.iso < OPENING_DATE) return { ok: false, message: "Bookings are not open for this date." };
  if (cls.session.cancelled) return { ok: false, message: "This class has been cancelled." };
  if (classStart(key).getTime() < Date.now()) return { ok: false, message: "This class has already started." };

  const { data: existing } = await db.from("bookings").select("id").eq("guest_whatsapp", phone).eq("class_key", key).in("status", ["booked", "waitlist"]).limit(1);
  if (existing?.length) return { ok: false, message: "This number is already in this class." };
  if ((await spotsLeft(key)) === 0) return { ok: false, message: "The class is full." };

  const { data, error } = await db.from("bookings")
    .insert({ user_id: null, guest_name: name, guest_whatsapp: phone, class_key: key, status: "booked", mat: opts.mat ?? null })
    .select("id").single();
  if (error || !data) {
    const missing = /guest_|user_id|null value/i.test(error?.message ?? "");
    return { ok: false, message: missing ? "The database is not ready for WhatsApp guests yet. Run the new SQL at the bottom of supabase/schema.sql in Supabase." : "Could not add this person. Try again." };
  }

  // Same last-spot check as members: whoever is beyond the capacity (by booking order) is released
  const { data: order } = await db.from("bookings").select("id").eq("class_key", key).eq("status", "booked").order("created_at").order("id");
  if ((order ?? []).findIndex((r) => r.id === data.id) >= CLASS_CAPACITY) {
    await db.from("bookings").update({ status: "cancelled" }).eq("id", data.id);
    return { ok: false, message: "The class just became full." };
  }
  if (opts.notify) notifyGuestBooked(name, phone, key);
  return { ok: true, phone };
}

// Admin removes a WhatsApp guest from a class. No credit is involved; the seat is freed for the waitlist.
export async function cancelGuestBooking(bookingId: string, opts: { notify?: boolean } = {}) {
  const db = supabaseAdmin();
  const { data: b } = await db.from("bookings").select("*").eq("id", bookingId).is("user_id", null).single();
  if (!b || b.status === "cancelled") return { ok: false, message: "Booking not found." };
  await db.from("bookings").update({ status: "cancelled" }).eq("id", bookingId);
  if (b.status === "booked") await promoteWaitlist(b.class_key);
  if (opts.notify !== false && b.guest_whatsapp) notifyGuestCancelled(b.guest_name ?? "", b.guest_whatsapp, b.class_key);
  return { ok: true, refunded: false };
}

// Move the first person on the waitlist who still has a credit into the class.
async function promoteWaitlist(key: string) {
  const db = supabaseAdmin();
  const { data: queue } = await db.from("bookings")
    .select("*").eq("class_key", key).eq("status", "waitlist").order("created_at", { ascending: true });
  for (const w of queue ?? []) {
    if ((await spotsLeft(key)) === 0) return;
    if ((await findClass(key))?.session.free) {
      await db.from("bookings").update({ status: "booked", pack_id: null }).eq("id", w.id);
      notifyBooked(w.user_id, key, "promoted");
      return;
    }
    const pack = await usablePack(w.user_id);
    if (!pack) continue;
    const { data: taken } = await db.from("credit_packs")
      .update(useCredit(pack)).eq("id", pack.id).eq("remaining", pack.remaining).select("id").single();
    if (!taken) continue;
    await db.from("bookings").update({ status: "booked", pack_id: pack.id }).eq("id", w.id);
    notifyBooked(w.user_id, key, "promoted");
    return;
  }
}

export async function hasUsedFirstPlot(userId: string) {
  const { count } = await supabaseAdmin()
    .from("credit_packs").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("is_first_plot", true);
  return (count ?? 0) > 0;
}

// New member for trial prices: has never owned any credits and has no First Plot / trial
export async function trialEligible(userId: string) {
  const { count } = await supabaseAdmin().from("credit_packs").select("id", { count: "exact", head: true }).eq("user_id", userId);
  return (count ?? 0) === 0;
}

// Called when an order is paid: creates the credits, then books the chosen class.
export async function fulfillOrder(orderId: string) {
  const db = supabaseAdmin();
  const { data: order } = await db.from("orders").select("*").eq("id", orderId).single();
  if (!order) return { ok: false as const, message: "Order not found." };
  if (order.status === "paid") return { ok: true as const, already: true };

  // Mark paid first, only if still open: makes this safe to call twice.
  // An order that was closed as "expired" can still be paid (a very late payment, or you mark it paid by hand), so it counts as open.
  const { data: claimed } = await db.from("orders")
    .update({ status: "paid", paid_at: new Date().toISOString() }).eq("id", orderId).in("status", ["pending", "expired"]).select("id").single();
  if (!claimed) return { ok: true as const, already: true };

  // A gift card: the buyer paid, the credits go to whoever adds the card, not to the buyer
  if (order.gift_card_id) {
    await activateGift(order.gift_card_id);
    try { await qualifyReferral(order.user_id); } catch { /* never block a paid order */ }
    return { ok: true as const, booking: null };
  }

  // A photoshoot seat: the booking row already holds the slot, so there is nothing to add; just tell the studio and the buyer
  if (isShootPackage(order.package_id)) {
    // "1 free credit from Plot Twist": one class credit per seat, valid 30 days
    const { slotLabel } = await import("@/lib/photoshoot");
    const seats = (await slotLabel(order.id))?.seats ?? 1;
    const { error: ce } = await db.from("credit_packs").insert({
      user_id: order.user_id, package_id: "photoshoot-credit", total: seats, remaining: seats, expires_at: addDays(30), valid_days: null, is_first_plot: false,
    });
    if (ce) return { ok: false as const, message: "Could not add the free credit." };
    notifyPhotoshoot(order.user_id, order.id, order.amount);
    return { ok: true as const, booking: null };
  }

  const pkg = findPackage(order.package_id);
  if (!pkg) return { ok: false as const, message: "Unknown package." };
  const rule = VALIDITY[pkg.id] ?? { days: 30, from: "purchase" as const };
  const pack = {
    user_id: order.user_id, package_id: pkg.id, total: pkg.classes, remaining: pkg.classes,
    expires_at: rule.from === "purchase" ? addDays(rule.days) : null,
    valid_days: rule.from === "first_booking" ? rule.days : null,
  };
  let { error } = await db.from("credit_packs").insert({ ...pack, is_first_plot: !!(pkg.oncePerPerson || pkg.trial) });
  // The member already has a First Plot (two orders were paid): they paid, so they still get their credits,
  // just without the one-per-person flag.
  if (error && (pkg.oncePerPerson || pkg.trial) && error.code === "23505") {
    ({ error } = await db.from("credit_packs").insert({ ...pack, is_first_plot: false }));
  }
  if (error) return { ok: false as const, message: "Could not add credits." };

  notifyPurchase(order.user_id, pkg.name, pkg.classes, order.amount);
  try { await qualifyReferral(order.user_id); } catch { /* never block a paid order */ }

  const booking = order.class_key ? await bookClass(order.user_id, order.class_key) : null;
  return { ok: true as const, booking };
}

// Admin: move one specific waitlisted booking into the class (needs a free mat and a credit).
export async function promoteBooking(bookingId: string) {
  const db = supabaseAdmin();
  const { data: w } = await db.from("bookings").select("*").eq("id", bookingId).eq("status", "waitlist").single();
  if (!w) return { ok: false, message: "Waitlist entry not found." };
  if ((await spotsLeft(w.class_key)) === 0) return { ok: false, message: "The class is still full." };
  if ((await findClass(w.class_key))?.session.free) {
    await db.from("bookings").update({ status: "booked", pack_id: null }).eq("id", w.id);
    notifyBooked(w.user_id, w.class_key, "promoted");
    return { ok: true };
  }
  const pack = await usablePack(w.user_id);
  if (!pack) return { ok: false, message: "This member has no credit left." };
  const { data: taken } = await db.from("credit_packs")
    .update(useCredit(pack)).eq("id", pack.id).eq("remaining", pack.remaining).select("id").single();
  if (!taken) return { ok: false, message: "Please try again." };
  await db.from("bookings").update({ status: "booked", pack_id: pack.id }).eq("id", w.id);
  notifyBooked(w.user_id, w.class_key, "promoted");
  return { ok: true };
}
