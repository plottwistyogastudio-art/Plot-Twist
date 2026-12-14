"use client";

import { useCallback, useEffect, useState } from "react";
import { authFetch, SESSION_EXPIRED } from "@/lib/supabase";
import { MONTHS } from "@/lib/dates";
import type { SiteConfig } from "@/data/schedule";
import type { TeacherRec } from "@/data/teachers";
import CoachTodo from "@/components/admin/CoachTodo";
import CoachFeesView from "@/components/admin/CoachFeesView";
import { TeacherFields } from "@/components/admin/TeacherFields";

type Cls = { key: string; date: string; weekday: string; time: string; name: string; type: string; cover: boolean; theme: string; photo: string };
type Off = { id: string; key: string; status: "pending" | "approved" | "declined"; sub: string };
type Coach = { id: string; name: string; email: string; linked: boolean; userId: string; whatsapp: string; offs: Off[]; classes: Cls[]; photo: string; styles: string; title: string };
type Pending = { userId: string; email: string; teacherId: string; teacher: string; at: string };
const short = (iso: string) => `${Number(iso.slice(8))} ${MONTHS[Number(iso.slice(5, 7)) - 1].slice(0, 3)}`;
// Download a theme photo with a clear file name, e.g. 2026-12-15_1700_power-hour_felix.jpg
async function downloadPhoto(k: { date: string; time: string; name: string; photo: string }, coach: string) {
  const r = await authFetch(`/api/admin/themes/photo?u=${encodeURIComponent(k.photo)}`);
  if (!r.ok) return false;
  const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const url = URL.createObjectURL(await r.blob());
  const a = document.createElement("a");
  a.href = url; a.download = `${k.date}_${k.time.replace(":", "")}_${slug(k.name)}_${slug(coach)}.jpg`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return true;
}
const initial = (n: string) => (n.trim()[0] ?? "?").toUpperCase();

