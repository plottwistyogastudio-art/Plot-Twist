import { NextResponse } from "next/server";
import { requireAdmin, forbidden } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase";
import { normalisePhone, send, waEnabled } from "@/lib/notify";
import { memberEmailEnabled, sendEmail } from "@/lib/email";

// Messages to members. WhatsApp first; email when there is no WhatsApp number (or WhatsApp fails).
// Audience: "never" = signed up but never bought (the trial promo), "bought" = has bought, "all" = everyone.
// Each send is logged in site_config: "promo_log" for the trial promo, "broadcast_log" for every other audience,
// so a news message never blocks the trial promo (and the other way round).

const LOG_KEY = "promo_log";
const BROADCAST_KEY = "broadcast_log";
type Log = { sent: Record<string, string> };
type Audience = "never" | "bought" | "all";

const DEFAULT_MESSAGE = `Hi {first name}! 🤍 You signed up at Plot Twist but haven't tried a class yet.

Trial prices are just for you: 1 class for Rp 99.000, or 3 classes for Rp 97.000 each.

Got a referral code? Take another 10% off.

Book at plottwist.id
— Plot Twist Studio`;

const DEFAULT_SUBJECT = "A little something from Plot Twist";

const CIRCLE_MESSAGE = `Hi {first name}! 🤍

Twisty here! I made a little corner just for our Twisties: Plot Twist Circle, on WhatsApp. It's where I share class updates and perks first (Double Points included), and where you can find a class buddy and cheer each other on.

I'd love to have you in there:
https://chat.whatsapp.com/HSCKxsoc7f83uohIWJ3u0g

See you on the mat!
— Twisty 🌀`;

const CIRCLE_SUBJECT = "Plot Twist Circle is open 🌀";

async function readLog(key: string): Promise<Log> {
  const { data } = await supabaseAdmin().from("site_config").select("value").eq("key", key).maybeSingle();
  const v = data?.value as Log | undefined;
  return { sent: v?.sent && typeof v.sent === "object" ? v.sent : {} };
}
async function writeLog(key: string, log: Log, email: string | null) {
  await supabaseAdmin().from("site_config").upsert({ key, value: log, updated_at: new Date().toISOString(), updated_by: email });
}

const firstName = (n: string) => n.trim().split(/\s+/)[0] || "there";
const fill = (msg: string, name: string) => msg.replace(/\{first name\}/gi, firstName(name)).replace(/\{name\}/gi, name.trim() || "there");
const asAudience = (v: unknown): Audience => (v === "bought" || v === "all" ? v : "never");

async function deliver(p: { name: string; whatsapp: string; email: string }, message: string, subject: string) {
  const text = fill(message, p.name);
  if (waEnabled() && p.whatsapp && normalisePhone(p.whatsapp)) {
    if ((await send(p.whatsapp, text)).ok) return "whatsapp" as const;
  }
  if (memberEmailEnabled() && p.email && (await sendEmail(p.email, subject, text, { toMember: true })).ok) return "email" as const;
  return "none" as const;
}

export async function GET(req: Request) {
  if (!(await requireAdmin(req))) return forbidden();
  const db = supabaseAdmin();
  const [{ data: profiles }, { data: paid }, promoLog, broadcastLog] = await Promise.all([
    db.from("profiles").select("id,full_name,email,whatsapp,marketing_opt_in,created_at").order("created_at", { ascending: false }).limit(3000),
    db.from("orders").select("user_id").eq("status", "paid").limit(20000),
    readLog(LOG_KEY),
    readLog(BROADCAST_KEY),
  ]);
  const buyers = new Set((paid ?? []).map((o) => o.user_id as string));
  const people = (profiles ?? []).map((p) => ({
    id: p.id as string, name: (p.full_name as string) || (p.email as string) || "Member", joined: p.created_at as string,
    contact: waEnabled() && p.whatsapp && normalisePhone(p.whatsapp) ? "whatsapp" : memberEmailEnabled() && p.email ? "email" : "none",
    optIn: !!p.marketing_opt_in, bought: buyers.has(p.id as string),
    lastSent: promoLog.sent[p.id] ?? null, lastBroadcast: broadcastLog.sent[p.id] ?? null,
  }));
  return NextResponse.json({
    people, defaultMessage: DEFAULT_MESSAGE, defaultSubject: DEFAULT_SUBJECT,
    circleMessage: CIRCLE_MESSAGE, circleSubject: CIRCLE_SUBJECT,
    whatsapp: waEnabled(), email: memberEmailEnabled(),
  });
}

// POST { action: "test", message, subject? }  -> sends one copy to the admin themselves
// POST { action: "send", message, subject?, audience?, userIds: [up to 5] } -> the page calls this in small batches
export async function POST(req: Request) {
  const admin = await requireAdmin(req);
  if (!admin) return forbidden();
  const b = await req.json().catch(() => ({}));
  const message = String(b.message ?? "").trim().slice(0, 1500);
  const subject = String(b.subject ?? "").trim().slice(0, 120) || DEFAULT_SUBJECT;
  if (message.length < 10) return NextResponse.json({ error: "Please write a message first." }, { status: 400 });
  const db = supabaseAdmin();

  if (b.action === "test") {
    const { data: me } = await db.from("profiles").select("full_name,email,whatsapp").eq("id", admin.id).maybeSingle();
    const via = await deliver({ name: (me?.full_name as string) || "Sunita", whatsapp: (me?.whatsapp as string) || "", email: (me?.email as string) || admin.email || "" }, message, subject);
    return NextResponse.json({ ok: via !== "none", via, error: via === "none" ? "Could not send. Add your WhatsApp number in your profile, and check that WhatsApp (Fonnte) is on." : undefined });
  }

  if (b.action === "send") {
    const audience = asAudience(b.audience);
    const ids: string[] = (Array.isArray(b.userIds) ? b.userIds : []).filter((x: unknown) => typeof x === "string").slice(0, 5);
    if (!ids.length) return NextResponse.json({ error: "Nobody selected." }, { status: 400 });
    // safety: the trial promo never goes to people who have bought; "bought" never goes to people who have not
    const { data: paid } = await db.from("orders").select("user_id").eq("status", "paid").in("user_id", ids);
    const bought = new Set((paid ?? []).map((o) => o.user_id as string));
    const { data: rows } = await db.from("profiles").select("id,full_name,email,whatsapp").in("id", ids);
    const logKey = audience === "never" ? LOG_KEY : BROADCAST_KEY;
    const log = await readLog(logKey);
    const results: { id: string; name: string; via: string }[] = [];
    for (const p of rows ?? []) {
      const wrong = (audience === "never" && bought.has(p.id)) || (audience === "bought" && !bought.has(p.id));
      if (wrong) { results.push({ id: p.id, name: p.full_name || "Member", via: "skipped" }); continue; }
      const via = await deliver({ name: p.full_name || "", whatsapp: p.whatsapp || "", email: p.email || "" }, message, subject);
      if (via !== "none") log.sent[p.id] = new Date().toISOString();
      results.push({ id: p.id, name: p.full_name || p.email || "Member", via });
      await new Promise((r) => setTimeout(r, 700)); // slow and steady
    }
    await writeLog(logKey, log, admin.email ?? null);
    return NextResponse.json({ ok: true, results });
  }
  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}
