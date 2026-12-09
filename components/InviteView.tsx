"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { authFetch } from "@/lib/supabase";

type Data = {
  event: { id: string; title: string; blurb: string; date: string; time: string; place: string; rsvpBy: string; poster: string; potluck: boolean };
  me: { name: string; letter: string; status: "invited" | "going" | "declined"; bring: string };
  going: number; bringing: { letter: string; bring: string }[];
};
const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const short = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const clock = (t: string) => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`; };

export default function InviteView({ id }: { id: string }) {
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState("");
  const [bring, setBring] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await authFetch(`/api/events/invite/${id}`);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setErr(j.error ?? "Could not load."); return; }
    setD(j); setBring(j.me.bring);
  }, [id]);
  useEffect(() => { load(); }, [load]);

  async function reply(status: "going" | "declined") {
    setBusy(true); setMsg("");
    const r = await authFetch(`/api/events/invite/${id}`, { method: "POST", body: JSON.stringify({ status, bring }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setMsg(j.error ?? "Something went wrong."); return; }
    setMsg(status === "going" ? "Yay, see you there! 🎄" : "Thanks for letting us know. We'll miss you!");
    load();
  }

  if (err) return (<div className="inv-wrap"><h1 className="h1 h1-page">Invitation</h1><p className="lead">{err}</p><Link href="/login" className="btn btn-primary">Log in</Link></div>);
  if (!d) return <p className="muted">Loading…</p>;
  const { event: ev, me } = d;
  return (
    <div className="inv-wrap">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={ev.poster} alt={`${ev.title} invitation poster`} className="inv-poster" />
      <h1 className="h1 h1-page">{ev.title}</h1>
      <p className="lead">{day(ev.date)}, {clock(ev.time)} · {ev.place}</p>
      <p><b>{d.going}</b> going so far · This invitation is valid for 1 person only.</p>
      <ul className="inv-facts">
        <li>🧘 Flow with Betty, then play and feast</li>
        <li>👗 Dress code: red or green is a must. Christmas accents are a bonus.</li>
        <li>🧘‍♀️ Please bring your own mat if you could, so others can use the studio mats.</li>
        {ev.potluck && <li>🍽 Potluck: bring anything yummy that starts with <b className="inv-letter">{me.letter}</b>. Snack, food or drink, your pick (sate and spaghetti both work for S). Please make it enough for about 15 people.</li>}
      </ul>
      {ev.potluck && me.status !== "declined" && (
        <label className="inv-field">What will you bring?
          <input className="admin-input" value={bring} maxLength={60} placeholder={`Something with ${me.letter}…`} onChange={(e) => setBring(e.target.value)} />
        </label>
      )}
      <div className="inv-actions">
        <button className="btn btn-primary" disabled={busy} onClick={() => reply("going")}>{me.status === "going" ? "Update my reply" : "I'll be there"}</button>
        <button className="btn btn-secondary" disabled={busy} onClick={() => reply("declined")}>Can&apos;t make it</button>
      </div>
      <p className="muted small">Please reply by {short(ev.rsvpBy)}. {me.status === "going" ? "You're going 🎉" : me.status === "declined" ? "You replied that you can't make it. Changed your mind? Tap I'll be there." : ""}</p>
      {msg && <p className="flow-note" role="status">{msg}</p>}
      {ev.potluck && d.bringing.length > 0 && (
        <>
          <h2 className="h2">What others are bringing</h2>
          <ul className="inv-bring">{d.bringing.map((b, i) => <li key={i}><b>{b.letter}</b> {b.bring}</li>)}</ul>
        </>
      )}
    </div>
  );
}
