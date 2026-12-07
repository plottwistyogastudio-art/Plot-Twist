import { NextResponse } from "next/server";
import { getUser } from "@/lib/supabase";
import { approvedLink, saveCoachPhone } from "@/lib/coach";
import { normalisePhone } from "@/lib/notify";

// { whatsapp }  the number the studio uses for class updates
export async function POST(req: Request) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const link = await approvedLink(user.id);
  if (!link) return NextResponse.json({ error: "Your coach account is not approved yet." }, { status: 403 });
  const body = await req.json().catch(() => null);
  const phone = normalisePhone(String(body?.whatsapp ?? ""));
  if (!phone || phone.endsWith("@g.us") || phone.length > 15) return NextResponse.json({ error: "That number does not look right. Use for example 0812 3456 7890." }, { status: 400 });
  const { error } = await saveCoachPhone(link.teacherId, phone, user.email ?? null);
  if (error) return NextResponse.json({ error: "Could not save. Try again." }, { status: 500 });
  return NextResponse.json({ ok: true, whatsapp: phone });
}
