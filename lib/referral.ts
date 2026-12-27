import { supabaseAdmin } from "@/lib/supabase";
import {
  REFERRAL_DISCOUNT_PCT, REFERRAL_REWARD_POINTS,
  REFERRAL_ON_FIRST_PLOT, referralPrice,
} from "@/data/referral";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I
const make = () => "PLOT-" + Array.from({ length: 5 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join("");

// A member gets a code only after their first paid purchase. Created the first time it is needed.
export async function ensureReferralCode(userId: string): Promise<string | null> {
  const db = supabaseAdmin();
  if ((await paidOrderCount(userId)) === 0) return null;
  const { data: p } = await db.from("profiles").select("referral_code").eq("id", userId).maybeSingle();
  if (!p) return null; // no profile yet
  if (p.referral_code) return p.referral_code;
  for (let i = 0; i < 6; i++) {
    const code = make();
    const { error } = await db.from("profiles").update({ referral_code: code }).eq("id", userId).is("referral_code", null);
    if (!error) {
      const { data } = await db.from("profiles").select("referral_code").eq("id", userId).maybeSingle();
      if (data?.referral_code) return data.referral_code;
    }
  }
  return null;
}

export async function paidOrderCount(userId: string) {
  const { count } = await supabaseAdmin().from("orders").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("status", "paid").not("package_id", "like", "photoshoot%"); // a photoshoot seat is not a class purchase
  return count ?? 0;
}

// Does this member get the new-member discount on their next purchase?
export async function referralDiscountEligible(userId: string) {
  const { data: p } = await supabaseAdmin().from("profiles").select("referred_by").eq("id", userId).maybeSingle();
  if (!p?.referred_by) return false;
  return (await paidOrderCount(userId)) === 0;
}

// Price to charge for a package, with the referral discount if it applies.
export async function priceFor(userId: string, pkg: { price: number; oncePerPerson?: boolean; fixedPrice?: boolean; trial?: boolean }) {
  // fixed-price deals take no referral discount, except trial prices (the friend still gets the 10%)
  if (pkg.fixedPrice && !pkg.trial) return { amount: pkg.price, discount: 0 };
  const eligible = (REFERRAL_ON_FIRST_PLOT || !pkg.oncePerPerson) && (await referralDiscountEligible(userId));
  if (!eligible) return { amount: pkg.price, discount: 0 };
  const amount = referralPrice(pkg.price);
  return { amount, discount: pkg.price - amount };
}

// Link a new member to the member who invited them. Only before the first purchase, only once.
export async function applyReferralCode(userId: string, rawCode: string) {
  const db = supabaseAdmin();
  const code = rawCode.trim().toUpperCase();
  if (!code) return { ok: false as const, message: "Enter a code." };
  const { data: me } = await db.from("profiles").select("referred_by").eq("id", userId).maybeSingle();
  if (!me) return { ok: false as const, message: "Please finish creating your account first." };
  if (me.referred_by) return { ok: true as const, already: true };
  if ((await paidOrderCount(userId)) > 0) return { ok: false as const, message: "Referral codes are for new members only." };
  const { data: owner } = await db.from("profiles").select("id").eq("referral_code", code).maybeSingle();
  if (!owner || (await paidOrderCount(owner.id)) === 0) return { ok: false as const, message: "We could not find this code." };
  if (owner.id === userId) return { ok: false as const, message: "You cannot use your own code." };
  const { error } = await db.from("profiles").update({ referred_by: owner.id }).eq("id", userId).is("referred_by", null);
  if (error) return { ok: false as const, message: "Could not apply the code. Please try again." };
  return { ok: true as const, already: false };
}

// Called when an order is paid. If it is a referred member's first paid order, it counts for the referrer,
// and the referrer gets REFERRAL_REWARD_POINTS points for every such member (a trial package counts).
export async function qualifyReferral(userId: string) {
  const db = supabaseAdmin();
  const { data: p } = await db.from("profiles").select("referred_by, referral_qualified_at").eq("id", userId).maybeSingle();
  if (!p?.referred_by || p.referral_qualified_at) return;
  if ((await paidOrderCount(userId)) !== 1) return; // first paid order only
  const { data: marked } = await db.from("profiles").update({ referral_qualified_at: new Date().toISOString() })
    .eq("id", userId).is("referral_qualified_at", null).select("id").single();
  if (!marked) return;
  await grantPoints(p.referred_by, userId);
}

export async function referralStats(userId: string) {
  const { count } = await supabaseAdmin().from("profiles").select("id", { count: "exact", head: true }).eq("referred_by", userId).not("referral_qualified_at", "is", null);
  const q = count ?? 0;
  return { qualified: q, points: q * REFERRAL_REWARD_POINTS };
}

// Points go into the member's point ledger (shown in Account > Points)
async function grantPoints(referrerId: string, friendId: string) {
  const db = supabaseAdmin();
  const { data: f } = await db.from("profiles").select("full_name").eq("id", friendId).maybeSingle();
  const first = (f?.full_name as string | undefined)?.trim().split(/\s+/)[0];
  await db.from("point_ledger").insert({
    user_id: referrerId, delta: REFERRAL_REWARD_POINTS, kind: "adjust", reward_id: `referral-${friendId}`,
    reward_title: "Friend joined with your code", note: first ? `${first} joined` : null, status: "done",
  });
}

export { REFERRAL_DISCOUNT_PCT, REFERRAL_REWARD_POINTS };
