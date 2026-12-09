// Invitation-only events (e.g. the Christmas gathering): who is invited, who replied, what they bring.
// Stored in site_config (key "invites"), so no SQL change is needed.
import { supabaseAdmin } from "@/lib/supabase";
import { siteUrl } from "@/lib/site";
import { normalisePhone, waEnabled } from "@/lib/notify";
import { memberEmailEnabled, sendEmail } from "@/lib/email";

export type Guest = {
  userId: string; name: string; whatsapp: string; email: string;
  status: "invited" | "going" | "declined";
  bring: string;        // what they bring to the potluck
  invitedAt: string;
  sentAt?: string;      // when the invitation message went out
  sentVia?: "whatsapp" | "email" | "none";
  remindedAt?: string;
  respondedAt?: string;
};

export type InviteEvent = {
  id: string; title: string; blurb: string; date: string; time: string; place: string;
  rsvpBy: string;       // YYYY-MM-DD, shown as "let us know by"
  maxGuests: number;
  poster: string;       // public path of the poster image
  potluck: boolean;     // bring something that starts with the first letter of your name
  guests: Guest[];
};

export const defaultInvites: InviteEvent[] = [
  {
    id: "merry-twisted", title: "Merry & Twisted", blurb: "Flow with Betty, then play and feast. You're on the list!",
    date: "2026-12-19", time: "15:00", place: "Plot Twist Studio, Lippo Karawaci", rsvpBy: "2026-12-11", maxGuests: 20,
    poster: "/events/merry-twisted.jpg", potluck: true, guests: [],
  },
];

const KEY = "invites";

export async function getInvites(): Promise<InviteEvent[]> {
  try {
    const { data } = await supabaseAdmin().from("site_config").select("value").eq("key", KEY).maybeSingle();
    const items = (data?.value as { items?: InviteEvent[] } | null)?.items;
    if (Array.isArray(items) && items.length) {
      // the reply-by date was corrected from Thu 10 Dec to Fri 11 Dec after the list was first saved
      for (const e of items) if (e.id === "merry-twisted" && e.rsvpBy === "2026-12-10") e.rsvpBy = "2026-12-11";
      return items;
    }
  } catch { /* fall back to the default */ }
  return structuredClone(defaultInvites);
}

export async function saveInvites(items: InviteEvent[], email: string | null) {
  return supabaseAdmin().from("site_config").upsert({ key: KEY, value: { items }, updated_at: new Date().toISOString(), updated_by: email });
}

export const letterOf = (name: string) => (name.trim().match(/\p{L}/u)?.[0] ?? "").toUpperCase();
export const firstName = (name: string) => name.trim().split(/\s+/)[0] || "there";

const fmtDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const fmtTime = (t: string) => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`; };
export const eventLink = (ev: InviteEvent) => `${siteUrl()}/events/${ev.id}`;

export function inviteText(ev: InviteEvent, g: Guest) {
  return [
    `Hi ${firstName(g.name)}! 💌 You're invited to ${ev.title}, our Plot Twist Christmas.`,
    "",
    `📅 ${fmtDay(ev.date)}, ${fmtTime(ev.time)} · ${ev.place}`,
    "🧘 Flow with Betty, then play and feast",
    "👗 Red or green is a must, Christmas accents are a bonus",
    ev.potluck ? `🍽 Potluck: bring something yummy that starts with ${letterOf(g.name)}, enough for about 15 people` : "",
    "🧘‍♀️ Please bring your own mat if you could, so others can use the studio mats",
    "",
    `Open your invitation and let us know by ${fmtDay(ev.rsvpBy)}:`,
    eventLink(ev),
    "",
    "This invitation is valid for 1 person only. See you there! 🎄",
    "— Plot Twist Studio",
  ].filter((l, i, a) => l !== "" || (a[i - 1] !== "" && i > 0)).join("\n");
}

export function reminderText(ev: InviteEvent, g: Guest) {
  return `Hi ${firstName(g.name)}! Just a nudge 🎄 Please let us know if you can join ${ev.title} on ${fmtDay(ev.date)} by ${fmtDay(ev.rsvpBy)}:\n${eventLink(ev)}\n\n— Plot Twist Studio`;
}

async function sendWa(target: string, message: string, imageUrl?: string) {
  const to = normalisePhone(target);
  if (!to) return false;
  try {
    const body = new FormData();
    body.append("target", to);
    body.append("message", message);
    if (imageUrl) body.append("url", imageUrl);
    const res = await fetch("https://api.fonnte.com/send", { method: "POST", headers: { Authorization: process.env.FONNTE_TOKEN! }, body, signal: AbortSignal.timeout(15000) });
    const j = await res.json().catch(() => null);
    if (!res.ok || j?.status === false) { console.error("Invite WhatsApp failed", res.status, j?.reason ?? j); return false; }
    return true;
  } catch (e) { console.error("Invite WhatsApp error", e); return false; }
}

// WhatsApp first (with the poster), email when there is no number or WhatsApp is off
export async function deliver(ev: InviteEvent, g: Guest, kind: "invite" | "reminder"): Promise<"whatsapp" | "email" | "none"> {
  const text = kind === "invite" ? inviteText(ev, g) : reminderText(ev, g);
  if (waEnabled() && g.whatsapp && (await sendWa(g.whatsapp, text, kind === "invite" ? `${siteUrl()}${ev.poster}` : undefined))) return "whatsapp";
  if (memberEmailEnabled() && g.email && (await sendEmail(g.email, kind === "invite" ? `You're invited: ${ev.title}` : `Reminder: ${ev.title}`, text, { toMember: true })).ok) return "email";
  return "none";
}

export const todayJ = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);

// ---- Schedule link: guests who say yes are booked into the class on the schedule (no credit, no 12-mat limit) ----
export const classKeyOf = (ev: InviteEvent) => `${ev.date}_${ev.time}`;

export async function syncBooking(ev: InviteEvent, g: Guest) {
  const db = supabaseAdmin();
  const key = classKeyOf(ev);
  const { data: rows } = await db.from("bookings").select("id").eq("user_id", g.userId).eq("class_key", key).in("status", ["booked", "waitlist"]);
  if (g.status === "going") {
    if (rows?.length) return;
    await db.from("bookings").insert({ user_id: g.userId, class_key: key, status: "booked", pack_id: null });
  } else if (rows?.length) {
    await db.from("bookings").update({ status: "cancelled" }).in("id", rows.map((r) => r.id));
  }
}
