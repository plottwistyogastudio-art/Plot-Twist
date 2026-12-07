import { NextResponse } from "next/server";
import { requireAdmin, forbidden } from "@/lib/admin";
import { classTeacherId, setDecision } from "@/lib/coach";
import { cancelClassSession } from "@/lib/booking";
import { announceDecision } from "@/lib/coachNotify";

// { key, action: "run" | "cancel" }  the studio's decision for a class under the minimum. The coach is told right away.
export async function POST(req: Request) {
  const admin = await requireAdmin(req);
  if (!admin) return forbidden();
  const body = await req.json().catch(() => ({}));
  const key = String(body?.key ?? "");
  const action = body?.action === "run" ? "run" : body?.action === "cancel" ? "cancel" : null;
  if (!action) return NextResponse.json({ ok: false, message: "Unknown action." }, { status: 400 });
  const teacherId = await classTeacherId(key);
  if (!teacherId) return NextResponse.json({ ok: false, message: "This class does not exist." }, { status: 404 });
  if (action === "cancel") {
    const r = await cancelClassSession(key, admin.email ?? null);
    if (!r.ok) return NextResponse.json(r, { status: 400 });
  }
  await setDecision(key, action, admin.email ?? null);
  await announceDecision(key, action, teacherId);
  return NextResponse.json({ ok: true });
}
