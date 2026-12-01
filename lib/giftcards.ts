// Server only: gift cards.
// Flow: the buyer pays an order (lib/booking.ts fulfillOrder calls activateGift) -> the card is "active" and emailed ->
// anyone with the code adds it to their account (redeemGift) -> the credits go to that account.
import { supabaseAdmin } from "@/lib/supabase";
import { siteUrl } from "@/lib/site";
import { sendEmail, memberEmailEnabled } from "@/lib/email";
import { formatIDR, packages } from "@/data/packages";
import { GIFT_PACKAGE_IDS, GIFT_REMIND_DAYS, GIFT_VALID_MONTHS, GIFT_MESSAGE_MAX, GIFT_NAME_MAX, isGiftStyle, normaliseGiftCode, styleAvailable } from "@/data/giftcards";
import { findPackage, packFields } from "@/lib/booking";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I
const block = () => Array.from({ length: 4 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join("");
const makeCode = () => `TWIST-${block()}-${block()}`;
export const giftLink = (code: string) => `${siteUrl()}/gift/${code}`;
const SIGN = "\n\nPlot Twist Studio";
const classWord = (n: number) => `${n} ${n === 1 ? "class" : "classes"}`;
const jakartaToday = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

export type GiftInput = {
  packageId: string; toName: string; fromName: string; message?: string; style: string;
  delivery: string; recipientEmail?: string; deliverOn?: string;
};

// Validates the form and creates the (unpaid) card and its order. The caller starts the payment.
export async function createGift(user: { id: string; email?: string | null }, input: GiftInput) {
  const pkg = packages.find((p) => p.id === input.packageId && GIFT_PACKAGE_IDS.includes(p.id));
  if (!pkg) return { ok: false as const, message: "Please choose a gift." };
  const toName = String(input.toName ?? "").trim().slice(0, GIFT_NAME_MAX);
  const fromName = String(input.fromName ?? "").trim().slice(0, GIFT_NAME_MAX);
  if (!toName || !fromName) return { ok: false as const, message: "Please fill in both names." };
  const message = String(input.message ?? "").trim().slice(0, GIFT_MESSAGE_MAX);
  if (!isGiftStyle(input.style)) return { ok: false as const, message: "Please choose a card." };
  if (!styleAvailable(input.style)) return { ok: false as const, message: "That card design is not on sale right now. Please choose another one." };
  const delivery = input.delivery === "link" || input.delivery === "date" ? input.delivery : "email";
  const recipientEmail = String(input.recipientEmail ?? "").trim().toLowerCase();
  if (delivery !== "link" && !isEmail(recipientEmail)) return { ok: false as const, message: "Please enter a valid email for the receiver." };
  let deliverOn: string | null = null;
  if (delivery === "date") {
    deliverOn = String(input.deliverOn ?? "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(deliverOn) || deliverOn < jakartaToday()) return { ok: false as const, message: "Please pick a date that is today or later." };
  }
  const db = supabaseAdmin();
  let card: { id: string; code: string } | null = null;
  for (let i = 0; i < 6 && !card; i++) {
    const { data } = await db.from("gift_cards").insert({
      code: makeCode(), package_id: pkg.id, buyer_id: user.id, buyer_email: user.email ?? null,
      to_name: toName, from_name: fromName, message: message || null, style: input.style, delivery,
      recipient_email: delivery === "link" ? null : recipientEmail, deliver_on: deliverOn,
    }).select("id, code").single();
    if (data) card = data;
  }
  if (!card) return { ok: false as const, message: "Could not create the gift card." };
  const { data: order, error } = await db.from("orders")
    .insert({ user_id: user.id, package_id: pkg.id, amount: pkg.price, discount: 0, gift_card_id: card.id })
    .select("id, amount, status").single();
  if (error || !order) {
    await db.from("gift_cards").delete().eq("id", card.id);
    return { ok: false as const, message: "Could not create the order." };
  }
  return { ok: true as const, card, order, pkg };
}

const expiryDate = () => { const d = new Date(); d.setMonth(d.getMonth() + GIFT_VALID_MONTHS); return d.toISOString(); };
const niceDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" });

async function emailReceiver(c: any) {
  if (!c.recipient_email || !memberEmailEnabled()) return false;
  const p = findPackage(c.package_id);
  const text = `Hi ${c.to_name},\n\n${c.from_name} sent you a gift: ${p ? classWord(p.classes) : "a gift"} at Plot Twist Studio.${c.message ? `\n\n"${c.message}"` : ""}\n\nAdd it to your account here (you can create a free account on the way):\n${giftLink(c.code)}\n\nYour code: ${c.code}\nValid until ${niceDate(c.expires_at)}.${SIGN}`;
  const r = await sendEmail(c.recipient_email, `${c.from_name} sent you a gift`, text, { toMember: true });
  return r.ok;
}

// Called when the order is paid. Safe to call twice.
export async function activateGift(cardId: string) {
  const db = supabaseAdmin();
  const { data: claimed } = await db.from("gift_cards").update({ status: "active", expires_at: expiryDate() })
    .eq("id", cardId).eq("status", "pending").select("*").single();
  if (!claimed) return { ok: true as const, already: true };
  const p = findPackage(claimed.package_id);
  // Receiver email now, unless it is set for a later date (the cron sends it then)
  const later = claimed.delivery === "date" && claimed.deliver_on && claimed.deliver_on > jakartaToday();
  if (claimed.delivery !== "link" && !later) {
    if (await emailReceiver(claimed)) await db.from("gift_cards").update({ sent_at: new Date().toISOString() }).eq("id", cardId);
  }
  // Receipt for the buyer, with the link
  if (claimed.buyer_email && memberEmailEnabled()) {
    const how = claimed.delivery === "link" ? "Send this link to " + claimed.to_name + ":" : claimed.delivery === "date" || later
      ? `We will email ${claimed.to_name} on ${claimed.deliver_on}. You can also share the link yourself:` : `We emailed ${claimed.to_name}. You can also share the link yourself:`;
    await sendEmail(claimed.buyer_email, "Your gift card is ready",
      `Thank you! Your gift for ${claimed.to_name} (${p ? classWord(p.classes) : ""}) is paid.\n\n${how}\n${giftLink(claimed.code)}\n\nCode: ${claimed.code}\nValid until ${niceDate(claimed.expires_at)}. You can see its status under My account.${SIGN}`, { toMember: true });
  }
  // Heads up for the studio
  const studio = (process.env.NOTIFY_EMAIL_TO ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (studio.length) await sendEmail(studio, `Gift card bought: ${p?.name ?? claimed.package_id}`, `${claimed.from_name} bought a gift card for ${claimed.to_name}: ${p?.name} (${p ? formatIDR(p.price) : ""}).\nCode ${claimed.code}`);
  return { ok: true as const };
}

// What the receiver sees on /gift/CODE (no login needed). Nothing private is returned.
export async function publicGift(rawCode: string) {
  const code = normaliseGiftCode(rawCode);
  const { data: c } = await supabaseAdmin().from("gift_cards")
    .select("code, package_id, to_name, from_name, message, style, status, expires_at").eq("code", code).maybeSingle();
  if (!c || c.status === "pending") return null;
  const p = findPackage(c.package_id);
  if (!p) return null;
  const expired = c.status === "active" && !!c.expires_at && new Date(c.expires_at).getTime() < Date.now();
  return {
    code: c.code, toName: c.to_name, fromName: c.from_name, message: c.message ?? "", style: c.style as string,
    classes: p.classes, packName: p.name, validity: p.validity, expiresAt: c.expires_at as string,
    state: (c.status === "redeemed" ? "redeemed" : expired ? "expired" : "active") as "active" | "redeemed" | "expired",
  };
}

// Adds the card to this member's account. Whoever holds the code first gets it.
export async function redeemGift(userId: string, rawCode: string) {
  const db = supabaseAdmin();
  const code = normaliseGiftCode(rawCode);
  const { data: c } = await db.from("gift_cards").select("*").eq("code", code).maybeSingle();
  if (!c || c.status === "pending") return { ok: false as const, message: "We could not find this gift card." };
  if (c.status === "redeemed") return { ok: false as const, message: c.redeemed_by === userId ? "You already added this gift card." : "This gift card has already been used." };
  if (c.expires_at && new Date(c.expires_at).getTime() < Date.now()) return { ok: false as const, message: "This gift card has expired." };
  const f = packFields(c.package_id);
  if (!f) return { ok: false as const, message: "Unknown package." };
  // Claim first (only if still active) so two people can never both get it
  const { data: claimed } = await db.from("gift_cards")
    .update({ status: "redeemed", redeemed_by: userId, redeemed_at: new Date().toISOString() })
    .eq("id", c.id).eq("status", "active").select("id").single();
  if (!claimed) return { ok: false as const, message: "This gift card has already been used." };
  const { error } = await db.from("credit_packs").insert({ user_id: userId, package_id: `gift-${c.package_id}`, ...f });
  if (error) {
    await db.from("gift_cards").update({ status: "active", redeemed_by: null, redeemed_at: null }).eq("id", c.id);
    return { ok: false as const, message: "Could not add the credits. Please try again." };
  }
  const p = findPackage(c.package_id)!;
  if (c.buyer_email && memberEmailEnabled()) {
    sendEmail(c.buyer_email, `${c.to_name} added your gift`, `Good news: ${c.to_name} just added your gift (${classWord(p.classes)}) to their Plot Twist account. Thank you for sharing the love!${SIGN}`, { toMember: true }).catch(() => {});
  }
  return { ok: true as const, classes: p.classes, validity: p.validity, packName: p.name };
}

// For the buyer's account page
export async function buyerGifts(userId: string) {
  const { data } = await supabaseAdmin().from("gift_cards")
    .select("id, code, package_id, to_name, message, style, delivery, deliver_on, status, expires_at, redeemed_at, created_at")
    .eq("buyer_id", userId).neq("status", "pending").order("created_at", { ascending: false }).limit(50);
  return (data ?? []).map((g) => {
    const p = findPackage(g.package_id);
    const expired = g.status === "active" && !!g.expires_at && new Date(g.expires_at).getTime() < Date.now();
    return { id: g.id, code: g.code, link: giftLink(g.code), toName: g.to_name, packName: p?.name ?? g.package_id, classes: p?.classes ?? 0,
      status: (g.status === "redeemed" ? "redeemed" : expired ? "expired" : "active") as "active" | "redeemed" | "expired",
      expiresAt: g.expires_at, redeemedAt: g.redeemed_at, deliverOn: g.delivery === "date" ? g.deliver_on : null, createdAt: g.created_at };
  });
}

// Run by the cron: scheduled deliveries, and a reminder before a card expires. Each is sent once.
export async function processGiftCron() {
  const db = supabaseAdmin();
  let sent = 0;
  if (!memberEmailEnabled()) return { sent };
  const { data: due } = await db.from("gift_cards").select("*")
    .eq("status", "active").eq("delivery", "date").is("sent_at", null).lte("deliver_on", jakartaToday());
  for (const c of due ?? []) {
    const { data: mine } = await db.from("gift_cards").update({ sent_at: new Date().toISOString() }).eq("id", c.id).is("sent_at", null).select("id").single();
    if (!mine) continue;
    if (await emailReceiver(c)) sent++; else await db.from("gift_cards").update({ sent_at: null }).eq("id", c.id);
  }
  const soon = new Date(Date.now() + GIFT_REMIND_DAYS * 86400_000).toISOString();
  const { data: ending } = await db.from("gift_cards").select("*")
    .eq("status", "active").is("expiry_reminded_at", null).gt("expires_at", new Date().toISOString()).lte("expires_at", soon);
  for (const c of ending ?? []) {
    const { data: mine } = await db.from("gift_cards").update({ expiry_reminded_at: new Date().toISOString() }).eq("id", c.id).is("expiry_reminded_at", null).select("id").single();
    if (!mine) continue;
    const when = niceDate(c.expires_at);
    if (c.recipient_email) await sendEmail(c.recipient_email, "Your gift is waiting", `Hi ${c.to_name}, a gentle reminder: your Plot Twist gift from ${c.from_name} is still waiting and expires on ${when}.\n\nAdd it here: ${giftLink(c.code)}${SIGN}`, { toMember: true });
    if (c.buyer_email) await sendEmail(c.buyer_email, `${c.to_name} has not added your gift yet`, `Hi, your gift for ${c.to_name} has not been added yet and expires on ${when}. A little nudge might help. The link: ${giftLink(c.code)}${SIGN}`, { toMember: true });
    sent++;
  }
  return { sent };
}
