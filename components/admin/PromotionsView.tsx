"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { authFetch } from "@/lib/supabase";

type P = { id: string; name: string; joined: string; contact: "whatsapp" | "email" | "none"; optIn: boolean; bought: boolean; lastSent: string | null; lastBroadcast: string | null };
type Audience = "never" | "bought" | "all";
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Jakarta" });
const DAYS14 = 14 * 86400_000;

export default function PromotionsView() {
  const [people, setPeople] = useState<P[] | null>(null);
  const [message, setMessage] = useState("");
  const [subject, setSubject] = useState("");
  const [tpl, setTpl] = useState({ promo: "", promoSubject: "", circle: "", circleSubject: "" });
  const [info, setInfo] = useState({ whatsapp: true, email: true });
  const [audience, setAudience] = useState<Audience>("never");
  const [who, setWho] = useState<"news" | "all">("news");
  const [skipRecent, setSkipRecent] = useState(true);
  const [off, setOff] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const load = useCallback(async () => {
    const r = await authFetch("/api/admin/promotions");
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg(j.error ?? "Could not load."); setPeople([]); return; }
    setPeople(j.people);
    setMessage((m) => m || j.defaultMessage); setSubject((s) => s || j.defaultSubject);
    setTpl({ promo: j.defaultMessage, promoSubject: j.defaultSubject, circle: j.circleMessage, circleSubject: j.circleSubject });
    setInfo({ whatsapp: j.whatsapp, email: j.email });
  }, []);
  useEffect(() => { load(); }, [load]);

  const lastOf = (p: P) => (audience === "never" ? p.lastSent : p.lastBroadcast);
  const recent = (p: P) => { const t = lastOf(p); return !!t && Date.now() - Date.parse(t) < DAYS14; };
  const inAudience = (p: P) => audience === "all" || (audience === "bought" ? p.bought : !p.bought);
  const pool = useMemo(() => (people ?? []).filter(inAudience), [people, audience]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = useMemo(() => pool.filter((p) => (who === "all" || p.optIn) && !(skipRecent && recent(p))), [pool, who, skipRecent, audience]); // eslint-disable-line react-hooks/exhaustive-deps
  const reachable = (p: P) => p.contact !== "none";
  const targets = shown.filter((p) => reachable(p) && !off.has(p.id));

  function useTemplate(kind: "promo" | "circle") {
    if (kind === "circle") { setMessage(tpl.circle); setSubject(tpl.circleSubject); setAudience("all"); }
    else { setMessage(tpl.promo); setSubject(tpl.promoSubject); setAudience("never"); }
    setOff(new Set());
  }

  async function test() {
    setBusy(true); setMsg("");
    const r = await authFetch("/api/admin/promotions", { method: "POST", body: JSON.stringify({ action: "test", message, subject }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    setMsg(r.ok && j.ok ? `Test sent to you by ${j.via === "whatsapp" ? "WhatsApp" : "email"}.` : j.error ?? "Could not send the test.");
  }
  async function sendAll() {
    if (!targets.length) return;
    if (!confirm(`Send this message to ${targets.length} ${targets.length === 1 ? "person" : "people"}? This cannot be undone.`)) return;
    setBusy(true); setMsg(""); setProgress({ done: 0, total: targets.length });
    let wa = 0, em = 0, fail = 0, done = 0;
    for (let i = 0; i < targets.length; i += 5) {
      const batch = targets.slice(i, i + 5).map((p) => p.id);
      const r = await authFetch("/api/admin/promotions", { method: "POST", body: JSON.stringify({ action: "send", message, subject, audience, userIds: batch }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setMsg(`Stopped after ${done} sent: ${j.error ?? "something went wrong"}.`); break; }
      for (const x of j.results as { via: string }[]) { if (x.via === "whatsapp") wa++; else if (x.via === "email") em++; else fail++; }
      done += batch.length; setProgress({ done, total: targets.length });
    }
    setBusy(false); setProgress(null);
    setMsg(`Done. ${wa} by WhatsApp, ${em} by email${fail ? `, ${fail} could not be reached` : ""}.`);
    await load();
  }

  if (!people) return <p className="muted">Loading…</p>;
  const news = pool.filter((p) => p.optIn).length;
  const recentN = pool.filter(recent).length;
  const never = people.filter((p) => !p.bought).length;
  const boughtN = people.length - never;
  const audLabel = audience === "never" ? "signed up, never bought" : audience === "bought" ? "have bought a package" : "members in total";

  return (
    <>
      <div className="admin-head"><h1 className="admin-title">Promotions</h1></div>
      <p className="muted small">Send a message to your members: the trial promo to people who have never bought, or news to everyone. WhatsApp first, email when there is no WhatsApp number.</p>
      {msg && <p className="flow-note" role="status">{msg}</p>}
      {!info.whatsapp && <p className="flow-error">WhatsApp (Fonnte) is not switched on, so only email can be sent.</p>}

      <div className="admin-stats">
        <div className="admin-stat"><div className="admin-stat-v">{pool.length}</div><div className="muted small">{audLabel}</div></div>
        <div className="admin-stat"><div className="admin-stat-v">{news}</div><div className="muted small">agreed to studio news</div></div>
        <div className="admin-stat"><div className="admin-stat-v">{recentN}</div><div className="muted small">messaged in the last 14 days</div></div>
        <div className="admin-stat"><div className="admin-stat-v">{targets.length}</div><div className="muted small">will receive this</div></div>
      </div>

      <div className="admin-panel">
        <b>Message to start from</b>
        <div className="chip-row chip-row-sm">
          <button type="button" className="chip chip-type" onClick={() => useTemplate("promo")}>Trial promo</button>
          <button type="button" className="chip chip-type" onClick={() => useTemplate("circle")}>Plot Twist Circle (from Twisty)</button>
        </div>
        <p className="muted small">Picking one fills in the message and the audience below. You can still change both.</p>
      </div>

      <div className="admin-panel">
        <b>Who</b>
        <div className="chip-row chip-row-sm">
          <button type="button" className={`chip chip-type ${audience === "never" ? "is-on" : ""}`} onClick={() => setAudience("never")}>Never bought ({never})</button>
          <button type="button" className={`chip chip-type ${audience === "bought" ? "is-on" : ""}`} onClick={() => setAudience("bought")}>Has bought ({boughtN})</button>
          <button type="button" className={`chip chip-type ${audience === "all" ? "is-on" : ""}`} onClick={() => setAudience("all")}>All members ({people.length})</button>
        </div>
        <div className="chip-row chip-row-sm">
          <button type="button" className={`chip chip-type ${who === "news" ? "is-on" : ""}`} onClick={() => setWho("news")}>Agreed to news ({news})</button>
          <button type="button" className={`chip chip-type ${who === "all" ? "is-on" : ""}`} onClick={() => setWho("all")}>Everyone in this group ({pool.length})</button>
          <button type="button" className={`chip chip-type ${skipRecent ? "is-on" : ""}`} onClick={() => setSkipRecent(!skipRecent)}>Skip messaged in last 14 days</button>
        </div>
        {who === "all" && <p className="muted small">Some of these members did not agree to receive studio news. Sending them promotions can annoy them and may get the WhatsApp number blocked.</p>}
        {audience !== "never" && <p className="muted small">&ldquo;Messaged in the last 14 days&rdquo; only counts messages sent from this list to everyone, not the trial promo.</p>}
      </div>

      <div className="admin-panel">
        <b>Message</b>
        <textarea className="admin-input" style={{ height: 230, padding: 12, resize: "vertical" }} value={message} onChange={(e) => setMessage(e.target.value)} />
        <p className="muted small">{"{first name}"} is replaced with each person&apos;s first name. Keep the sign-off so they know who it is from.</p>
        <label className="muted small" htmlFor="promo-subject">Email subject (only used when someone has no WhatsApp)</label>
        <input id="promo-subject" className="admin-input" style={{ padding: 10 }} value={subject} maxLength={120} onChange={(e) => setSubject(e.target.value)} />
      </div>

      <div className="admin-panel">
        <b>People (untick to skip)</b>
        <div style={{ overflowX: "auto" }}>
          <table className="fin-table">
            <thead><tr><th /><th>Name</th><th>Joined</th><th>Bought</th><th>Contact</th><th>News</th><th>Last sent</th></tr></thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.id}>
                  <td><input type="checkbox" aria-label={`Send to ${p.name}`} disabled={!reachable(p)} checked={reachable(p) && !off.has(p.id)}
                    onChange={() => setOff((s) => { const n = new Set(s); if (n.has(p.id)) n.delete(p.id); else n.add(p.id); return n; })} /></td>
                  <td>{p.name}</td><td>{day(p.joined)}</td><td>{p.bought ? "Yes" : "No"}</td>
                  <td>{p.contact === "whatsapp" ? "WhatsApp" : p.contact === "email" ? "Email only" : "No contact"}</td>
                  <td>{p.optIn ? "Yes" : "No"}</td><td className="muted small">{lastOf(p) ? day(lastOf(p)!) : "–"}</td>
                </tr>
              ))}
              {!shown.length && <tr><td colSpan={7} className="muted">Nobody matches. Try another group, or everyone already got a message recently.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="admin-actions" style={{ marginTop: 14 }}>
          <button className="btn btn-outline" disabled={busy} onClick={test}>Send a test to me</button>
          <button className="btn btn-primary" disabled={busy || !targets.length} onClick={sendAll}>{progress ? `Sending ${progress.done}/${progress.total}…` : `Send to ${targets.length} ${targets.length === 1 ? "person" : "people"}`}</button>
        </div>
        <p className="muted small">Sent slowly, one by one. Keep this page open until it says Done.</p>
      </div>
    </>
  );
}
