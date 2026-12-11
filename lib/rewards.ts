import { supabaseAdmin } from "@/lib/supabase";
import { getPoints } from "@/lib/points";
import { tierRank, type TierId } from "@/data/points";

export type Reward = {
  id: string; title: string; desc: string; kind: "credit" | "discount" | "merch"; points: number;
  credits?: number; discountPct?: number; validDays?: number; stock: number | null; active: boolean;
  minTier?: TierId;       // only members of this tier or higher can trade for it
  maxPerYear?: number;    // most times one member can trade for it in a year (only when repeatable)
  repeatable?: boolean;   // default: each member can choose a reward once, ever
  image?: string;         // picture for merch, a path like /rewards/tee-bend.jpg
};

export const DEFAULT_REWARDS: Reward[] = [
  { id: "free-class", title: "1 free class", desc: "Adds 1 class credit to your account. Valid for 30 days.", kind: "credit", points: 200, credits: 1, validDays: 30, stock: null, active: true },
  { id: "disc-10", title: "10% off your next package", desc: "A one-time code, valid for 30 days.", kind: "discount", points: 250, discountPct: 10, validDays: 30, stock: null, active: true },
  { id: "tee-bend", title: "T-shirt: I bend so I don't break", desc: "Plot Twist tee. Pick it up at the studio.", kind: "merch", points: 300, stock: null, active: true, image: "/rewards/tee-bend.jpg" },
  { id: "tee-jamu", title: "T-shirt: I do yoga & drink jamu.", desc: "Plot Twist tee. Pick it up at the studio.", kind: "merch", points: 300, stock: null, active: true, image: "/rewards/tee-jamu.jpg" },
  { id: "free-10", title: "10 free classes", desc: "A whole pack on us. Valid for 90 days.", kind: "credit", points: 1000, credits: 10, validDays: 90, stock: null, active: true },
];

const KEY = "rewards";
// One-time switch to the Dec 2026 list (200 / 250 / 300 / 300 / 1.000 points). Runs once, then the admin's own edits are kept.
const LIST_VERSION_KEY = "rewards_list_v2";
export async function getCatalog(): Promise<Reward[]> {
  const db = supabaseAdmin();
  const [{ data }, { data: v }] = await Promise.all([
    db.from("site_config").select("value").eq("key", KEY).maybeSingle(),
    db.from("site_config").select("key").eq("key", LIST_VERSION_KEY).maybeSingle(),
  ]);
  if (!v) {
    const now = new Date().toISOString();
    await db.from("site_config").upsert({ key: KEY, value: DEFAULT_REWARDS, updated_by: "system", updated_at: now });
    await db.from("site_config").upsert({ key: LIST_VERSION_KEY, value: true, updated_by: "system", updated_at: now });
    return DEFAULT_REWARDS;
  }
  return Array.isArray(data?.value) ? (data!.value as Reward[]) : DEFAULT_REWARDS;
}
export async function saveCatalog(list: Reward[], email: string) {
  return supabaseAdmin().from("site_config").upsert({ key: KEY, value: list, updated_by: email, updated_at: new Date().toISOString() });
}

export function cleanCatalog(input: unknown): { error?: string; list?: Reward[] } {
  if (!Array.isArray(input) || input.length > 60) return { error: "Bad reward list." };
  const seen = new Set<string>();
  const list: Reward[] = [];
  for (const r of input as Record<string, unknown>[]) {
    const id = String(r.id ?? "").replace(/[^a-z0-9-]/gi, "").slice(0, 40);
    const title = String(r.title ?? "").trim().slice(0, 80);
    const kind = r.kind === "credit" || r.kind === "discount" ? r.kind : "merch";
    const points = Math.round(Number(r.points));
    if (!id || seen.has(id)) return { error: "Each reward needs its own id." };
    if (!title) return { error: "Every reward needs a name." };
    if (!Number.isFinite(points) || points < 1 || points > 100000) return { error: `Points for "${title}" must be a whole number from 1.` };
    seen.add(id);
    const out: Reward = { id, title, desc: String(r.desc ?? "").trim().slice(0, 140), kind, points, stock: null, active: r.active !== false };
    if (r.minTier === "gold" || r.minTier === "platinum") out.minTier = r.minTier;
    if (r.repeatable === true) out.repeatable = true;
    const img = String(r.image ?? "").trim();
    if (/^\/[A-Za-z0-9/_.-]{1,120}$/.test(img) && !img.includes("..")) out.image = img;
    if (r.maxPerYear !== null && r.maxPerYear !== "" && r.maxPerYear !== undefined) {
      const m = Math.round(Number(r.maxPerYear));
      if (!Number.isFinite(m) || m < 1 || m > 100) return { error: `"Max per member per year" for "${title}" must be 1 to 100.` };
      out.maxPerYear = m;
    }
    if (r.stock !== null && r.stock !== "" && r.stock !== undefined) {
      const s = Math.round(Number(r.stock));
      if (!Number.isFinite(s) || s < 0 || s > 100000) return { error: `Stock for "${title}" must be a whole number.` };
      out.stock = s;
    }
    if (kind === "credit") {
      out.credits = Math.round(Number(r.credits));
      if (!Number.isFinite(out.credits) || out.credits < 1 || out.credits > 50) return { error: `Credits for "${title}" must be 1 to 50.` };
    }
    if (kind === "discount") {
      out.discountPct = Math.round(Number(r.discountPct));
      if (!Number.isFinite(out.discountPct) || out.discountPct < 1 || out.discountPct > 100) return { error: `Discount for "${title}" must be 1 to 100%.` };
    }
    if (kind !== "merch") {
      out.validDays = Math.round(Number(r.validDays ?? 30));
      if (!Number.isFinite(out.validDays) || out.validDays < 1 || out.validDays > 365) out.validDays = 30;
    }
    list.push(out);
  }
  return { list };
}

