import { siteUrl } from "@/lib/site";
import { NextResponse } from "next/server";
import { getUser, supabaseAdmin } from "@/lib/supabase";
import { findClass, findPackage, hasUsedFirstPlot, trialEligible } from "@/lib/booking";
import { paidOrderCount } from "@/lib/referral";
import { firstPlotOpen, grandOpening, grandOpeningOpen, promo1111, promo1111Open, twistmas, twistmasOpen } from "@/data/packages";
import { priceFor } from "@/lib/referral";
import { evaluatePromo } from "@/lib/promo";
import { createCheckout, dokuEnabled, invoiceFor } from "@/lib/doku";
import { closeOlderPending, closeStaleOrders } from "@/lib/orders";

export async function POST(req: Request) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const { packageId, classKey, promoCode } = await req.json();

  const pkg = findPackage(String(packageId));
  if (!pkg) return NextResponse.json({ error: "Unknown package." }, { status: 400 });
  if (classKey && !(await findClass(String(classKey)))) return NextResponse.json({ error: "Unknown class." }, { status: 400 });
  if (pkg.oncePerPerson && !firstPlotOpen())
    return NextResponse.json({ error: "First Plot has ended." }, { status: 409 });
  if (promo1111.some((p) => p.id === pkg.id) && !promo1111Open())
    return NextResponse.json({ error: "The Twist of Eleven deal is only available 10 to 12 November." }, { status: 409 });
  if (grandOpening.some((p) => p.id === pkg.id) && !grandOpeningOpen())
    return NextResponse.json({ error: "The Grand Opening Week deal has ended." }, { status: 409 });
  if (twistmas.some((p) => p.id === pkg.id) && !twistmasOpen())
    return NextResponse.json({ error: "The Twistmas deal is not available right now." }, { status: 409 });
  if (pkg.trial && !((await trialEligible(user.id)) && (await paidOrderCount(user.id)) === 0))
    return NextResponse.json({ error: "Trial prices are for new members who have not bought a package yet." }, { status: 409 });
  if (pkg.oncePerPerson && (await hasUsedFirstPlot(user.id)))
    return NextResponse.json({ error: "First Plot can only be bought once per person." }, { status: 409 });

  // Close unpaid QRIS orders first: old ones, and this member's earlier open order for the same package
  await closeStaleOrders();
  await closeOlderPending(user.id, pkg.id);

  // Price: referral discount, or a promo code if it gives more (they never combine)
  let amount: number, discount: number, appliedCode: string | null = null;
  if (promoCode) {
    const r = await evaluatePromo(user.id, String(promoCode), pkg);
    if (!r.ok) return NextResponse.json({ error: r.message }, { status: 409 });
    ({ amount, discount } = r);
    appliedCode = r.code;
    if (appliedCode) {
      // this member's earlier open orders with the same code no longer hold a use
      await supabaseAdmin().from("orders").update({ status: "expired" })
        .eq("user_id", user.id).eq("promo_code", appliedCode).eq("status", "pending");
    }
  } else {
    ({ amount, discount } = await priceFor(user.id, pkg));
  }
  const { data, error } = await supabaseAdmin().from("orders")
    .insert({ user_id: user.id, package_id: pkg.id, class_key: classKey ?? null, amount, discount, ...(appliedCode ? { promo_code: appliedCode } : {}) })
    .select("id, amount, status").single();
  if (error) return NextResponse.json({ error: "Could not create the order." }, { status: 500 });

  // Live payment: ask DOKU for a QRIS payment page for this order
  if (dokuEnabled() && process.env.NEXT_PUBLIC_PAYMENT_MODE !== "simulate") {
    const site = siteUrl();
    const r = await createCheckout({
      orderId: data.id, amount: data.amount, email: user.email ?? undefined,
      callbackUrl: `${site}/account`,
    });
    if (!r.ok) {
      await supabaseAdmin().from("orders").update({ status: "expired" }).eq("id", data.id).eq("status", "pending");
      return NextResponse.json({ error: r.message }, { status: 502 });
    }
    await supabaseAdmin().from("orders").update({ payment_ref: invoiceFor(data.id) }).eq("id", data.id);
    return NextResponse.json({ order: data, payUrl: r.url });
  }

  return NextResponse.json({ order: data, payUrl: null });
}
