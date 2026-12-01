import { NextResponse } from "next/server";
import { publicGift } from "@/lib/giftcards";

// What the receiver sees before adding the card. Public on purpose (the code is the secret).
export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const g = await publicGift(code);
  if (!g) return NextResponse.json({ error: "We could not find this gift card." }, { status: 404 });
  return NextResponse.json(g);
}
