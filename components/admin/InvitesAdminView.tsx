"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { authFetch } from "@/lib/supabase";
import { saveXlsx } from "@/lib/xlsx";

type G = { userId: string; name: string; letter: string; whatsapp: string; email: string; status: "invited" | "going" | "declined"; bring: string; sentVia?: string; sentAt?: string };
type Ev = { onSchedule?: boolean; id: string; title: string; date: string; time: string; rsvpBy: string; maxGuests: number; guests: G[] };
type M = { id: string; name: string; whatsapp: string; email: string };
type Pending = { m: M; left: number };

const label = { invited: "Waiting", going: "Going", declined: "Can't" } as const;
const via = (v?: string) => (v === "whatsapp" ? "WhatsApp sent" : v === "email" ? "Email sent" : v === "none" ? "Not sent: no number or email" : "");

export default function InvitesAdminView() {
  const [events, setEvents] = useState<Ev[] | null>(null);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<M[]>([]);
  const [pending, setPending] = useState<Pending[]>([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [max, setMax] = useState("");
  const timers = useRef<Record<string, ReturnType<typeof setInterval>>>({});

  const load = useCallback(async () => {
    const r = await authFetch("/api/admin/invites");
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg(j.error ?? "Could not load."); setEvents([]); return; }
    setEvents(j.events);
    setMax((m) => m || String(j.events[0]?.maxGuests ?? ""));
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => () => { Object.values(timers.current).forEach((t) => clearInterval(t as ReturnType<typeof setInterval>)); }, []);

  useEffect(() => {
    if (q.trim().length < 2) { setFound([]); return; }
    const t = setTimeout(async () => {
      const r = await authFetch(`/api/admin/invites?q=${encodeURIComponent(q.trim())}`);
      if (r.ok) setFound((await r.json()).members ?? []);
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  const ev = events?.[0];
  async function act(body: object) {
    setBusy(true);
    const r = await authFetch("/api/admin/invites", { method: "POST", body: JSON.stringify({ eventId: ev!.id, ...body }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setMsg(j.error ?? "Something went wrong."); return null; }
    await load();
    return j;
  }

  // 10 seconds to undo before the WhatsApp really goes out
  function queue(m: M) {
    if (!ev || ev.guests.some((g) => g.userId === m.id) || pending.some((p) => p.m.id === m.id)) return;
    setPending((p) => [...p, { m, left: 10 }]);
    setQ(""); setFound([]);
    timers.current[m.id] = setInterval(() => {
      setPending((list) => {
        const cur = list.find((p) => p.m.id === m.id);
        if (!cur) return list;
        if (cur.left <= 1) { clearInterval(timers.current[m.id]); void send(m); return list.filter((p) => p.m.id !== m.id); }
        return list.map((p) => (p.m.id === m.id ? { ...p, left: p.left - 1 } : p));
      });
    }, 1000);
  }
  function undo(id: string) { clearInterval(timers.current[id]); setPending((l) => l.filter((p) => p.m.id !== id)); }
  async function send(m: M) {
    const j = await act({ action: "invite", userIds: [m.id] });
    if (!j) return;
    const r = j.results?.[0];
    setMsg(r?.via === "none" ? `${m.name} has no WhatsApp number or email, so nothing was sent. Add one in Members, then remove and invite again.` : `Invitation sent to ${m.name} (${r?.via === "whatsapp" ? "WhatsApp" : "email"}).`);
  }
  async function remind() {
    const n = ev!.guests.filter((g) => g.status === "invited").length;
    if (!n || !confirm(`Send a reminder to the ${n} who haven't replied?`)) return;
    const j = await act({ action: "remind" });
    if (j) { const bad = j.results.filter((r: { via: string }) => r.via === "none").length; setMsg(`Reminder sent to ${j.results.length - bad}.${bad ? ` ${bad} could not be reached.` : ""}`); }
  }
  async function remove(g: G) {
    if (!confirm(`Remove ${g.name} from the guest list?`)) return;
    if (await act({ action: "remove", userId: g.userId })) setMsg(`${g.name} removed.`);
  }
  async function putOnSchedule() {
    const j = await act({ action: "schedule" });
    if (j) setMsg(`Added to the schedule on ${ev!.date} at ${ev!.time}, invitation only.${j.betty ? "" : " I could not find a coach called Betty, so the teacher is still empty. Pick her in Schedule → Dates."} Guests who said yes are booked.`);
  }
  function download() {
    const rows = [["Name", "Letter", "RSVP", "Bringing", "WhatsApp", "Email", "Invitation"], ...ev!.guests.map((g) => [g.name, g.letter, label[g.status], g.bring, g.whatsapp, g.email, via(g.sentVia)])];
    saveXlsx(rows, `guest-list-${ev!.id}.xlsx`, { name: "Guests", widths: [24, 8, 10, 28, 18, 28, 26], head: [0] });
  }

  if (!events) return <p className="muted">Loading…</p>;
  if (!ev) return <p className="muted">{msg || "No invitation event yet."}</p>;
  const going = ev.guests.filter((g) => g.status === "going").length;
  const wait = ev.guests.filter((g) => g.status === "invited").length;
  const total = ev.guests.length + pending.length;

  return (
    <>
      <div className="admin-head">
        <h1 className="admin-title">{ev.title}</h1>
        <div className="admin-actions">
          <button className="btn btn-secondary btn-sm" onClick={download}>Download guest list</button>
          <button className="btn btn-primary btn-sm" disabled={busy || !wait} onClick={remind}>Remind the {wait} who haven&apos;t replied</button>
        </div>
      </div>
      {msg && <p className="flow-note" role="status">{msg}</p>}
      {!ev.onSchedule && (
        <div className="admin-panel">
          <b>Not on the schedule yet</b>
          <p className="muted small">Add it to the website schedule as an invitation-only class. Only guests who reply &quot;I&apos;ll be there&quot; are booked into it, automatically.</p>
          <div><button className="btn btn-primary btn-sm" disabled={busy} onClick={putOnSchedule}>Add to schedule</button></div>
        </div>
      )}
      <p className="muted small">Invitation only. Sat 19 Dec, 3 PM. Replies due {ev.rsvpBy}. Ticking someone sends the WhatsApp invitation (with the poster) after 10 seconds, so you can still undo. If there is no WhatsApp number it goes by email.</p>

      <div className="admin-stats">
        <div className="admin-stat"><div className="admin-stat-v">{total}</div><div className="muted small">Invited</div></div>
        <div className="admin-stat"><div className="admin-stat-v">{going}</div><div className="muted small">Going</div></div>
        <div className="admin-stat"><div className="admin-stat-v">{wait}</div><div className="muted small">Waiting</div></div>
        <div className="admin-stat">
          <div className="admin-stat-v">{Math.max(0, ev.maxGuests - total)}</div>
          <div className="muted small">Spots left of
            <input className="admin-input" style={{ width: 64, height: 30, marginLeft: 6 }} value={max} inputMode="numeric" onChange={(e) => setMax(e.target.value)}
              onBlur={() => { if (max && Number(max) !== ev.maxGuests) void act({ action: "max", value: max }); }} aria-label="Max guests" />
          </div>
        </div>
      </div>

      <div className="admin-panel">
        <b>Invite a member</b>
        <input className="admin-input" placeholder="Search name or email…" value={q} onChange={(e) => setQ(e.target.value)} />
        {found.map((m) => {
          const already = ev.guests.some((g) => g.userId === m.id) || pending.some((p) => p.m.id === m.id);
          return (
            <label key={m.id} className="admin-between" style={{ padding: "6px 0" }}>
              <span><input type="checkbox" checked={already} disabled={already || busy} onChange={() => queue(m)} /> {m.name} <span className="muted small">{m.whatsapp ? "WhatsApp" : m.email ? "email only" : "no contact"}</span></span>
              <button className="btn btn-secondary btn-sm" disabled={already || busy} onClick={() => queue(m)}>+ Invite</button>
            </label>
          );
        })}
        {pending.map((p) => (
          <div key={p.m.id} className="admin-between" style={{ padding: "6px 0" }}>
            <span>{p.m.name} <span className="muted small">sending in {p.left}s</span></span>
            <button className="btn btn-secondary btn-sm" onClick={() => undo(p.m.id)}>Undo</button>
          </div>
        ))}
      </div>

      <div className="admin-panel">
        <div style={{ overflowX: "auto" }}>
          <table className="fin-table">
            <thead><tr><th>Name</th><th>Letter</th><th>RSVP</th><th>Bringing</th><th>Invitation</th><th /></tr></thead>
            <tbody>
              {ev.guests.map((g) => (
                <tr key={g.userId}>
                  <td>{g.name}</td><td>{g.letter}</td>
                  <td><span className={`chip ${g.status === "going" ? "chip-pink" : ""}`}>{label[g.status]}</span></td>
                  <td>{g.bring || "–"}</td>
                  <td className="muted small">{via(g.sentVia) || "–"}</td>
                  <td><button className="btn btn-secondary btn-sm" onClick={() => remove(g)}>Remove</button></td>
                </tr>
              ))}
              {!ev.guests.length && <tr><td colSpan={6} className="muted">Nobody invited yet. Search above to add guests.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
