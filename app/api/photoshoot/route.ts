import { NextResponse } from "next/server";
import { getUser, supabaseAdmin } from "@/lib/supabase";
import { siteUrl } from "@/lib/site";
import { createCheckout, dokuEnabled, invoiceFor } from "@/lib/doku";
import { closeStaleOrders } from "@/lib/orders";
import { createPhotoshootOrder, myPhotoshoots, seatsLeft } from "@/lib/photoshoot";
import { SLOT_SEATS, pricePerSeat, shootOpen, earlyBird } from "@/data/photoshoot";

// Public: how many seats each slot has left, and today's price. If signed in, also this member's paid bookings.
export async function GET(req: Request) {
  await closeStaleOrders();
  const user = await getUser(req);
  return NextResponse.json({
    open: shootOpen(), earlyBird: earlyBird(), price: pricePerSeat(), perSlot: SLOT_SEATS,
    left: await seatsLeft(), mine: user ? await myPhotoshoots(user.id) : [],
  });
}

// Book seats in a slot: creates the order, then starts the QRIS payment (same as buying a package).
export async function POST(req: Request) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  await closeStaleOrders();
  const r = await createPhotoshootOrder(user, body);
  if (!r.ok) return NextResponse.json({ error: r.message }, { status: 409 });
  const { order } = r;

  if (dokuEnabled() && process.env.NEXT_PUBLIC_PAYMENT_MODE !== "simulate") {
    const c = await createCheckout({ orderId: order.id, amount: order.amount, email: user.email ?? undefined, callbackUrl: `${siteUrl()}/photoshoot` });
    if (!c.ok) {
      await supabaseAdmin().from("orders").update({ status: "expired" }).eq("id", order.id).eq("status", "pending");
      return NextResponse.json({ error: c.message }, { status: 502 });
    }
    await supabaseAdmin().from("orders").update({ payment_ref: invoiceFor(order.id) }).eq("id", order.id);
    return NextResponse.json({ order, payUrl: c.url });
  }
  return NextResponse.json({ order, payUrl: null });
}
