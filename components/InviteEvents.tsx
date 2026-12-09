"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { authFetch } from "@/lib/supabase";

type Item = { id: string; title: string; date: string; time: string; place: string; rsvpBy: string; blurb: string; invited: boolean; status: "invited" | "going" | "declined" | null };
const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const clock = (t: string) => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`; };

export default function InviteEvents() {
  const [items, setItems] = useState<Item[] | null>(null);
  useEffect(() => { authFetch("/api/events/invite").then(async (r) => setItems(r.ok ? (await r.json()).events : [])).catch(() => setItems([])); }, []);
  if (!items?.length) return null;
  return (
    <div className="inv-list">
      {items.map((e) => {
        const inner = (
          <>
            <span className="inv-tag">{e.invited ? "YOU'RE INVITED" : "🔒 INVITATION ONLY"}</span>
            <span className="inv-title">{e.title}</span>
            <span className="inv-when">{day(e.date)} · {clock(e.time)} · {e.place}</span>
            {e.invited ? (
              <>
                <span className="inv-note">{e.status === "going" ? "You're going 🎉" : e.status === "declined" ? "You said you can't make it" : `Please reply by ${day(e.rsvpBy)}`}</span>
                <span className="inv-cta">View invitation &amp; RSVP →</span>
              </>
            ) : <span className="inv-note">This is a private event for invited guests.</span>}
          </>
        );
        return e.invited
          ? <Link key={e.id} href={`/events/${e.id}`} className="inv-card is-open">{inner}</Link>
          : <div key={e.id} className="inv-card is-locked" aria-disabled="true">{inner}</div>;
      })}
    </div>
  );
}
