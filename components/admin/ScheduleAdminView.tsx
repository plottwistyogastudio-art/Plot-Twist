"use client";

import { useEffect, useState } from "react";
import { authFetch, SESSION_EXPIRED } from "@/lib/supabase";
import { applyLaunchTimetable } from "@/data/timetable";
import { CLASS_TYPES, type SiteConfig, type SlotRec } from "@/data/schedule";
import type { TeacherRec } from "@/data/teachers";
import { WEEKDAYS, WEEKDAYS_SHORT, formatFullDay, parseISO } from "@/lib/dates";

const LEVELS = ["Beginner", "All levels", "Intermediate"];
const ORDER = [1, 2, 3, 4, 5, 6, 0]; // Monday first
const blankSlot = (): SlotRec => ({ time: "09:00", name: "New class", type: "Vinyasa", duration: "60 min", level: "All levels", teacherId: "" });
type Conflict = { key: string; label: string; count: number };

export default function ScheduleAdminView() {
  const [cfg, setCfg] = useState<SiteConfig | null>(null);
  const [saved, setSaved] = useState("");
  const [tab, setTab] = useState<"week" | "descriptions" | "dates">("week");
  const [day, setDay] = useState(1);
  const [date, setDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [conflicts, setConflicts] = useState<Conflict[]>([]);

  useEffect(() => {
    (async () => {
      const r = await authFetch("/api/admin/config");
      if (!r.ok) return setMsg({ ok: false, text: "Could not load the schedule." });
      const c = (await r.json()).config as SiteConfig;
      setCfg(c);
      setSaved(JSON.stringify(c));
    })();
  }, []);

  const dirty = !!cfg && JSON.stringify(cfg) !== saved;
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const edit = (fn: (n: SiteConfig) => void) =>
    setCfg((c) => {
      if (!c) return c;
      const n = structuredClone(c);
      fn(n);
      return n;
    });

  async function save() {
    if (!cfg) return;
    setSaving(true);
    setMsg(null);
    setConflicts([]);
    const r = await authFetch("/api/admin/config", { method: "PUT", body: JSON.stringify({ config: cfg }) });
    const j = await r.json().catch(() => ({}));
    setSaving(false);
    if (r.ok) {
      setCfg(j.config);
      setSaved(JSON.stringify(j.config));
      setMsg({ ok: true, text: "Saved. The website is updated." });
    } else {
      setMsg({ ok: false, text: r.status === 401 || r.status === 403 ? SESSION_EXPIRED : j.error ?? "Could not save." });
      setConflicts(j.conflicts ?? []);
    }
  }

  // Cancelling a class happens right away on the server (bookings cancelled, credits returned), so mirror it here without marking the page as unsaved
  function setCancelled(key: string, on: boolean) {
    const fix = (c: SiteConfig): SiteConfig => ({ ...c, cancelledClasses: on ? [...new Set([...(c.cancelledClasses ?? []), key])].sort() : (c.cancelledClasses ?? []).filter((k) => k !== key) });
    setCfg((c) => (c ? fix(c) : c));
    setSaved((j) => { try { return JSON.stringify(fix(JSON.parse(j))); } catch { return j; } });
  }

  if (!cfg) return <p className="muted">{msg ? msg.text : "Loading…"}</p>;

  const teacherName = (id: string) => cfg.teachers.find((t) => t.id === id)?.name ?? "Teacher TBA";

  return (
    <>
      <div className="admin-head">
        <div>
          <h1 className="admin-title">Schedule</h1>
          <p className="muted">Weekly classes and special dates. Coach profiles are on the Coaches page. Changes appear on the website as soon as you save.</p>
        </div>
      </div>

      <div className="save-bar">
        <div className="seg seg-3" role="tablist">
          {([["week", "Weekly classes"], ["descriptions", "Descriptions"], ["dates", "Special dates"]] as const).map(([k, label]) => (
            <button key={k} className={tab === k ? "is-on" : ""} onClick={() => setTab(k)}>{label}</button>
          ))}
        </div>
        <div className="admin-actions">
          {dirty && <button className="btn btn-outline btn-sm" onClick={() => { setCfg(JSON.parse(saved)); setMsg(null); setConflicts([]); }}>Discard</button>}
          <button className="btn btn-primary btn-sm" disabled={!dirty || saving} onClick={save}>{saving ? "Saving…" : dirty ? "Save changes" : "Saved"}</button>
        </div>
      </div>

      {msg && (
        <div className={`admin-note ${msg.ok ? "" : "is-warn"}`}>
          <b>{msg.text}</b>
          {conflicts.map((c) => (
            <span key={c.key} className="small">{c.label}: {c.count} {c.count === 1 ? "member" : "members"} booked</span>
          ))}
        </div>
      )}

      {tab === "week" && (
        <div className="admin-panel">
          <div className="admin-between admin-gap">
            <p className="small muted">First time? Load the full launch timetable in one click, then adjust anything below.</p>
            <button
              className="btn btn-outline btn-sm"
              onClick={() => {
                if (!window.confirm("This replaces the whole weekly timetable with the launch timetable (teachers, special dates and covers are kept). Continue?")) return;
                setCfg((c) => (c ? applyLaunchTimetable(c) : c));
                setMsg({ ok: true, text: "Launch timetable loaded. Check it, then press Save changes." });
              }}
            >Load launch timetable</button>
          </div>
          <div className="sched-days">
            {ORDER.map((d) => (
              <button key={d} className={d === day ? "is-on" : ""} onClick={() => setDay(d)}>
                {WEEKDAYS_SHORT[d]} <span>{cfg.week[d].length}</span>
              </button>
            ))}
          </div>
          <div className="admin-between admin-gap">
            <h2 className="card-title">{WEEKDAYS[day]}</h2>
            <label className="small muted">
              Copy this day to{" "}
              <select
                className="admin-input"
                value=""
                onChange={(e) => {
                  const v = e.target.value;
                  const targets = v === "weekdays" ? [1, 2, 3, 4, 5] : v === "weekend" ? [0, 6] : v === "all" ? [0, 1, 2, 3, 4, 5, 6] : [];
                  const others = targets.filter((t) => t !== day);
                  if (!others.length) return;
                  if (!window.confirm(`This replaces all classes on: ${others.map((t) => WEEKDAYS_SHORT[t]).join(", ")}. Continue?`)) return;
                  edit((n) => { others.forEach((t) => { n.week[t] = structuredClone(n.week[day]); }); });
                }}
              >
                <option value="">Choose…</option>
                <option value="weekdays">Monday – Friday</option>
                <option value="weekend">Saturday + Sunday</option>
                <option value="all">All days</option>
              </select>
            </label>
          </div>
          {cfg.week[day].map((s, i) => (
            <SlotRow
              key={i}
              slot={s}
              teachers={cfg.teachers}
              onChange={(p) => edit((n) => { Object.assign(n.week[day][i], p); })}
              onRemove={() => edit((n) => { n.week[day].splice(i, 1); })}
            />
          ))}
          {cfg.week[day].length === 0 && <p className="muted">No classes on {WEEKDAYS[day]}.</p>}
          <div className="admin-gap">
            <button className="btn btn-outline btn-sm" onClick={() => edit((n) => { n.week[day].push(blankSlot()); })}>+ Add class</button>
          </div>
        </div>
      )}

      {tab === "descriptions" && <DescriptionsTab cfg={cfg} edit={edit} />}
      {tab === "dates" && <DatesTab cfg={cfg} edit={edit} date={date} setDate={setDate} teacherName={teacherName} onCancelState={setCancelled} />}
    </>
  );
}

function SlotRow({ slot, teachers, onChange, onRemove }: {
  slot: SlotRec; teachers: TeacherRec[]; onChange: (p: Partial<SlotRec>) => void; onRemove: () => void;
}) {
  return (
    <div className="slot-row">
      <input type="time" className="admin-input" value={slot.time} aria-label="Start time" onChange={(e) => onChange({ time: e.target.value })} />
      <input className="admin-input slot-name" value={slot.name} placeholder="Class name" aria-label="Class name" onChange={(e) => onChange({ name: e.target.value })} />
      <select className="admin-input" value={slot.type} aria-label="Class type" onChange={(e) => onChange({ type: e.target.value as SlotRec["type"] })}>
        {CLASS_TYPES.map((t) => <option key={t}>{t}</option>)}
      </select>
      <label className="slot-dur">
        <input type="number" min={15} max={240} step={5} className="admin-input" value={parseInt(slot.duration, 10) || ""} aria-label="Minutes" onChange={(e) => onChange({ duration: `${e.target.value} min` })} />
        <span className="muted small">min</span>
      </label>
      <select className="admin-input" value={slot.level} aria-label="Level" onChange={(e) => onChange({ level: e.target.value })}>
        {!LEVELS.includes(slot.level) && <option value={slot.level}>{slot.level || "Level"}</option>}
        {LEVELS.map((l) => <option key={l}>{l}</option>)}
      </select>
      <select className="admin-input" value={slot.teacherId} aria-label="Teacher" onChange={(e) => onChange({ teacherId: e.target.value })}>
        <option value="">Teacher TBA</option>
        {teachers.map((t) => <option key={t.id} value={t.id}>{t.name || "(no name)"}</option>)}
      </select>
      <label className="slot-dur" title="Free class: any signed-in member can book without a credit">
        <input type="checkbox" checked={!!slot.free} aria-label="Free (0 credit)" onChange={(e) => onChange({ free: e.target.checked || undefined })} />
        <span className="muted small">Free</span>
      </label>
      <button className="text-link small" onClick={onRemove}>Remove</button>
    </div>
  );
}

// One short description per class name. It shows when a visitor taps the class title on the schedule.
function DescriptionsTab({ cfg, edit }: { cfg: SiteConfig; edit: (fn: (n: SiteConfig) => void) => void }) {
  const todayISO = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
  const names = new Map<string, { name: string; special: boolean }>();
  for (const day of cfg.week) for (const s of day) names.set(s.name.trim().toLowerCase(), { name: s.name.trim(), special: false });
  for (const [d, list] of Object.entries(cfg.extraClasses)) {
    if (d < todayISO) continue;
    for (const s of list) { const k = s.name.trim().toLowerCase(); if (!names.has(k)) names.set(k, { name: s.name.trim(), special: true }); }
  }
  const list = [...names.entries()].sort((a, b) => a[1].name.localeCompare(b[1].name));
  return (
    <div className="admin-panel">
      <p className="muted small">Shown when someone taps the class title on the schedule. One text per class name, used on every day that class appears. Leave it empty to show nothing. Keep it to one or two sentences.</p>
      {list.map(([k, v]) => (
        <div className="desc-row" key={k}>
          <div><b>{v.name}</b>{v.special && <span className="chip chip-pink"> Special</span>}</div>
          <textarea
            className="admin-input"
            rows={2}
            maxLength={400}
            aria-label={`Description of ${v.name}`}
            value={cfg.descriptions?.[k] ?? ""}
            placeholder="Short description"
            onChange={(e) => edit((n) => { n.descriptions = { ...(n.descriptions ?? {}), [k]: e.target.value }; })}
          />
        </div>
      ))}
      {list.length === 0 && <p className="muted">No classes yet.</p>}
    </div>
  );
}

function DatesTab({ cfg, edit, date, setDate, teacherName, onCancelState }: {
  cfg: SiteConfig; edit: (fn: (n: SiteConfig) => void) => void; date: string; setDate: (d: string) => void; teacherName: (id: string) => string; onCancelState: (key: string, on: boolean) => void;
}) {
  const [note, setNote] = useState("");
  const [busyKey, setBusyKey] = useState("");
  async function cancelToggle(key: string, name: string, cancelled: boolean) {
    const ask = cancelled ? `Put "${name}" back on sale?` : `Cancel "${name}" on this date? Everyone booked is cancelled, credits go back in full, and they get a message.`;
    if (!confirm(ask)) return;
    setBusyKey(key); setNote("");
    const r = await authFetch(`/api/admin/classes/${encodeURIComponent(key)}`, { method: "POST", body: JSON.stringify({ action: cancelled ? "reopen" : "cancel" }) });
    const j = await r.json().catch(() => ({}));
    setBusyKey("");
    if (!r.ok) { setNote(j.message ?? "Could not do that. Try again."); return; }
    onCancelState(key, !cancelled);
    setNote(cancelled ? "Class is back on sale." : `Class cancelled. ${j.booked ?? 0} booking(s) cancelled and refunded, ${j.waitlist ?? 0} on the waitlist cleared.`);
  }
  // the next 31 days, so any class in the coming month can be cancelled or covered
  const strip = Array.from({ length: 31 }, (_, i) => new Date(Date.now() + 7 * 3600_000 + i * 86400_000).toISOString().slice(0, 10));
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(date);
  const dow = valid ? parseISO(date).getUTCDay() : 0;
  const closed = valid && cfg.closedDates.includes(date);
  const regular = valid ? cfg.week[dow] : [];
  const extras = (valid && cfg.extraClasses[date]) || [];

  const exceptionDates = [...new Set([
    ...cfg.closedDates,
    ...Object.keys(cfg.extraClasses).filter((d) => cfg.extraClasses[d].length),
    ...Object.keys(cfg.substitutes).map((k) => k.slice(0, 10)),
  ])].sort();
  const todayISO = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
  const upcoming = exceptionDates.filter((d) => d >= todayISO);

  return (
    <div className="admin-panel">
        {upcoming.length > 0 && (
          <div className="dates-upcoming">
            <h3 className="card-title">Coming up (closed days, one-offs, subs)</h3>
            <div className="chip-row chip-row-sm">
              {upcoming.map((d) => {
                const cover = Object.keys(cfg.substitutes).filter((k) => k.startsWith(d)).length;
                const extra = cfg.extraClasses[d]?.length ?? 0;
                const what = [cfg.closedDates.includes(d) && "Closed", extra > 0 && `${extra} one-off`, cover > 0 && `${cover} sub`].filter(Boolean).join(" · ");
                return (
                  <button key={d} type="button" className={`chip chip-type ${d === date ? "is-on" : ""}`} onClick={() => setDate(d)}>
                    {formatFullDay(parseISO(d))} · {what}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <div className="date-strip" role="group" aria-label="Next 30 days">
          {strip.map((d) => {
            const dt = parseISO(d);
            const closedD = cfg.closedDates.includes(d);
            const flags = [...(cfg.week[dt.getUTCDay()] ?? []), ...(cfg.extraClasses[d] ?? [])].some((s) => (cfg.cancelledClasses ?? []).includes(`${d}_${s.time}`) || !!cfg.substitutes[`${d}_${s.time}`]);
            return (
              <button key={d} type="button" className={`date-chip ${d === date ? "is-on" : ""} ${closedD ? "is-closed" : ""}`} onClick={() => setDate(d)}>
                <span className="small">{WEEKDAYS_SHORT[dt.getUTCDay()]}</span>
                <b>{dt.getUTCDate()}</b>
                <span className="small">{["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][dt.getUTCMonth()]}</span>
                {(flags || closedD) && <i className="date-dot" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
        {note && <p className="flow-note" role="status">{note}</p>}
        <label className="field">
          <span>Or pick any other date</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        {!valid && <p className="muted admin-gap">Pick a date to close the studio, swap a teacher for one class, or add a one-off class such as a workshop.</p>}

        {valid && (
          <>
            <div className="admin-between admin-gap">
              <h2 className="card-title">{formatFullDay(parseISO(date))}</h2>
              {closed ? (
                <button className="btn btn-outline btn-sm" onClick={() => edit((n) => { n.closedDates = n.closedDates.filter((d) => d !== date); })}>Reopen this day</button>
              ) : (
                <button className="btn btn-outline btn-sm" onClick={() => edit((n) => { n.closedDates.push(date); })}>Close this day</button>
              )}
            </div>

            {closed ? (
              <p className="muted">The studio is closed on this date. No classes are shown or bookable.</p>
            ) : (
              <>
                {regular.map((s) => {
                  const key = `${date}_${s.time}`;
                  const isCancelled = (cfg.cancelledClasses ?? []).includes(key);
                  return (
                    <div key={key} className={`admin-row ${isCancelled ? "is-cancelled" : ""}`}>
                      <div className="admin-time">{s.time}</div>
                      <div className="grow">
                        <b>{s.name}</b>
                        <div className="muted small">Usually {teacherName(s.teacherId)}</div>
                      </div>
                      <select
                        className="admin-input"
                        aria-label={`Teacher for ${s.name}`}
                        value={cfg.substitutes[key] ?? ""}
                        onChange={(e) => edit((n) => { if (e.target.value) n.substitutes[key] = e.target.value; else delete n.substitutes[key]; })}
                      >
                        <option value="">Regular teacher</option>
                        {cfg.teachers.map((t) => <option key={t.id} value={t.id}>Sub: {t.name || "(no name)"}</option>)}
                      </select>
                      <button className="btn btn-outline btn-sm" disabled={busyKey === key} onClick={() => cancelToggle(key, s.name, isCancelled)}>{isCancelled ? "Reopen" : "Cancel class"}</button>
                    </div>
                  );
                })}
                {regular.length === 0 && extras.length === 0 && <p className="muted">No regular classes on this day.</p>}

                {extras.length > 0 && <h3 className="card-title admin-gap">One-off classes</h3>}
                {extras.map((s, i) => {
                  const k = `${date}_${s.time}`;
                  const isC = (cfg.cancelledClasses ?? []).includes(k);
                  return (
                  <div key={i}>
                  <SlotRow
                    key={i}
                    slot={s}
                    teachers={cfg.teachers}
                    onChange={(p) => edit((n) => { Object.assign(n.extraClasses[date][i], p); })}
                    onRemove={() => edit((n) => { n.extraClasses[date].splice(i, 1); if (!n.extraClasses[date].length) delete n.extraClasses[date]; })}
                  />
                  {s.invite && <p className="muted small">Invitation-only: guests who reply yes are booked automatically (Admin → Invitations).</p>}
                  <button className="btn btn-outline btn-sm" disabled={busyKey === k} onClick={() => cancelToggle(k, s.name, isC)}>{isC ? "Reopen this class" : "Cancel this class"}</button>
                  </div>
                  );
                })}
                <div className="admin-gap">
                  <button className="btn btn-outline btn-sm" onClick={() => edit((n) => { (n.extraClasses[date] ??= []).push({ ...blankSlot(), time: "14:00", name: "Special class" }); })}>+ Add one-off class</button>
                </div>
              </>
            )}
          </>
        )}
    </div>
  );
}
