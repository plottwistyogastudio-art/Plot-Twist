import { NextResponse } from "next/server";
import { requireAdmin, forbidden } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase";
import { SLOTS } from "@/data/photoshoot";

// Everyone who has paid for the photoshoot, grouped by slot.
export async function GET(req: Request) {
  if (!(await requireAdmin(req))) return forbidden();
  const db = supabaseAdmin();
  const { data } = await db.from("photoshoot_bookings").select("slot, seats, user_id, order_id, orders!inner(status, amount, paid_at)").order("created_at");
  const paid = ((data ?? []) as any[]).filter((r) => (Array.isArray(r.orders) ? r.orders[0] : r.orders)?.status === "paid");
  const ids = [...new Set(paid.map((r) => r.user_id).filter(Boolean))];
  const { data: profiles } = ids.length ? await db.from("profiles").select("id, full_name, email, whatsapp").in("id", ids) : { data: [] };
  const slots = SLOTS.map((s) => ({
    ...s,
    people: paid.filter((r) => r.slot === s.id).map((r) => {
      const p = profiles?.find((x: any) => x.id === r.user_id) as any;
      const o = Array.isArray(r.orders) ? r.orders[0] : r.orders;
      return { name: p?.full_name || p?.email || "Member", whatsapp: p?.whatsapp ?? "", seats: r.seats as number, amount: o.amount as number };
    }),
  }));
  return NextResponse.json({ slots, seats: paid.reduce((n, r) => n + r.seats, 0), income: paid.reduce((n, r) => n + (Array.isArray(r.orders) ? r.orders[0] : r.orders).amount, 0) });
}
