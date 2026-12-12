"use client";

import { useCallback, useEffect, useState } from "react";
import { authFetch } from "@/lib/supabase";
import { MONTHS_SHORT } from "@/lib/dates";

type Decision = { key: string; date: string; time: string; name: string; teacher: string; booked: number; deadline: string };
type Off = { id: string; key: string; date: string; time: string; name: string; teacher: string; teacherId: string; suggest?: string };
type Cover = { id: string; key: string; date: string; time: string; name: string; teacher: string; teacherId: string; sub: string };
type Data = { decisions: Decision[]; offs: Off[]; covers: Cover[]; themes: { coach: string; missing: number }[]; teachers: { id: string; name: string }[] };
const day = (iso: string) => `${Number(iso.slice(8))} ${MONTHS_SHORT[Number(iso.slice(5, 7)) - 1]}`;

// Coach to-do for the studio: classes under 3 people to decide, time off to approve, themes missing
type Part = "decisions" | "offs" | "themes";
export default function CoachTodo({ parts = ["decisions", "offs", "themes"], onChange }: { parts?: Part[]; onChange?: () => void } = {}) {
  const [d, setD] = useState<Data | null>(null);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [sub, setSub] = useState<Record<string, string>>({});
  const [again, setAgain] = useState<Record<string, string>>({});
  const load = useCallback(async () => {
    const r = await authFetch("/api/admin/todo");
    if (r.ok) setD(await r.json());
  }, []);
  useEffect(() => { load(); }, [load]);

  async function post(url: string, body: object, id: string) {
    setBusy(id); setMsg("");
    const r = await authFetch(url, { method: "POST", body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    setBusy("");
    if (!r.ok) setMsg(j.message ?? "Something went wrong.");
    await load();
    onChange?.();
  }

  if (!d) return null;
  const show = (p: Part) => parts.includes(p);
  const covers = d.covers ?? [];
  const other = !show("offs") && d.offs.length > 0;
  if (!(show("decisions") && d.decisions.length) && !(show("offs") && (d.offs.length || covers.length)) && !(show("themes") && d.themes.length) && !other) return null;
  return (
    <div className="admin-cols">
      {show("decisions") && d.decisions.length > 0 && (
        <div className="admin-panel grow">
          <h2 className="h3">Needs your decision</h2>
          <p className="muted small">Classes with fewer than 3 people. The coach is told the moment you tap. Cancel also returns credits and messages members.</p>
          {d.decisions.map((c) => (
            <div className="admin-row" key={c.key}>
              <div className="grow"><b>{c.name}</b><div className="muted small">{day(c.date)} {c.time} · {c.teacher} · {c.booked} booked · decide by {c.deadline}</div></div>
              <button className="btn btn-primary btn-sm" disabled={!!busy} onClick={() => post("/api/admin/decide", { key: c.key, action: "run" }, c.key)}>Run</button>
              <button className="btn btn-outline btn-sm" disabled={!!busy} onClick={() => { if (window.confirm(`Cancel ${c.name} on ${day(c.date)} ${c.time}? Booked members get their credit back and a message.`)) post("/api/admin/decide", { key: c.key, action: "cancel" }, c.key); }}>Cancel</button>
            </div>
          ))}
        </div>
      )}
      {show("offs") && d.offs.length > 0 && (
        <div className="admin-panel grow">
          <h2 className="h3">Coach time off</h2>
          <p className="muted small">Pick a sub and approve. The website shows &ldquo;(sub)&rdquo; after the name.</p>
          {d.offs.map((o) => (
            <div className="admin-row" key={o.id}>
              <div className="grow"><b>{o.teacher}</b><div className="muted small">{day(o.date)} {o.time} · {o.name}{o.suggest ? ` · coach suggests ${d.teachers.find((t) => t.id === o.suggest)?.name ?? ""}` : ""}</div></div>
              <select className="admin-input" aria-label="Sub" value={sub[o.id] ?? o.suggest ?? ""} onChange={(e) => setSub({ ...sub, [o.id]: e.target.value })}>
                <option value="">Choose a sub…</option>
                {d.teachers.filter((t) => t.id !== o.teacherId).map((t) => <option key={t.id} value={t.id}>Sub: {t.name}</option>)}
                <option value="none">No sub (cancel the class)</option>
              </select>
              <button className="btn btn-primary btn-sm" disabled={!!busy || !(sub[o.id] ?? o.suggest)} onClick={() => post("/api/admin/offs", { id: o.id, action: "approve", sub: sub[o.id] ?? o.suggest }, o.id)}>Approve</button>
              <button className="btn btn-outline btn-sm" disabled={!!busy} onClick={() => post("/api/admin/offs", { id: o.id, action: "decline" }, o.id)}>Decline</button>
            </div>
          ))}
        </div>
      )}
      {show("offs") && covers.length > 0 && (
        <div className="admin-panel grow">
          <h2 className="h3">Subs arranged</h2>
          <p className="muted small">Need to swap? Pick another coach and tap Change. The new sub, the old sub and the coach are told.</p>
          {covers.map((o) => (
            <div className="admin-row" key={o.id}>
              <div className="grow"><b>{o.teacher}</b><div className="muted small">{day(o.date)} {o.time} · {o.name}</div></div>
              <select className="admin-input" aria-label="Change sub" value={again[o.id] ?? o.sub} onChange={(e) => setAgain({ ...again, [o.id]: e.target.value })}>
                {d.teachers.filter((t) => t.id !== o.teacherId).map((t) => <option key={t.id} value={t.id}>Sub: {t.name}</option>)}
              </select>
              <button className="btn btn-outline btn-sm" disabled={!!busy || (again[o.id] ?? o.sub) === o.sub} onClick={() => post("/api/admin/offs", { id: o.id, action: "resub", sub: again[o.id] }, o.id)}>Change</button>
            </div>
          ))}
        </div>
      )}
      {show("themes") && d.themes.length > 0 && (
        <div className="admin-panel admin-aside">
          <h2 className="h3">Themes missing</h2>
          <p className="muted small">Next 7 days</p>
          {d.themes.map((t) => <div className="admin-row" key={t.coach}><div className="grow">{t.coach}</div><span className="chip chip-pink">{t.missing} {t.missing === 1 ? "class" : "classes"}</span></div>)}
        </div>
      )}
      {other && <div className="admin-panel admin-aside"><h2 className="h3">Coach requests</h2><p className="muted small">{d.offs.length} time-off {d.offs.length === 1 ? "request is" : "requests are"} waiting. <a className="text-link" href="/admin/coaches">Open Coaches</a></p></div>}
      {msg && <p className="flow-error" role="alert">{msg}</p>}
    </div>
  );
}
