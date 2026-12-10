"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { authFetch } from "@/lib/supabase";

type P = { id: string; name: string; joined: string; contact: "whatsapp" | "email" | "none"; optIn: boolean; lastSent: string | null };
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Jakarta" });
const DAYS14 = 14 * 86400_000;

export default function PromotionsView() {
  const [people, setPeople] = useState<P[] | null>(null);
  const [message, setMessage] = useState("");
  const [info, setInfo] = useState({ whatsapp: true, email: true });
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
    setPeople(j.people); setMessage((m) => m || j.defaultMessage); setInfo({ whatsapp: j.whatsapp, email: j.email });
  }, []);
  useEffect(() => { load(); }, [load]);

  const recent = (p: P) => !!p.lastSent && Date.now() - Date.parse(p.lastSent) < DAYS14;
  const shown = useMemo(() => (people ?? []).filter((p) => (who === "all" || p.optIn) && !(skipRecent && recent(p))), [people, who, skipRecent]);
  const reachable = (p: P) => p.contact !== "none";
  const targets = shown.filter((p) => reachable(p) && !off.has(p.id));

  async function test() {
    setBusy(true); setMsg("");
    const r = await authFetch("/api/admin/promotions", { method: "POST", body: JSON.stringify({ action: "test", message }) });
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
      const r = await authFetch("/api/admin/promotions", { method: "POST", body: JSON.stringify({ action: "send", message, userIds: batch }) });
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
  const news = people.filter((p) => p.optIn).length;
  const recentN = people.filter(recent).length;

  return (
    <>
      <div className="admin-head"><h1 className="admin-title">Promotions</h1></div>
      <p className="muted small">Send a message to members who signed up but have never bought a package. WhatsApp first, email when there is no WhatsApp number.</p>
      {msg && <p className="flow-note" role="status">{msg}</p>}
      {!info.whatsapp && <p className="flow-error">WhatsApp (Fonnte) is not switched on, so only email can be sent.</p>}

      <div className="admin-stats">
        <div className="admin-stat"><div className="admin-stat-v">{people.length}</div><div className="muted small">signed up, never bought</div></div>
        <div className="admin-stat"><div className="admin-stat-v">{news}</div><div className="muted small">agreed to studio news</div></div>
        <div className="admin-stat"><div className="admin-stat-v">{recentN}</div><div className="muted small">messaged in the last 14 days</div></div>
        <div className="admin-stat"><div className="admin-stat-v">{targets.length}</div><div className="muted small">will receive this</div></div>
      </div>

      <div className="admin-panel">
        <b>Who</b>
        <div className="chip-row chip-row-sm">
          <button type="button" className={`chip chip-type ${who === "news" ? "is-on" : ""}`} onClick={() => setWho("news")}>Agreed to news ({news})</button>
          <button type="button" className={`chip chip-type ${who === "all" ? "is-on" : ""}`} onClick={() => setWho("all")}>Everyone ({people.length})</button>
          <button type="button" className={`chip chip-type ${skipRecent ? "is-on" : ""}`} onClick={() => setSkipRecent(!skipRecent)}>Skip messaged in last 14 days</button>
        </div>
        {who === "all" && <p className="muted small">Some of these members did not agree to receive studio news. Sending them promotions can annoy them and may get the WhatsApp number blocked.</p>}
      </div>

      <div className="admin-panel">
        <b>Message</b>
        <textarea className="admin-input" style={{ height: 190, padding: 12, resize: "vertical" }} value={message} onChange={(e) => setMessage(e.target.value)} />
        <p className="muted small">{"{first name}"} is replaced with each person&apos;s first name. Keep the sign-off so they know who it is from.</p>
      </div>

      <div className="admin-panel">
        <b>People (untick to skip)</b>
        <div style={{ overflowX: "auto" }}>
          <table className="fin-table">
            <thead><tr><th /><th>Name</th><th>Joined</th><th>Contact</th><th>News</th><th>Last sent</th></tr></thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.id}>
                  <td><input type="checkbox" aria-label={`Send to ${p.name}`} disabled={!reachable(p)} checked={reachable(p) && !off.has(p.id)}
                    onChange={() => setOff((s) => { const n = new Set(s); if (n.has(p.id)) n.delete(p.id); else n.add(p.id); return n; })} /></td>
                  <td>{p.name}</td><td>{day(p.joined)}</td>
                  <td>{p.contact === "whatsapp" ? "WhatsApp" : p.contact === "email" ? "Email only" : "No contact"}</td>
                  <td>{p.optIn ? "Yes" : "No"}</td><td className="muted small">{p.lastSent ? day(p.lastSent) : "–"}</td>
                </tr>
              ))}
              {!shown.length && <tr><td colSpan={6} className="muted">Nobody matches. Everyone has bought, or already got a message recently.</td></tr>}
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
