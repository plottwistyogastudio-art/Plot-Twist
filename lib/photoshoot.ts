// Server only: seats, bookings and orders for the photoshoot.
import { supabaseAdmin } from "@/lib/supabase";
import { HOLD_MIN, SLOTS, SLOT_SEATS, findSlot, jakartaDay, pricePerSeat, priceIdNow, shootOpen } from "@/data/photoshoot";

type Row = { id: string; slot: string; seats: number; created_at: string; orders: { status: string; created_at: string } | { status: string; created_at: string }[] | null };

const orderOf = (r: Row) => (Array.isArray(r.orders) ? r.orders[0] : r.orders);

// A booking holds its seats when it is paid, or unpaid but still inside the QRIS window.
function holds(r: Row, now = Date.now()) {
  const o = orderOf(r);
  if (!o) return false;
  if (o.status === "paid") return true;
  return o.status === "pending" && now - Date.parse(o.created_at) < HOLD_MIN * 60_000;
}

async function rows(): Promise<Row[]> {
  const { data } = await supabaseAdmin().from("photoshoot_bookings")
    .select("id, slot, seats, created_at, orders(status, created_at)").order("created_at").order("id").limit(2000);
  return ((data ?? []) as unknown as Row[]);
}

export async function seatsLeft(): Promise<Record<string, number>> {
  const taken: Record<string, number> = {};
  for (const r of await rows()) if (holds(r)) taken[r.slot] = (taken[r.slot] ?? 0) + r.seats;
  return Object.fromEntries(SLOTS.map((s) => [s.id, Math.max(0, SLOT_SEATS - (taken[s.id] ?? 0))]));
}

export async function createPhotoshootOrder(user: { id: string }, input: { slot?: unknown; seats?: unknown }) {
  if (!shootOpen()) return { ok: false as const, message: "Bookings for the photoshoot are closed." };
  const slot = findSlot(String(input.slot ?? ""));
  if (!slot) return { ok: false as const, message: "Please pick a time slot." };
  const seats = Number(input.seats);
  if (seats !== 1 && seats !== 2) return { ok: false as const, message: "Please choose 1 or 2 seats." };
  const db = supabaseAdmin();

  // This member changing their mind: their earlier unpaid photoshoot order stops holding seats
  await db.from("orders").update({ status: "expired" }).eq("user_id", user.id).eq("status", "pending").like("package_id", "photoshoot%");

  if ((await seatsLeft())[slot.id] < seats) return { ok: false as const, message: seats === 2 ? "That slot does not have 2 seats left. Please pick another slot, or book 1 seat." : "That slot is full. Please pick another one." };

  const amount = pricePerSeat() * seats;
  const { data: order, error } = await db.from("orders")
    .insert({ user_id: user.id, package_id: priceIdNow(), amount, discount: 0 }).select("id, amount, status").single();
  if (error || !order) return { ok: false as const, message: "Could not create the order." };
  const { data: bk, error: e2 } = await db.from("photoshoot_bookings")
    .insert({ user_id: user.id, order_id: order.id, slot: slot.id, seats }).select("id").single();
  if (e2 || !bk) {
    await db.from("orders").delete().eq("id", order.id);
    return { ok: false as const, message: "Could not save the booking." };
  }

  // Two people may click the last seat at the same moment: whoever booked first keeps it, the other is turned back.
  let used = 0, fits = true;
  for (const r of await rows()) {
    if (r.slot !== slot.id || !holds(r)) continue;
    used += r.seats;
    if (r.id === bk.id) { fits = used <= SLOT_SEATS; break; }
  }
  if (!fits) {
    await db.from("orders").delete().eq("id", order.id); // the booking row goes with it
    return { ok: false as const, message: "Someone just took that seat. Please pick another slot." };
  }
  return { ok: true as const, order, slot, seats };
}

export async function slotLabel(orderId: string) {
  const { data } = await supabaseAdmin().from("photoshoot_bookings").select("slot, seats").eq("order_id", orderId).maybeSingle();
  const s = data ? findSlot(data.slot) : null;
  return s && data ? { seats: data.seats as number, when: `${s.start} – ${s.end}`, backdrop: s.backdrop } : null;
}

export async function myPhotoshoots(userId: string) {
  const { data } = await supabaseAdmin().from("photoshoot_bookings")
    .select("slot, seats, orders!inner(status, amount, created_at)").eq("user_id", userId).order("created_at", { ascending: false });
  return ((data ?? []) as any[]).map((r) => {
    const o = Array.isArray(r.orders) ? r.orders[0] : r.orders;
    const s = findSlot(r.slot);
    return { slot: r.slot, when: s ? `${s.start} – ${s.end}` : r.slot, backdrop: s?.backdrop ?? "light", seats: r.seats as number, status: o.status as string, amount: o.amount as number };
  }).filter((r) => r.status === "paid");
}

export { jakartaDay };
