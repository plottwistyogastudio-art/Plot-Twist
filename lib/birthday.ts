import { supabaseAdmin } from "@/lib/supabase";
import { getPoints } from "@/lib/points";
import { BIRTHDAY_CREDIT_VALID_DAYS, BIRTHDAY_GIFT, type TierId } from "@/data/points";

const jakarta = () => new Date(Date.now() + 7 * 3600_000);

export async function birthdayStatus(userId: string) {
  const db = supabaseAdmin();
  const { data: p } = await db.from("profiles").select("birthdate").eq("id", userId).maybeSingle();
  const pts = await getPoints(userId);
  const gift = BIRTHDAY_GIFT[pts.tier.id as TierId];
  const now = jakarta();
  const year = now.getUTCFullYear();
  if (!p?.birthdate) return { state: "no_birthdate" as const, gift: gift.text };
  const month = Number(String(p.birthdate).slice(5, 7));
  const { count } = await db.from("point_ledger").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("reward_id", `birthday-${year}`);
  if ((count ?? 0) > 0) return { state: "claimed" as const, gift: gift.text };
  if (month !== now.getUTCMonth() + 1) return { state: "wait" as const, gift: gift.text, month };
  return { state: "ready" as const, gift: gift.text, month };
}

export async function claimBirthday(userId: string) {
  const st = await birthdayStatus(userId);
  if (st.state !== "ready") return { ok: false as const, message: st.state === "claimed" ? "You already claimed this year's gift." : "Your gift is ready in your birthday month." };
  const db = supabaseAdmin();
  const pts = await getPoints(userId);
  const gift = BIRTHDAY_GIFT[pts.tier.id as TierId];
  const year = jakarta().getUTCFullYear();
  const { data: row, error } = await db.from("point_ledger").insert({
    user_id: userId, delta: gift.points ?? 0, kind: "adjust", reward_id: `birthday-${year}`, reward_title: "Birthday gift", note: gift.text, status: "done",
  }).select("id").single();
  if (error || !row) return { ok: false as const, message: error?.code === "23505" ? "You already claimed this year's gift." : "Could not add your gift. Please try again." };
  if (gift.credits) {
    const { error: e } = await db.from("credit_packs").insert({
      user_id: userId, package_id: "birthday-gift", total: gift.credits, remaining: gift.credits,
      expires_at: new Date(Date.now() + BIRTHDAY_CREDIT_VALID_DAYS * 86400_000).toISOString(),
    });
    if (e) { await db.from("point_ledger").delete().eq("id", row.id); return { ok: false as const, message: "Could not add your gift. Please try again." }; }
  }
  return { ok: true as const, text: gift.text };
}
