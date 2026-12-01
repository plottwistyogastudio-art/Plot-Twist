import { NextResponse } from "next/server";
import { getUser } from "@/lib/supabase";
import { birthdayStatus, claimBirthday } from "@/lib/birthday";

export async function GET(req: Request) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  return NextResponse.json(await birthdayStatus(user.id));
}

export async function POST(req: Request) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const r = await claimBirthday(user.id);
  return NextResponse.json(r, { status: r.ok ? 200 : 400 });
}
