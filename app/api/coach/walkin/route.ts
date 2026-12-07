import { NextResponse } from "next/server";
import { getUser, supabaseAdmin } from "@/lib/supabase";
import { approvedLink, checkinOpen, classTeacherId } from "@/lib/coach";
import { spotsLeft } from "@/lib/booking";
import { normalisePhone } from "@/lib/notify";

// { key, name, whatsapp? }  someone who came without booking on the website: added and ticked off right away
export async function POST(req: Request) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const link = await approvedLink(user.id);
  if (!link) return NextResponse.json({ error: "Your coach account is not approved yet." }, { status: 403 });
  const body = await req.json().catch(() => null);
  const key = String(body?.key ?? "");
  const name = String(body?.name ?? "").replace(/\s+/g, " ").trim();
  if (name.length < 2 || name.length > 80) return NextResponse.json({ error: "Please type the person's name." }, { status: 400 });
  if ((await classTeacherId(key)) !== link.teacherId) return NextResponse.json({ error: "That class is not yours." }, { status: 403 });
  if (!checkinOpen(key)) return NextResponse.json({ error: "You can add people from 1 hour before class until the next day." }, { status: 400 });
  const rawPhone = String(body?.whatsapp ?? "").trim();
  const phone = rawPhone ? normalisePhone(rawPhone) : "";
  if (rawPhone && (!phone || phone.endsWith("@g.us") || phone.length > 15)) return NextResponse.json({ error: "That WhatsApp number does not look right." }, { status: 400 });
  if ((await spotsLeft(key)) === 0) return NextResponse.json({ error: "The class is full." }, { status: 400 });
  const { error } = await supabaseAdmin().from("bookings").insert({
    user_id: null, guest_name: name, guest_whatsapp: phone || null, class_key: key, status: "booked", checked_in_at: new Date().toISOString(),
  });
  if (error) {
    const dup = /duplicate|unique/i.test(error.message);
    return NextResponse.json({ error: dup ? "This number is already in this class." : "Could not add this person. Try again." }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
