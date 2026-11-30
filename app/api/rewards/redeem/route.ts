import { NextResponse } from "next/server";
import { getUser } from "@/lib/supabase";
import { redeem } from "@/lib/rewards";

export async function POST(req: Request) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const { rewardId } = await req.json().catch(() => ({}));
  const r = await redeem(user.id, String(rewardId ?? ""));
  if (!r.ok) return NextResponse.json({ ok: false, message: r.message }, { status: 400 });
  return NextResponse.json({ ok: true, title: r.reward.title, kind: r.reward.kind, code: r.code, balance: r.balance });
}
