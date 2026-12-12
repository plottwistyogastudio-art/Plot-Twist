import { NextResponse } from "next/server";
import { getUser } from "@/lib/supabase";
import { OFF_HOURS, approvedLink, classTeacherId, getOffs, saveOffs } from "@/lib/coach";
import { getConfig } from "@/lib/config";
import { notifyStudio } from "@/lib/notify";
import { formatFullDay, parseISO } from "@/lib/dates";

// POST { key }  ask for time off for one of your classes (at least 48 hours before it; the studio approves)
// DELETE { id } take back a request that is still waiting
export async function POST(req: Request) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const link = await approvedLink(user.id);
  if (!link) return NextResponse.json({ error: "Your coach account is not approved yet." }, { status: 403 });
  const body = await req.json().catch(() => null);
  const key = String(body?.key ?? "");
  if ((await classTeacherId(key)) !== link.teacherId) return NextResponse.json({ error: "That class is not yours." }, { status: 403 });
  const [iso, time] = key.split("_");
  const start = new Date(`${iso}T${time}:00+07:00`).getTime();
  if (start - Date.now() < OFF_HOURS * 3600_000) return NextResponse.json({ error: "Time off needs at least 48 hours notice. Please talk to the studio." }, { status: 400 });
  const offs = await getOffs();
  if (offs.some((o) => o.key === key && o.teacherId === link.teacherId && (o.status === "pending" || o.status === "approved"))) return NextResponse.json({ error: "You already asked for this class." }, { status: 400 });
  const cfg0 = await getConfig();
  const wanted = String(body?.suggest ?? "");
  const suggest = wanted && wanted !== link.teacherId && cfg0.teachers.some((t) => t.id === wanted) ? wanted : undefined;
  offs.push({ id: crypto.randomUUID(), teacherId: link.teacherId, key, at: new Date().toISOString(), status: "pending", ...(suggest ? { suggest } : {}) });
  const { error } = await saveOffs(offs, user.email ?? null);
  if (error) return NextResponse.json({ error: "Could not send. Try again." }, { status: 500 });
  const cfg = cfg0;
  const name = cfg.teachers.find((t) => t.id === link.teacherId)?.name ?? "A coach";
  const cls = [...(cfg.week[new Date(`${iso}T00:00:00Z`).getUTCDay()] ?? []), ...(cfg.extraClasses[iso] ?? [])].find((c) => c.time === time);
  notifyStudio(`${name} minta off: ${formatFullDay(parseISO(iso))}, ${time} ${cls?.name ?? ""}\n${suggest ? `\nUsul sub: ${cfg.teachers.find((t) => t.id === suggest)?.name}.` : ""}\nPerlu disetujui dan dicarikan sub di Admin > Today.`);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const link = await approvedLink(user.id);
  if (!link) return NextResponse.json({ error: "Your coach account is not approved yet." }, { status: 403 });
  const id = String((await req.json().catch(() => null))?.id ?? "");
  const offs = await getOffs();
  const o = offs.find((x) => x.id === id && x.teacherId === link.teacherId);
  if (!o || o.status !== "pending") return NextResponse.json({ error: "This request can no longer be taken back. Please talk to the studio." }, { status: 400 });
  o.status = "cancelled";
  await saveOffs(offs, user.email ?? null);
  return NextResponse.json({ ok: true });
}
