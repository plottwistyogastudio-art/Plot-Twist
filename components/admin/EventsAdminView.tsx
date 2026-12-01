"use client";
import { useCallback, useEffect, useState } from "react";
import { authFetch } from "@/lib/supabase";
import { formatIDR } from "@/data/packages";

type Person = { id: string; name: string; whatsapp: string | null };
type Ev = {
  id: string; title: string; kind: "on" | "off"; event_date: string; event_time: string; place: string | null; description: string | null;
  min_tier: "gold" | "platinum"; spots: number; price: number; active: boolean; people: Person[];
};
type Form = { id?: string; title: string; kind: "on" | "off"; date: string; time: string; place: string; description: string; minTier: "gold" | "platinum"; spots: string; price: string };
const blank = (): Form => ({ title: "", kind: "on", date: "", time: "", place: "Studio", description: "", minTier: "gold", spots: "12", price: "0" });
const fmt = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export default function EventsAdminView() {
  const [events, setEvents] = useState<Ev[] | null>(null);
  const [f, setF] = useState<Form | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const r = await authFetch("/api/admin/events");
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg(j.error ?? "Could not load."); setEvents([]); return; }
    setEvents(j.events);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function post(body: object, ok: string) {
    const r = await authFetch("/api/admin/events", { method: "POST", body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    setMsg(r.ok ? ok : j.error ?? "Something went wrong.");
    if (r.ok) { setF(null); load(); }
  }
  const edit = (e: Ev) => setF({ id: e.id, title: e.title, kind: e.kind, date: e.event_date, time: e.event_time, place: e.place ?? "", description: e.description ?? "", minTier: e.min_tier, spots: String(e.spots), price: String(e.price) });
  const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);

  return (
    <>
      <div className="admin-head">
        <h1 className="admin-title">Events</h1>
        <div className="admin-actions"><button className="btn btn-primary btn-sm" onClick={() => setF(blank())}>New event</button></div>
      </div>
      {msg && <p className="flow-note" role="status">{msg}</p>}
      <p className="muted small">Events for Goddess and Lotus members. <b>On the mat</b> happens in the studio (workshops, special classes). <b>Off the mat</b> is everything around it (brunch, talks, walks). Members register in their account. If an event has a price, it is shown to members and paid at the studio.</p>

      {f && (
        <div className="admin-panel promo-form">
          <b>{f.id ? "Edit event" : "New event"}</b>
          <div className="promo-grid">
            <label>Name<input className="admin-input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Sunset Restorative" /></label>
            <label>Type
              <select className="admin-input" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as Form["kind"] })}>
                <option value="on">On the mat</option><option value="off">Off the mat</option>
              </select>
            </label>
            <label>Date<input className="admin-input" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></label>
            <label>Start time<input className="admin-input" value={f.time} placeholder="17.00" onChange={(e) => setF({ ...f, time: e.target.value })} /></label>
            <label>Place<input className="admin-input" value={f.place} onChange={(e) => setF({ ...f, place: e.target.value })} /></label>
            <label>Open to
              <select className="admin-input" value={f.minTier} onChange={(e) => setF({ ...f, minTier: e.target.value as Form["minTier"] })}>
                <option value="gold">Goddess and Lotus</option><option value="platinum">Lotus only</option>
              </select>
            </label>
            <label>Spots<input className="admin-input" inputMode="numeric" value={f.spots} onChange={(e) => setF({ ...f, spots: e.target.value.replace(/\D/g, "") })} /></label>
            <label>Price (IDR, 0 = free)<input className="admin-input" inputMode="numeric" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value.replace(/\D/g, "") })} /></label>
          </div>
          <label className="small">Description<input className="admin-input" style={{ width: "100%" }} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="A slow evening practice, tea after." /></label>
          <div className="admin-actions">
            <button className="btn btn-primary btn-sm" onClick={() => post({ action: "save", ...f }, f.id ? "Event saved." : "Event created.")}>{f.id ? "Save changes" : "Create event"}</button>
            <button className="btn btn-outline btn-sm" onClick={() => setF(null)}>Cancel</button>
          </div>
        </div>
      )}

      {events === null && <p className="muted">Loading…</p>}
      {events?.length === 0 && !f && <p className="muted">No events yet. Press “New event”.</p>}
      {events?.map((e) => (
        <div key={e.id} className="admin-panel promo-card">
          <div className="admin-between">
            <span><b>{e.title}</b> <span className="chip">{e.kind === "on" ? "On the mat" : "Off the mat"}</span>{" "}
              <span className="chip">{e.min_tier === "platinum" ? "Lotus only" : "Goddess + Lotus"}</span>{" "}
              {!e.active ? <span className="chip">Hidden</span> : e.event_date < today ? <span className="chip">Past</span> : <span className="chip chip-dark">Open</span>}</span>
            <span className="muted small">{e.people.length} / {e.spots} registered</span>
          </div>
          <div className="muted small">{fmt(e.event_date)} · {e.event_time}{e.place ? ` · ${e.place}` : ""} · {e.price > 0 ? formatIDR(e.price) : "Free"}{e.description ? ` · ${e.description}` : ""}</div>
          <div className="admin-actions">
            <button className="btn btn-outline btn-sm" onClick={() => setOpen(open === e.id ? null : e.id)}>{open === e.id ? "Hide list" : `Who is coming (${e.people.length})`}</button>
            <button className="btn btn-outline btn-sm" onClick={() => edit(e)}>Edit</button>
            <button className="btn btn-outline btn-sm" onClick={() => post({ action: "active", id: e.id, active: !e.active }, e.active ? "Event hidden." : "Event shown.")}>{e.active ? "Hide" : "Show"}</button>
            <button className="btn btn-outline btn-sm" onClick={() => { if (window.confirm(`Delete "${e.title}" and its sign-ups?`)) post({ action: "delete", id: e.id }, "Event deleted."); }}>Delete</button>
          </div>
          {open === e.id && (
            <div className="flow-sep">
              {e.people.length === 0 && <p className="muted small">Nobody yet.</p>}
              {e.people.map((p) => (
                <div key={p.id} className="admin-between small">
                  <span><b>{p.name}</b>{p.whatsapp ? ` · ${p.whatsapp}` : ""}</span>
                  <button className="text-link forgot" onClick={() => { if (window.confirm(`Remove ${p.name} from this event?`)) post({ action: "remove", regId: p.id }, "Removed."); }}>Remove</button>
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </>
  );
}
