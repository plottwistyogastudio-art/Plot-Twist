import { NextResponse } from "next/server";
import { requireAdmin, forbidden } from "@/lib/admin";
import { getConfig, saveConfig } from "@/lib/config";
import { cancelClassSession } from "@/lib/booking";
import { getOffs, saveOffs, type CoachOff } from "@/lib/coach";
import { notifySubChange, sendToCoach } from "@/lib/coachNotify";
import { formatFullDay, parseISO } from "@/lib/dates";

// { id, action: "approve", sub: teacherId | "none" }  approve a coach's time off and pick the sub ("none" cancels the class)
// { id, action: "decline" }                            say no; the coach is told to talk to the studio
export async function POST(req: Request) {
  const admin = await requireAdmin(req);
  if (!admin) return forbidden();
  const body = await req.json().catch(() => ({}));
  const offs = await getOffs();
  const o = offs.find((x) => x.id === String(body?.id ?? ""));
  if (o && body?.action === "resub") return resub(o, offs, String(body?.sub ?? ""), admin.email ?? null);
  if (!o || o.status !== "pending") return NextResponse.json({ ok: false, message: "This request is no longer waiting." }, { status: 400 });
  const cfg = await getConfig();
  const coach = cfg.teachers.find((t) => t.id === o.teacherId)?.name ?? "coach";
  const first = coach.trim().split(/\s+/)[0];
  const [iso, time] = o.key.split("_");
  const cls = [...(cfg.week[new Date(`${iso}T00:00:00Z`).getUTCDay()] ?? []), ...(cfg.extraClasses[iso] ?? [])].find((c) => c.time === time);
  const label = `${formatFullDay(parseISO(iso))}, ${time} ${cls?.name ?? ""}`.trim();

  if (body?.action === "decline") {
    o.status = "declined";
    await saveOffs(offs, admin.email ?? null);
    await sendToCoach(o.teacherId, "About your time off", `Hi ${first}, we can't approve your time off for ${label}. Please talk to the studio.\n\nPlot Twist Studio`);
    return NextResponse.json({ ok: true });
  }
  if (body?.action !== "approve") return NextResponse.json({ ok: false, message: "Unknown action." }, { status: 400 });

  const sub = String(body?.sub ?? "");
  if (sub === "none") {
    const r = await cancelClassSession(o.key, admin.email ?? null);
    if (!r.ok) return NextResponse.json(r, { status: 400 });
  } else {
    if (!cfg.teachers.some((t) => t.id === sub) || sub === o.teacherId) return NextResponse.json({ ok: false, message: "Pick another coach as the sub." }, { status: 400 });
    const { error } = await saveConfig({ ...cfg, substitutes: { ...cfg.substitutes, [o.key]: sub } }, admin.email ?? null);
    if (error) return NextResponse.json({ ok: false, message: "Could not save the sub. Try again." }, { status: 500 });
    const subName = cfg.teachers.find((t) => t.id === sub)?.name ?? "a sub";
    await sendToCoach(sub, "You are subbing a class", `Hi ${subName.trim().split(/\s+/)[0]}, you're subbing ${label} (for ${coach}). Thank you!\n\nPlot Twist Studio`);
  }
  o.status = "approved";
  o.sub = sub;
  await saveOffs(offs, admin.email ?? null);
  await sendToCoach(o.teacherId, "Your time off is approved", `Hi ${first}, your time off for ${label} is approved ✅ ${sub === "none" ? "The class is cancelled." : "A sub is arranged."} Thank you!\n\nPlot Twist Studio`);
  return NextResponse.json({ ok: true });
}

// Change the sub after one was already arranged (any time before the class)
async function resub(o: CoachOff, offs: CoachOff[], sub: string, email: string | null) {
  const cfg = await getConfig();
  if (o.status !== "approved" || !o.sub || o.sub === "none") return NextResponse.json({ ok: false, message: "This class has no sub to change." }, { status: 400 });
  if (!cfg.teachers.some((t) => t.id === sub) || sub === o.teacherId) return NextResponse.json({ ok: false, message: "Pick another coach as the sub." }, { status: 400 });
  const before = cfg.substitutes[o.key] ?? o.sub;
  if (before === sub) return NextResponse.json({ ok: true });
  const { error } = await saveConfig({ ...cfg, substitutes: { ...cfg.substitutes, [o.key]: sub } }, email);
  if (error) return NextResponse.json({ ok: false, message: "Could not save the sub. Try again." }, { status: 500 });
  o.sub = sub;
  await saveOffs(offs, email);
  await notifySubChange(cfg, o.key, o.teacherId, before, sub);
  return NextResponse.json({ ok: true });
}
