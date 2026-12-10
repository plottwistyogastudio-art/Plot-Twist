import { NextResponse } from "next/server";
import { requireAdmin, forbidden } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase";
import { normalisePhone, send, waEnabled } from "@/lib/notify";
import { memberEmailEnabled, sendEmail } from "@/lib/email";

// Promotions to members who signed up but never bought a package.
// WhatsApp first; email when there is no WhatsApp number (or WhatsApp fails). Each send is logged in site_config ("promo_log").

const LOG_KEY = "promo_log";
type Log = { sent: Record<string, string> };

const DEFAULT_MESSAGE = `Hi {first name}! 🤍 You signed up at Plot Twist but haven't tried a class yet.

Trial prices are just for you: 1 class for Rp 99.000, or 3 classes for Rp 97.000 each.

Got a referral code? Take another 10% off.

Book at plottwist.id
— Plot Twist Studio`;

async function readLog(): Promise<Log> {
  const { data } = await supabaseAdmin().from("site_config").select("value").eq("key", LOG_KEY).maybeSingle();
  const v = data?.value as Log | undefined;
  return { sent: v?.sent && typeof v.sent === "object" ? v.sent : {} };
}
async function writeLog(log: Log, email: string | null) {
  await supabaseAdmin().from("site_config").upsert({ key: LOG_KEY, value: log, updated_at: new Date().toISOString(), updated_by: email });
}

const firstName = (n: string) => n.trim().split(/\s+/)[0] || "there";
const fill = (msg: string, name: string) => msg.replace(/\{first name\}/gi, firstName(name)).replace(/\{name\}/gi, name.trim() || "there");

async function deliver(p: { name: string; whatsapp: string; email: string }, message: string) {
  const text = fill(message, p.name);
  if (waEnabled() && p.whatsapp && normalisePhone(p.whatsapp)) {
    if ((await send(p.whatsapp, text)).ok) return "whatsapp" as const;
  }
  if (memberEmailEnabled() && p.email && (await sendEmail(p.email, "A little something from Plot Twist", text, { toMember: true })).ok) return "email" as const;
  return "none" as const;
}

export async function GET(req: Request) {
  if (!(await requireAdmin(req))) return forbidden();
  const db = supabaseAdmin();
  const [{ data: profiles }, { data: paid }, log] = await Promise.all([
    db.from("profiles").select("id,full_name,email,whatsapp,marketing_opt_in,created_at").order("created_at", { ascending: false }).limit(3000),
    db.from("orders").select("user_id").eq("status", "paid").limit(20000),
    readLog(),
  ]);
  const buyers = new Set((paid ?? []).map((o) => o.user_id as string));
  const people = (profiles ?? []).filter((p) => !buyers.has(p.id)).map((p) => ({
    id: p.id as string, name: (p.full_name as string) || (p.email as string) || "Member", joined: p.created_at as string,
    contact: waEnabled() && p.whatsapp && normalisePhone(p.whatsapp) ? "whatsapp" : memberEmailEnabled() && p.email ? "email" : "none",
    optIn: !!p.marketing_opt_in, lastSent: log.sent[p.id] ?? null,
  }));
  return NextResponse.json({ people, defaultMessage: DEFAULT_MESSAGE, whatsapp: waEnabled(), email: memberEmailEnabled() });
}

// POST { action: "test", message }  -> sends one copy to the admin themselves
// POST { action: "send", message, userIds: [up to 5] } -> the page calls this in small batches
export async function POST(req: Request) {
  const admin = await requireAdmin(req);
  if (!admin) return forbidden();
  const b = await req.json().catch(() => ({}));
  const message = String(b.message ?? "").trim().slice(0, 1500);
  if (message.length < 10) return NextResponse.json({ error: "Please write a message first." }, { status: 400 });
  const db = supabaseAdmin();

  if (b.action === "test") {
    const { data: me } = await db.from("profiles").select("full_name,email,whatsapp").eq("id", admin.id).maybeSingle();
    const via = await deliver({ name: (me?.full_name as string) || "Sunita", whatsapp: (me?.whatsapp as string) || "", email: (me?.email as string) || admin.email || "" }, message);
    return NextResponse.json({ ok: via !== "none", via, error: via === "none" ? "Could not send. Add your WhatsApp number in your profile, and check that WhatsApp (Fonnte) is on." : undefined });
  }

  if (b.action === "send") {
    const ids: string[] = (Array.isArray(b.userIds) ? b.userIds : []).filter((x: unknown) => typeof x === "string").slice(0, 5);
    if (!ids.length) return NextResponse.json({ error: "Nobody selected." }, { status: 400 });
    // safety: only people who have still never bought
    const { data: paid } = await db.from("orders").select("user_id").eq("status", "paid").in("user_id", ids);
    const bought = new Set((paid ?? []).map((o) => o.user_id as string));
    const { data: rows } = await db.from("profiles").select("id,full_name,email,whatsapp").in("id", ids);
    const log = await readLog();
    const results: { id: string; name: string; via: string }[] = [];
    for (const p of rows ?? []) {
      if (bought.has(p.id)) { results.push({ id: p.id, name: p.full_name || "Member", via: "skipped" }); continue; }
      const via = await deliver({ name: p.full_name || "", whatsapp: p.whatsapp || "", email: p.email || "" }, message);
      if (via !== "none") log.sent[p.id] = new Date().toISOString();
      results.push({ id: p.id, name: p.full_name || p.email || "Member", via });
      await new Promise((r) => setTimeout(r, 700)); // slow and steady
    }
    await writeLog(log, admin.email ?? null);
    return NextResponse.json({ ok: true, results });
  }
  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}
