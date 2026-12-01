import { NextResponse } from "next/server";
import { getUser, supabaseAdmin } from "@/lib/supabase";
import { siteUrl } from "@/lib/site";
import { createGift } from "@/lib/giftcards";
import { createCheckout, dokuEnabled, invoiceFor } from "@/lib/doku";
import { closeStaleOrders } from "@/lib/orders";

// Buy a gift card: creates the card and its order, then starts the QRIS payment (same as a package purchase).
export async function POST(req: Request) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  await closeStaleOrders();
  const r = await createGift(user, body);
  if (!r.ok) return NextResponse.json({ error: r.message }, { status: 400 });
  const { order, card } = r;

  if (dokuEnabled() && process.env.NEXT_PUBLIC_PAYMENT_MODE !== "simulate") {
    const c = await createCheckout({ orderId: order.id, amount: order.amount, email: user.email ?? undefined, callbackUrl: `${siteUrl()}/gift` });
    if (!c.ok) {
      await supabaseAdmin().from("orders").update({ status: "expired" }).eq("id", order.id).eq("status", "pending");
      await supabaseAdmin().from("gift_cards").delete().eq("id", card.id).eq("status", "pending");
      return NextResponse.json({ error: c.message }, { status: 502 });
    }
    await supabaseAdmin().from("orders").update({ payment_ref: invoiceFor(order.id) }).eq("id", order.id);
    return NextResponse.json({ order, cardId: card.id, payUrl: c.url });
  }
  return NextResponse.json({ order, cardId: card.id, payUrl: null });
}
