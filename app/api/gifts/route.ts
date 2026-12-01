import { NextResponse } from "next/server";
import { getUser } from "@/lib/supabase";
import { buyerGifts } from "@/lib/giftcards";

// Gift cards this member bought, with their status
export async function GET(req: Request) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  return NextResponse.json({ gifts: await buyerGifts(user.id) });
}