// One page for everything about coaches: the list with profiles, account requests, time off, themes and fees
export default function CoachesAdminView() {
  const [dl, setDl] = useState("");
  const [data, setData] = useState<{ pending: Pending[]; coaches: Coach[] } | null>(null);
  const [cfg, setCfg] = useState<SiteConfig | null>(null);
  const [saved, setSaved] = useState("");
  const [sel, setSel] = useState("");
  const [editing, setEditing] = useState(false);
  const [allFees, setAllFees] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const r = await authFetch("/api/admin/coaches");
    if (r.ok) setData(await r.json()); else setMsg({ ok: false, text: "Could not load." });
  }, []);
  const loadCfg = useCallback(async () => {
    const r = await authFetch("/api/admin/config");
    if (!r.ok) return;
    const c = (await r.json()).config as SiteConfig;
    setCfg(c); setSaved(JSON.stringify(c));
  }, []);
  useEffect(() => { load(); loadCfg(); }, [load, loadCfg]);
  useEffect(() => { if (!sel && data?.coaches.length) setSel(data.coaches[0].id); }, [data, sel]);

  const dirty = !!cfg && JSON.stringify(cfg) !== saved;
  const edit = (fn: (n: SiteConfig) => void) => setCfg((c) => { if (!c) return c; const n = structuredClone(c); fn(n); return n; });

  async function saveProfile() {
    if (!cfg) return;
    setSaving(true); setMsg(null);
    const r = await authFetch("/api/admin/config", { method: "PUT", body: JSON.stringify({ config: cfg }) });
    const j = await r.json().catch(() => ({}));
    setSaving(false);
    if (r.ok) { setCfg(j.config); setSaved(JSON.stringify(j.config)); setMsg({ ok: true, text: "Saved. The website is updated." }); load(); }
    else setMsg({ ok: false, text: r.status === 401 || r.status === 403 ? SESSION_EXPIRED : j.error ?? "Could not save." });
  }

  async function act(body: object, ok: string, confirm?: string) {
    if (confirm && !window.confirm(confirm)) return;
    const r = await authFetch("/api/admin/coaches", { method: "POST", body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    setMsg({ ok: r.ok, text: r.ok ? ok : j.error ?? "Something went wrong." });
    load();
  }
  const link = typeof window !== "undefined" ? `${window.location.origin}/coach` : "/coach";
  const copy = async () => { try { await navigator.clipboard.writeText(link); setMsg({ ok: true, text: "Coach link copied." }); } catch { setMsg({ ok: true, text: link }); } };

  const teachers = cfg?.teachers ?? [];
  const ti = teachers.findIndex((t) => t.id === sel);
  const t = ti >= 0 ? teachers[ti] : null;
  const c = data?.coaches.find((x) => x.id === sel) ?? null;
  const pendingFor = (id: string) => (data?.pending.filter((p) => p.teacherId === id).length ?? 0) + (data?.coaches.find((x) => x.id === id)?.offs.filter((o) => o.status === "pending").length ?? 0);
  const used = t && cfg ? cfg.week.flat().filter((s) => s.teacherId === t.id).length : 0;

  function addCoach() {
    const id = `t${Date.now().toString(36)}`;
    edit((n) => { n.teachers.push({ id, name: "", styles: "", bio: "" } as TeacherRec); });
    setSel(id); setEditing(true); setAllFees(false);
  }
  function removeCoach() {
    if (!t) return;
    const text = used ? `${t.name || "This coach"} teaches ${used} weekly ${used === 1 ? "class" : "classes"}. Those will show "Teacher TBA". Remove anyway?` : `Remove ${t.name || "this coach"}?`;
    if (!window.confirm(text)) return;
    edit((n) => {
      n.teachers = n.teachers.filter((x) => x.id !== t.id);
      n.week.forEach((d) => d.forEach((s) => { if (s.teacherId === t.id) s.teacherId = ""; }));
      Object.values(n.extraClasses).forEach((l) => l.forEach((s) => { if (s.teacherId === t.id) s.teacherId = ""; }));
      n.substitutes = Object.fromEntries(Object.entries(n.substitutes).filter(([, v]) => v !== t.id));
    });
    setSel(teachers.find((x) => x.id !== t.id)?.id ?? "");
  }
  const move = (d: -1 | 1) => edit((n) => { const i = n.teachers.findIndex((x) => x.id === sel); const j = i + d; if (i < 0 || j < 0 || j >= n.teachers.length) return; [n.teachers[i], n.teachers[j]] = [n.teachers[j], n.teachers[i]]; });

  const pendingAll = data?.pending.length ?? 0;
  return (
    <>
      <div className="admin-head">
        <h1 className="admin-title">Coaches</h1>
        <div className="admin-actions">
          <button className={`btn btn-sm ${allFees ? "btn-primary" : "btn-outline"}`} onClick={() => setAllFees(!allFees)}>{allFees ? "Back to coaches" : "Fees · all coaches"}</button>
          <button className="btn btn-outline btn-sm" onClick={copy}>Copy coach link</button>
        </div>
      </div>
      <p className="muted small">Coaches sign up at <b>{link}</b>, pick their name, and you approve them here. Then they see their classes, fee, themes and time off.</p>
      {msg && <p className={msg.ok ? "flow-note" : "flow-error"} role="status">{msg.text}</p>}
      {(!data || !cfg) && <p className="muted">Loading…</p>}

      {data && cfg && allFees && <CoachFeesView />}

      {data && cfg && !allFees && (
        <>
          {(pendingAll > 0) && (
            <section className="admin-panel">
              <h2 className="h3">Account requests · {pendingAll}</h2>
              {data.pending.map((p) => (
                <div className="admin-row" key={p.userId}>
                  <div className="grow"><b>{p.teacher}</b><div className="muted small">{p.email}</div></div>
                  <button className="btn btn-primary btn-sm" onClick={() => act({ action: "approve", userId: p.userId }, `${p.teacher} approved.`)}>Approve</button>
                  <button className="text-link" onClick={() => act({ action: "reject", userId: p.userId }, "Request removed.", `Reject ${p.email} as ${p.teacher}?`)}>Reject</button>
                </div>
              ))}
            </section>
          )}
          <CoachTodo parts={["decisions", "offs"]} onChange={load} />

          <div className="coaches-layout">
            <aside className="coaches-list">
              <div className="admin-between"><h2 className="h3">Coaches</h2><button className="btn btn-primary btn-sm" onClick={addCoach}>+ Add</button></div>
              {teachers.map((x) => {
                const n = pendingFor(x.id);
                return (
                  <button key={x.id} type="button" className={`coaches-item ${x.id === sel ? "is-on" : ""}`} onClick={() => { setSel(x.id); setEditing(false); }}>
                    <span className="coach-av" style={x.photo ? { backgroundImage: `url(${x.photo})` } : undefined}>{x.photo ? "" : initial(x.name)}</span>
                    <span className="grow"><b>{x.name || "New coach"}</b><span className="muted small coaches-sub">{x.styles || "No styles yet"}</span></span>
                    {n > 0 && <span className="coaches-badge">{n}</span>}
                  </button>
                );
              })}
            </aside>

            <div className="coaches-detail">
              {!t && <p className="muted">Pick a coach.</p>}
              {t && (
                <>
                  <div className="coaches-top">
                    <span className="coach-av coach-av-lg" style={t.photo ? { backgroundImage: `url(${t.photo})` } : undefined}>{t.photo ? "" : initial(t.name)}</span>
                    <div className="grow"><div className="coaches-name">{t.name || "New coach"}</div><div className="muted small">{[t.styles, t.title].filter(Boolean).join(" · ") || "Add styles and certification in Edit profile"}</div></div>
                    {c?.linked ? <span className="chip">Account ✓ {c.email}</span>
                      : data.pending.some((p) => p.teacherId === t.id) ? <span className="chip chip-pink">Waiting for approval</span>
                      : <span className="chip chip-pink">No account yet</span>}
                    <button className="btn btn-outline btn-sm" onClick={() => setEditing(!editing)}>{editing ? "Close profile" : "Edit profile"}</button>
                  </div>

                  {editing && (
                    <section className="admin-panel">
                      <TeacherFields t={t} set={(fn) => edit((n) => { fn(n.teachers[ti]); })} onError={(text) => setMsg({ ok: false, text })} />
                      <div className="admin-actions admin-gap">
                        <button className="btn btn-primary btn-sm" disabled={!dirty || saving} onClick={saveProfile}>{saving ? "Saving…" : "Save profile"}</button>
                        <button className="text-link small" disabled={ti === 0} onClick={() => move(-1)}>Move up</button>
                        <button className="text-link small" disabled={ti === teachers.length - 1} onClick={() => move(1)}>Move down</button>
                        <button className="text-link small" onClick={removeCoach}>Remove coach</button>
                      </div>
                      <p className="muted small">{used === 0 ? "Not in the weekly timetable." : `${used} weekly ${used === 1 ? "class" : "classes"}.`} The first four coaches appear on the home page. Renaming updates every class they teach. {dirty && "You have unsaved changes."}</p>
                    </section>
                  )}

                  {c && (
                    <div className="coaches-grid">
                      <section className="admin-panel">
                        <h2 className="h3">Account and contact</h2>
                        <div className="admin-row"><div className="grow muted small">WhatsApp</div><b>{c.whatsapp ? `+${c.whatsapp}` : "Not given yet"}</b></div>
                        <div className="admin-row"><div className="grow muted small">Login</div>
                          {c.linked ? <><span>{c.email}</span><button className="text-link small" onClick={() => act({ action: "unlink", userId: c.userId }, `${c.name} unlinked.`, `Unlink ${c.email} from ${c.name}? They will have to ask again.`)}>Unlink</button></>
                            : <span className="muted small">Send them the coach link above</span>}
                        </div>
                      </section>

                      <section className="admin-panel">
                        <h2 className="h3">Time off</h2>
                        {c.offs.length === 0 && <p className="muted small">No time-off requests.</p>}
                        {c.offs.map((o) => (
                          <div className="admin-row" key={o.id}>
                            <div className="grow"><b>{short(o.key.slice(0, 10))} {o.key.slice(11, 16)}</b></div>
                            <span className={`chip ${o.status === "pending" ? "chip-pink" : ""}`}>{o.status === "pending" ? "Waiting · approve above" : o.status === "approved" ? `Approved${o.sub === "none" ? ", cancelled" : o.sub ? ` · sub: ${teachers.find((x) => x.id === o.sub)?.name ?? ""}` : ""}` : "Declined"}</span>
                          </div>
                        ))}
                      </section>

                      <section className="admin-panel coaches-wide">
                        <div className="admin-between"><h2 className="h3">Themes · next 30 days</h2>
                          <span className={`chip ${c.classes.every((x) => x.theme && x.photo) ? "" : "chip-pink"}`}>{c.classes.filter((x) => x.theme && x.photo).length} of {c.classes.length} done</span></div>
                        {c.classes.length === 0 && <p className="muted small">No classes in the next 30 days.</p>}
                        {c.classes.filter((k) => k.photo).length > 1 && (
                          <button className="btn btn-outline btn-sm" disabled={!!dl} onClick={async () => { setDl("all"); for (const k of c.classes.filter((x) => x.photo)) { await downloadPhoto(k, c.name); await new Promise((r) => setTimeout(r, 400)); } setDl(""); }}>{dl === "all" ? "Downloading…" : `Download all ${c.classes.filter((k) => k.photo).length} photos`}</button>
                        )}
                        {c.classes.map((k) => (
                          <div className="admin-row" key={k.key}>
                            <div className="muted small admin-date">{k.weekday.slice(0, 3)} {short(k.date)} {k.time}</div>
                            <div className="grow">{k.name}{k.cover ? " (sub)" : ""}{k.theme && <div className="muted small">{k.theme}</div>}</div>
                            {k.photo && <span className="photo-thumb photo-thumb-sm" style={{ backgroundImage: `url(${k.photo})` }} />}
                            {k.photo && <button className="btn btn-outline btn-sm" disabled={dl === k.key} onClick={async () => { setDl(k.key); await downloadPhoto(k, c.name); setDl(""); }}>{dl === k.key ? "…" : "Download"}</button>}
                            <span className={`chip ${k.theme && k.photo ? "" : "chip-pink"}`}>{k.theme && k.photo ? "Done" : "Needed"}</span>
                          </div>
                        ))}
                      </section>

                      <div className="coaches-wide"><CoachFeesView only={c.id} compact /></div>
                    </div>
                  )}
                  {!c && <p className="muted small">Save the new coach first (Edit profile → Save profile) to see their themes and fee.</p>}
                </>
              )}
            </div>
          </div>
        </>
      )}
    </>
  );
}