export async function redeemedCounts() {
  const { data } = await supabaseAdmin().from("point_ledger").select("reward_id").eq("kind", "redeem");
  const m = new Map<string, number>();
  for (const r of data ?? []) if (r.reward_id) m.set(r.reward_id, (m.get(r.reward_id) ?? 0) + 1);
  return m;
}

const REGULAR = ["drop-in", "pack-5", "pack-10"];
const codeChars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const randomCode = () => "PTS-" + Array.from({ length: 6 }, () => codeChars[Math.floor(Math.random() * codeChars.length)]).join("");

export async function redeem(userId: string, rewardId: string) {
  const db = supabaseAdmin();
  const catalog = await getCatalog();
  const reward = catalog.find((r) => r.id === rewardId && r.active);
  if (!reward) return { ok: false as const, message: "This reward is not available." };

  const counts = await redeemedCounts();
  if (reward.stock !== null && (counts.get(reward.id) ?? 0) >= reward.stock) return { ok: false as const, message: "Sorry, this reward is all taken." };
  const pts = await getPoints(userId);
  if (reward.minTier && tierRank(pts.tier.id as TierId) < tierRank(reward.minTier)) return { ok: false as const, message: "This reward is for a higher tier." };
  if (!reward.repeatable) {
    const { count } = await db.from("point_ledger").select("id", { count: "exact", head: true })
      .eq("user_id", userId).eq("kind", "redeem").eq("reward_id", reward.id);
    if ((count ?? 0) > 0) return { ok: false as const, message: "You have already chosen this reward." };
  }
  if (reward.repeatable && reward.maxPerYear) {
    const since = new Date(Date.now() - 365 * 86400_000).toISOString();
    const { count } = await db.from("point_ledger").select("id", { count: "exact", head: true })
      .eq("user_id", userId).eq("kind", "redeem").eq("reward_id", reward.id).gte("created_at", since);
    if ((count ?? 0) >= reward.maxPerYear) return { ok: false as const, message: "You have reached the yearly limit for this reward." };
  }
  if (pts.balance < reward.points) return { ok: false as const, message: "You do not have enough points yet." };

  const { data: row, error } = await db.from("point_ledger").insert({
    user_id: userId, delta: -reward.points, kind: "redeem", reward_id: reward.id, reward_title: reward.title,
    status: reward.kind === "merch" ? "pending" : "done",
  }).select("id").single();
  if (error || !row) return { ok: false as const, message: "Could not trade the points. Please try again." };
  const undo = async (message: string) => { await db.from("point_ledger").delete().eq("id", row.id); return { ok: false as const, message }; };

  // two taps at the same moment: if the balance went below zero, undo this one
  if ((await getPoints(userId)).raw < 0) return undo("You do not have enough points yet.");

  let note: string | null = null;
  if (reward.kind === "credit") {
    const { error: e } = await db.from("credit_packs").insert({
      user_id: userId, package_id: "points-reward", total: reward.credits ?? 1, remaining: reward.credits ?? 1,
      expires_at: new Date(Date.now() + (reward.validDays ?? 30) * 86400_000).toISOString(),
    });
    if (e) return undo("Could not add your free class. Your points were not used.");
  } else if (reward.kind === "discount") {
    const code = randomCode();
    const end = new Date(Date.now() + (reward.validDays ?? 30) * 86400_000 + 7 * 3600_000).toISOString().slice(0, 10);
    const { error: e } = await db.from("promo_codes").insert({
      code, kind: "percent", value: reward.discountPct ?? 10, package_ids: REGULAR,
      expires_at: `${end}T23:59:59+07:00`, max_uses: 1, one_per_person: true, new_members_only: false,
      note: `Points reward (${userId.slice(0, 8)})`,
    });
    if (e) return undo("Could not create your discount code. Your points were not used.");
    note = code;
    await db.from("point_ledger").update({ note: code }).eq("id", row.id);
  }
  return { ok: true as const, reward, code: note, balance: (await getPoints(userId)).balance };
}

// Rewards this member has already chosen (they stay visible but cannot be chosen again)
export async function chosenBy(userId: string) {
  const { data } = await supabaseAdmin().from("point_ledger").select("reward_id").eq("user_id", userId).eq("kind", "redeem");
  return new Set((data ?? []).map((r) => r.reward_id as string).filter(Boolean));
}
