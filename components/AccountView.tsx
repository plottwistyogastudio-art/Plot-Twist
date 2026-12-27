"use client";

import Link from "next/link";
import { CIRCLE_URL, CIRCLE_CLOSED_KEY } from "@/data/circle";
import { HOLIDAY_BONUS } from "@/data/points";
import { useCallback, useEffect, useState } from "react";
import { authFetch, supabaseBrowser } from "@/lib/supabase";
import { packLabel, findClass, classStart } from "@/lib/booking-shared";
import { buildIcs, downloadFile } from "@/lib/ics";
import { formatFullDay, parseISO } from "@/lib/dates";
import { formatIDR } from "@/data/packages";
import { REFERRAL_DISCOUNT_PCT, REFERRAL_REWARD_POINTS } from "@/data/referral";
import { defaultConfig, type SiteConfig } from "@/data/schedule";
import { GIFT_STORAGE_KEY } from "@/data/giftcards";

type Booking = { id: string; class_key: string; status: "booked" | "waitlist"; mat: "studio" | "own" | null };
type Pack = { id: string; package_id: string; remaining: number; total: number; expires_at: string | null };
type Referral = { hasPaid?: boolean; code: string | null; qualified: number; points?: number; referredBy: boolean };
type Profile = { full_name?: string | null; whatsapp?: string | null; birthdate?: string | null; marketing_opt_in?: boolean | null };
type Me = { email: string; credits: number; points?: number; pointsPerCredit?: number; tier?: { id: string; name: string; multiplier: number }; packs: Pack[]; bookings: Booking[]; profile: Profile | null; referral?: Referral | null };
type History = {
  packs: (Pack & { created_at: string })[];
  bookings: { id: string; class_key: string; status: string; checked_in_at: string | null; created_at: string }[];
  orders: { id: string; package_id: string; amount: number; status: string; created_at: string; gift_card_id?: string | null }[];
  points?: {
    balance: number; earned: number; expiresAt: string | null; expired: { date: string; points: number }[]; yearPoints: number; year: number; perCredit: number;
    tier: { id: string; name: string; multiplier: number; blurb: string; validUntil: string | null };
    next: { name: string; multiplier: number; toGo: number; min: number } | null;
    items: { order_id: string; package_id: string; credits: number; points: number; multiplier: number; tier: string; date: string }[];
    ledger: { id: string; delta: number; kind: string; reward_title: string | null; status: string; note: string | null; created_at: string }[];
  };
};
type Tab = "bookings" | "packages" | "points" | "events" | "history" | "profile";
const TABS: { id: Tab; label: string }[] = [
  { id: "bookings", label: "Bookings" }, { id: "packages", label: "Packages" }, { id: "points", label: "Points" }, { id: "events", label: "Events" },
  { id: "history", label: "History" }, { id: "profile", label: "Profile" },
];

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
// A class counts as past two hours after it starts
const isPast = (key: string) => classStart(key).getTime() + 2 * 3600_000 < Date.now();

export default function AccountView() {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [tab, setTab] = useState<Tab>("bookings");
  const [hist, setHist] = useState<History | null>(null);
  const [msg, setMsg] = useState("");
  // Plot Twist Circle banner: the X hides it until the page is refreshed; tapping Join hides it for good on this device
  const [circleOpen, setCircleOpen] = useState(true);
  useEffect(() => { try { if (localStorage.getItem(CIRCLE_CLOSED_KEY) === "1") setCircleOpen(false); } catch { /* keep showing */ } }, []);
  const joinCircle = () => { setCircleOpen(false); try { localStorage.setItem(CIRCLE_CLOSED_KEY, "1"); } catch { /* private mode */ } };
  // The live timetable (the admin can change class names and teachers)
  const [cfg, setCfg] = useState<SiteConfig>(defaultConfig);
  useEffect(() => {
    fetch("/api/schedule").then((r) => (r.ok ? r.json() : null)).then((j) => j?.config && setCfg(j.config)).catch(() => {});
  }, []);
  const className = (key: string) => findClass(key, cfg)?.session.name ?? "Class";

  const load = useCallback(async () => {
    const { data } = await supabaseBrowser().auth.getSession();
    if (!data.session) return setMe(null);
    const r = await authFetch("/api/me");
    setMe(r.ok ? await r.json() : null);
  }, []);
  useEffect(() => { load(); }, [load]);

  const loadHistory = useCallback(async () => {
    const r = await authFetch("/api/me/history");
    if (r.ok) setHist(await r.json());
  }, []);
  useEffect(() => { if (me) loadHistory(); }, [me?.email, loadHistory]); // eslint-disable-line react-hooks/exhaustive-deps

  // A gift code remembered while she signed up (gift link -> create account -> confirm email -> here)
  useEffect(() => {
    if (!me) return;
    let code = "";
    try { code = localStorage.getItem(GIFT_STORAGE_KEY) ?? ""; } catch { /* ignore */ }
    if (!code) return;
    (async () => {
      const r = await authFetch("/api/gift/redeem", { method: "POST", body: JSON.stringify({ code }) });
      const j = await r.json().catch(() => ({}));
      try { localStorage.removeItem(GIFT_STORAGE_KEY); } catch { /* ignore */ }
      if (r.ok) { setMsg(`Your gift was added: ${j.classes} ${j.classes === 1 ? "class" : "classes"}. Enjoy!`); setTab("packages"); load(); loadHistory(); }
      else setMsg(j.error ?? "We could not add your gift card.");
    })();
  }, [me?.email]); // eslint-disable-line react-hooks/exhaustive-deps

  // Open a tab from the link (/account#profile)
  useEffect(() => {
    const h = window.location.hash.replace("#", "") as Tab;
    if (TABS.some((t) => t.id === h)) setTab(h);
  }, []);
  const go = (t: Tab) => { setTab(t); setMsg(""); history.replaceState(null, "", `#${t}`); };

  async function cancel(b: Booking) {
    const sure = window.confirm(b.status === "waitlist" ? "Leave the waitlist?" : "Cancel this booking? If it used a credit, the credit is returned only if it is more than 12 hours before class.");
    if (!sure) return;
    const r = await authFetch(`/api/bookings/${b.id}`, { method: "DELETE" });
    const j = await r.json();
    setMsg(!j.ok ? j.message : j.refunded ? "Cancelled. Your credit was returned." : "Cancelled.");
    load(); loadHistory();
  }

  async function setMat(b: Booking, mat: "studio" | "own") {
    const r = await authFetch(`/api/bookings/${b.id}`, { method: "PATCH", body: JSON.stringify({ mat }) });
    const j = await r.json().catch(() => ({}));
    setMsg(r.ok ? "" : j.message ?? "Could not save your choice.");
    load();
  }

  async function exportData() {
    const r = await authFetch("/api/me/export");
    if (r.ok) downloadFile("my-plot-twist-data.json", JSON.stringify(await r.json(), null, 2), "application/json");
    else setMsg("Could not download your data. Please try again.");
  }

  async function deleteAccount() {
    const sure = window.confirm("Delete your account? Your bookings are cancelled and any unused credits are lost. This cannot be undone.");
    if (!sure) return;
    const r = await authFetch("/api/me", { method: "DELETE", body: JSON.stringify({ confirm: true }) });
    if (r.ok) {
      await supabaseBrowser().auth.signOut();
      setMe(null);
      setMsg("");
    } else setMsg((await r.json().catch(() => ({}))).error ?? "Something went wrong.");
  }

  if (me === undefined) return <p className="muted">Loading…</p>;
  if (me === null)
    return (
      <div className="flow">
        <h1 className="h1 h1-page">My account</h1>
        <p className="lead">Log in to see your bookings, packages and details.</p>
        <div className="flow-actions">
          <Link href="/login?next=/account" className="btn btn-primary">Log in</Link>
          <Link href="/login?mode=signup&next=/account" className="btn btn-outline">Sign up</Link>
        </div>
      </div>
    );

  const upcoming = me.bookings.filter((b) => !isPast(b.class_key));

  return (
    <div className="flow">
      <div className="eyebrow">{me.profile?.full_name ?? me.email}</div>
      <h1 className="h1 h1-page">My account</h1>

      <div className="acc-stats">
        <button type="button" className="acc-stat" onClick={() => go("packages")}>
          <span className="acc-stat-v">{me.credits}</span>
          <span className="muted small">{me.credits === 1 ? "class" : "classes"} left</span>
        </button>
        <button type="button" className="acc-stat" onClick={() => go("bookings")}>
          <span className="acc-stat-v">{upcoming.length}</span>
          <span className="muted small">upcoming</span>
        </button>
        <button type="button" className="acc-stat" onClick={() => go("points")}>
          <span className="acc-stat-v">{me.points ?? 0}</span>
          <span className="muted small">points</span>
        </button>
      </div>

      {circleOpen && (
        <div className="circle-strip">
          <img src="/brand/twisty-round.png" alt="" />
          <div className="circle-txt"><b>Plot Twist Circle is open</b><span>Our WhatsApp community for Twisties</span></div>
          <a className="circle-join" href={CIRCLE_URL} target="_blank" rel="noopener noreferrer" onClick={joinCircle}>Join</a>
          <button type="button" className="circle-x" aria-label="Close" onClick={() => setCircleOpen(false)}>✕</button>
        </div>
      )}

      <div className="seg seg-6" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={tab === t.id ? "is-on" : ""} onClick={() => go(t.id)}>{t.label}</button>
        ))}
      </div>
      {msg && <p className="flow-note" role="status">{msg}</p>}

      {tab === "bookings" && (
        <>
          {upcoming.length === 0 && <p className="muted">Nothing booked yet. <Link href="/schedule" className="text-link">See the schedule</Link></p>}
          {upcoming.map((b) => {
            const [iso, time] = b.class_key.split("_");
            return (
              <div key={b.id} className="flow-card">
                <div className="flow-row">
                  <div>
                    <div className="card-title">{className(b.class_key)}</div>
                    <div className="muted small">{formatFullDay(parseISO(iso))} · {time} · {b.status === "waitlist" ? "On the waitlist" : "Booked"}</div>
                  </div>
                  <button className="btn btn-outline btn-sm" onClick={() => cancel(b)}>{b.status === "waitlist" ? "Leave" : "Cancel"}</button>
                </div>
                <div className="flow-sep admin-actions">
                  <label className="small muted">Mat:{" "}
                    <select className="mat-select" value={b.mat ?? ""} onChange={(e) => setMat(b, e.target.value as "studio" | "own")}>
                      <option value="" disabled>Not chosen</option>
                      <option value="studio">Studio mat</option>
                      <option value="own">My own mat</option>
                    </select>
                  </label>
                  {b.status === "booked" && findClass(b.class_key, cfg) && (
                    <button className="text-link forgot" onClick={() => downloadFile("plot-twist-class.ics", buildIcs(b.class_key, findClass(b.class_key, cfg)!.session), "text/calendar")}>Add to calendar</button>
                  )}
                </div>
              </div>
            );
          })}
          {upcoming.length > 0 && <Link href="/schedule" className="text-link">Book another class</Link>}
        </>
      )}

      {tab === "packages" && <PackagesView me={me} hist={hist} onChanged={() => { load(); loadHistory(); }} />}
      {tab === "points" && <PointsView me={me} hist={hist} onChanged={() => { load(); loadHistory(); }} />}
      {tab === "events" && <EventsView />}
      {tab === "history" && <HistoryView hist={hist} className={className} />}

      {tab === "profile" && (
        <>
          <ProfileForm me={me} onSaved={load} />
          <PasswordForm />
          {me.referral?.code && <ReferralCard r={me.referral} />}
          {me.referral && !me.referral.code && (
            <div className="flow-card">
              <div className="eyebrow">Invite a friend</div>
              <div className="card-title">Unlock your referral code</div>
              <p className="muted small">Your personal code appears here after your first package. Every new member who joins with your code earns you {REFERRAL_REWARD_POINTS} points.</p>
            </div>
          )}
          <details className="data-details">
            <summary>Your data</summary>
            <p className="muted small">
              Your data is covered by our <Link href="/privacy" className="text-link">Privacy Policy</Link>. You can download a copy of it, or delete your account.
            </p>
            <div className="data-links">
              <button onClick={exportData}>Download my data</button>
              <button onClick={deleteAccount}>Delete my account</button>
            </div>
          </details>
        </>
      )}
      <button className="text-link" onClick={async () => { await supabaseBrowser().auth.signOut(); setMe(null); }}>Log out</button>
    </div>
  );
}

function ProfileForm({ me, onSaved }: { me: Me; onSaved: () => void }) {
  const [name, setName] = useState(me.profile?.full_name ?? "");
  const [wa, setWa] = useState(me.profile?.whatsapp ?? "");
  const [birth, setBirth] = useState(me.profile?.birthdate ?? "");
  const [marketing, setMarketing] = useState(!!me.profile?.marketing_opt_in);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setNote(null);
    const r = await authFetch("/api/me", { method: "PATCH", body: JSON.stringify({ fullName: name, whatsapp: wa, birthdate: birth, marketing }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.ok) { setNote({ ok: true, text: "Saved." }); onSaved(); }
    else setNote({ ok: false, text: j.error ?? "Could not save. Please try again." });
  }

  return (
    <form className="flow-card acc-form" onSubmit={save}>
      <div className="card-title">My details</div>
      <label className="field">Full name<input required value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></label>
      <label className="field">WhatsApp number<input required type="tel" placeholder="+62 ..." value={wa} onChange={(e) => setWa(e.target.value)} autoComplete="tel" /></label>
      <p className="muted small acc-hint">Class reminders and updates are sent to this number.</p>
      <label className="field">Birthdate (optional)<input type="date" value={birth} max={new Date().toISOString().slice(0, 10)} min="1900-01-01" onChange={(e) => setBirth(e.target.value)} autoComplete="bday" /></label>
      <label className="field">Email<input value={me.email} disabled readOnly /></label>
      <p className="muted small acc-hint">To change your email, please message the studio.</p>
      <label className="check"><input type="checkbox" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} />
        <span>Send me studio news and offers by WhatsApp or email. You can turn this off at any time.</span></label>
      {note && <p className={note.ok ? "flow-note" : "flow-error"} role="status">{note.text}</p>}
      <button className="btn btn-primary btn-block" disabled={busy}>{busy ? "Saving…" : "Save changes"}</button>
    </form>
  );
}

function PasswordForm() {
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setNote(null);
    if (pw !== pw2) return setNote({ ok: false, text: "The two passwords are not the same." });
    setBusy(true);
    const { error } = await supabaseBrowser().auth.updateUser({ password: pw });
    setBusy(false);
    if (error) return setNote({ ok: false, text: error.message });
    setPw(""); setPw2("");
    setNote({ ok: true, text: "Password changed." });
  }

  if (!open) return <button type="button" className="btn btn-outline btn-block" onClick={() => setOpen(true)}>Change password</button>;
  return (
    <form className="flow-card acc-form" onSubmit={save}>
      <div className="card-title">Change password</div>
      <label className="field">New password<input type="password" required minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" /></label>
      <label className="field">Repeat the password<input type="password" required minLength={8} value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" /></label>
      {note && <p className={note.ok ? "flow-note" : "flow-error"} role="status">{note.text}</p>}
      <div className="admin-actions">
        <button className="btn btn-primary btn-sm" disabled={busy}>{busy ? "Saving…" : "Save password"}</button>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => { setOpen(false); setNote(null); }}>Close</button>
      </div>
    </form>
  );
}

const packName = packLabel;

function packStatus(p: Pack) {
  return p.remaining === 0 ? "Used up" : p.expires_at && new Date(p.expires_at).getTime() < Date.now() ? "Expired" : "Active";
}

type MyGift = { id: string; code: string; link: string; toName: string; packName: string; status: "active" | "redeemed" | "expired"; expiresAt: string | null; redeemedAt: string | null; deliverOn: string | null };

// Gift cards: add a code, and see the gifts this member bought
function GiftsBlock({ onChanged }: { onChanged: () => void }) {
  const [gifts, setGifts] = useState<MyGift[] | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [copied, setCopied] = useState("");
  const loadGifts = useCallback(async () => {
    const r = await authFetch("/api/gifts");
    if (r.ok) setGifts((await r.json()).gifts);
  }, []);
  useEffect(() => { loadGifts(); }, [loadGifts]);
  async function add() {
    if (!code.trim()) return;
    setBusy(true); setNote("");
    const r = await authFetch("/api/gift/redeem", { method: "POST", body: JSON.stringify({ code }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.ok) { setNote(`Added: ${j.classes} ${j.classes === 1 ? "class" : "classes"}.`); setCode(""); onChanged(); }
    else setNote(j.error ?? "Could not add the gift card.");
  }
  const status = (g: MyGift) => g.status === "redeemed" ? `Added by ${g.toName}${g.redeemedAt ? `, ${fmtDate(g.redeemedAt)}` : ""}` : g.status === "expired" ? "Expired, not added" : `Not added yet${g.expiresAt ? ` · until ${fmtDate(g.expiresAt)}` : ""}${g.deliverOn ? ` · email on ${g.deliverOn}` : ""}`;
  return (
    <>
      <h2 className="h3">Gift cards</h2>
      <div className="flow-card">
        <div className="card-title">Got a gift code?</div>
        <div className="gc-actions">
          <input className="gc-area" style={{ height: 48, flex: 1, minWidth: 180 }} value={code} onChange={(e) => setCode(e.target.value)} placeholder="TWIST-XXXX-XXXX" aria-label="Gift code" />
          <button className="btn btn-primary" onClick={add} disabled={busy}>{busy ? "Adding…" : "Add"}</button>
        </div>
        {note && <p className="flow-note" role="status">{note}</p>}
        <div className="muted small" style={{ marginTop: 8 }}>Want to give one? <Link href="/gift" className="text-link">Send a gift card</Link></div>
      </div>
      {(gifts ?? []).map((g) => (
        <div key={g.id} className="flow-card flow-row">
          <div>
            <div className="card-title">For {g.toName} · {g.packName}</div>
            <div className="muted small">{status(g)}</div>
            {g.status === "active" && <button className="text-link forgot" onClick={async () => { try { await navigator.clipboard.writeText(g.link); setCopied(g.id); setTimeout(() => setCopied(""), 2000); } catch { /* ignore */ } }}>{copied === g.id ? "Link copied" : "Copy link"}</button>}
          </div>
          <span className={g.status === "redeemed" ? "chip chip-pink" : "chip"}>{g.status === "redeemed" ? "Added" : g.status === "expired" ? "Expired" : "Waiting"}</span>
        </div>
      ))}
    </>
  );
}

type LeaveInfo = { leave: { start: string; end: string; days: number; endedEarly: boolean } | null; from: string; to: string; minDays: number; today: string; open: boolean };
const fmtDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// Holiday leave: pause packages for a stretch of days between 10 Dec and 10 Jan
function LeaveBlock({ onChanged }: { onChanged: () => void }) {
  const [info, setInfo] = useState<LeaveInfo | null>(null);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [sure, setSure] = useState(false);
  const loadLeave = useCallback(async () => {
    const r = await authFetch("/api/leave");
    if (r.ok) setInfo(await r.json());
  }, []);
  useEffect(() => { loadLeave(); }, [loadLeave]);
  if (!info || !info.open) return null;
  const l = info.leave;
  const over = !!l && info.today > l.end;
  const running = !!l && !over && info.today >= l.start;
  const minStart = info.today > info.from ? info.today : info.from;
  const nights = start && end && end >= start ? Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1 : 0;
  async function pause() {
    setBusy(true); setNote("");
    const r = await authFetch("/api/leave", { method: "POST", body: JSON.stringify({ start, end }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.ok) { setNote(j.packs > 0 ? `Done. ${j.packs === 1 ? "Your package is" : "Your packages are"} paused and the expiry date moved ${j.leave.days} days later.` : "Done. You have no running package to pause, but classes are blocked on those dates."); setStart(""); setEnd(""); loadLeave(); onChanged(); }
    else setNote(j.error ?? "Could not pause.");
  }
  async function endIt() {
    setBusy(true); setNote("");
    const r = await authFetch("/api/leave", { method: "DELETE" });
    const j = await r.json().catch(() => ({}));
    setBusy(false); setSure(false);
    if (r.ok) { setNote(j.removed ? "Leave cancelled." : "Leave ended. You can book again."); loadLeave(); onChanged(); }
    else setNote(j.error ?? "Could not end the leave.");
  }
  return (
    <>
      <h2 className="h3">Holiday leave</h2>
      <div className="flow-card">
        {!l && (
          <>
            <div className="card-title">Going away? Pause your package.</div>
            <div className="muted small">Pick any {info.minDays}+ days between {fmtDay(info.from)} and {fmtDay(info.to)}. Your package expiry moves later by the same number of days. You can't book classes while paused, and you can use it once.</div>
            <div className="gc-two" style={{ marginTop: 12 }}>
              <label className="gc-step">From<input className="gc-area" type="date" style={{ height: 48 }} min={minStart} max={info.to} value={start} onChange={(e) => { setStart(e.target.value); if (end && e.target.value > end) setEnd(""); }} /></label>
              <label className="gc-step">Until<input className="gc-area" type="date" style={{ height: 48 }} min={start || minStart} max={info.to} value={end} onChange={(e) => setEnd(e.target.value)} /></label>
            </div>
            {nights > 0 && <p className="muted small">{nights} days{nights < info.minDays ? ` (minimum ${info.minDays})` : ""}</p>}
            <div className="gc-actions"><button className="btn btn-primary" onClick={pause} disabled={busy || nights < info.minDays}>{busy ? "Pausing…" : "Pause my packages"}</button></div>
          </>
        )}
        {l && (
          <div className="flow-row">
            <div>
              <div className="card-title">{over ? "Leave finished" : running ? "You are on leave" : "Leave planned"}: {fmtDay(l.start)} to {fmtDay(l.end)}</div>
              <div className="muted small">{over ? "Welcome back! Your package is running again." : running ? "Your packages are paused. Classes in these dates can't be booked." : "Your packages are paused from the start date and the expiry date already includes these days."}</div>
              {!over && !sure && <button className="text-link forgot" onClick={() => setSure(true)}>{running ? "End my leave now" : "Cancel my leave"}</button>}
              {!over && sure && (
                <div style={{ marginTop: 8 }}>
                  <span className="muted small">{running ? "End it today? Unused leave days come off your expiry date." : "Cancel it? Your expiry dates go back."} </span>
                  <button className="text-link forgot" onClick={endIt} disabled={busy}>Yes</button> · <button className="text-link forgot" onClick={() => setSure(false)}>No</button>
                </div>
              )}
            </div>
            <span className={running ? "chip chip-pink" : "chip"}>{over ? "Done" : running ? "Paused" : "Planned"}</span>
          </div>
        )}
        {note && <p className="flow-note" role="status">{note}</p>}
      </div>
    </>
  );
}

function PackagesView({ me, hist, onChanged }: { me: Me; hist: History | null; onChanged: () => void }) {
  const past = (hist?.packs ?? []).filter((p) => packStatus(p) !== "Active");
  return (
    <>
      <div className="flow-card">
        <div className="card-title">{me.credits} {me.credits === 1 ? "class" : "classes"} left</div>
        {me.packs.length === 0 && <div className="muted small">No active package. Buy one to start booking.</div>}
        <Link href="/packages" className="text-link">Buy a package</Link>
      </div>
      <LeaveBlock onChanged={onChanged} />
      {me.packs.map((p) => (
        <div key={p.id} className="flow-card">
          <div className="flow-row">
            <div>
              <div className="card-title">{packName(p.package_id)}</div>
              <div className="muted small">{p.remaining} of {p.total} left · {p.expires_at ? `until ${fmtDate(p.expires_at)}` : "validity starts at your first booking"}</div>
            </div>
            <span className="chip chip-pink">Active</span>
          </div>
        </div>
      ))}
      {past.length > 0 && <h2 className="h3">Used and expired</h2>}
      {past.map((p) => (
        <div key={p.id} className="flow-card flow-row">
          <div>
            <div className="card-title">{packName(p.package_id)}</div>
            <div className="muted small">Bought {fmtDate(p.created_at)} · {p.total - p.remaining} of {p.total} used{p.expires_at ? ` · until ${fmtDate(p.expires_at)}` : ""}</div>
          </div>
          <span className="chip">{packStatus(p)}</span>
        </div>
      ))}
      <GiftsBlock onChanged={onChanged} />
    </>
  );
}

type RewardInfo = { id: string; title: string; desc: string; kind: "credit" | "discount" | "merch"; points: number; left: number | null; minTier: "gold" | "platinum" | null; image: string | null; credits: number | null; discountPct: number | null; validDays: number | null; done: boolean };
const TIER_RANK: Record<string, number> = { silver: 0, gold: 1, platinum: 2 };
const TIER_NEEDED: Record<string, string> = { gold: "Goddess and Lotus", platinum: "Lotus" };

function PointsView({ me, hist, onChanged }: { me: Me; hist: History | null; onChanged: () => void }) {
  const p = hist?.points;
  const [rewards, setRewards] = useState<RewardInfo[] | null>(null);
  const [myTier, setMyTier] = useState("silver");
  const [bday, setBday] = useState<{ state: string; gift: string; month?: number } | null>(null);
  const loadBday = useCallback(async () => { const r = await authFetch("/api/birthday"); if (r.ok) setBday(await r.json()); }, []);
  useEffect(() => { loadBday(); }, [loadBday]);
  const [confirm, setConfirm] = useState<RewardInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const loadRewards = useCallback(async () => {
    const r = await authFetch("/api/rewards");
    if (r.ok) { const j = await r.json(); setRewards(j.rewards); setMyTier(j.tier); }
  }, []);
  useEffect(() => { loadRewards(); }, [loadRewards]);

  const balance = p?.balance ?? me.points ?? 0;
  const tierName = p?.tier.name ?? me.tier?.name ?? "";
  const mult = p?.tier.multiplier ?? me.tier?.multiplier ?? 1;
  const perCredit = p?.perCredit ?? me.pointsPerCredit ?? 10;

  async function claimBday() {
    const r = await authFetch("/api/birthday", { method: "POST" });
    const j = await r.json().catch(() => ({}));
    setNote(r.ok ? `Happy birthday! ${j.text} added to your account.` : j.message ?? "Something went wrong.");
    loadBday(); onChanged();
  }

  async function doRedeem() {
    if (!confirm) return;
    setBusy(true); setNote("");
    const r = await authFetch("/api/rewards/redeem", { method: "POST", body: JSON.stringify({ rewardId: confirm.id }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false); setConfirm(null);
    if (!r.ok || !j.ok) { setNote(j.message ?? "Something went wrong."); return; }
    setNote(j.kind === "credit" ? `Done! A free class was added to your account.`
      : j.kind === "discount" ? `Done! Your discount code is ${j.code}. Use it on your next package. It is also saved below.`
      : `Done! We will have your ${j.title} ready at the studio.`);
    onChanged(); loadRewards();
  }

  const history = [
    ...(p?.items ?? []).map((i) => ({ key: i.order_id, date: i.date, title: packName(i.package_id), sub: `${i.package_id.startsWith("photoshoot") ? "Photoshoot" : `${i.credits} ${i.credits === 1 ? "credit" : "credits"}`}${i.multiplier !== 1 ? ` · ${i.tier} ×${i.multiplier}` : ""}`, pts: i.points })),
    ...(p?.ledger ?? []).map((l) => ({
      key: l.id, date: l.created_at,
      title: l.kind === "redeem" ? `Traded for ${l.reward_title}` : l.reward_title ?? "Added by the studio",
      sub: l.kind === "redeem" ? (l.note ? `Your code: ${l.note}` : l.status === "pending" ? "Ready for pick-up soon" : l.status === "handed" ? "Handed over" : "") : l.note ?? "", pts: l.delta,
    })),
    ...(p?.expired ?? []).map((x) => ({ key: `exp-${x.date}`, date: x.date, title: "Points expired", sub: "No package bought for a year", pts: x.points })),
  ].sort((a, b) => Date.parse(b.date) - Date.parse(a.date));

  return (
    <>
      <div className="flow-card ref-card">
        <div className="eyebrow">{tierName ? `${tierName} member` : "Your points"}</div>
        <div className="card-title pts-big">{balance}</div>
        <p className="muted small">You earn {perCredit} points for every class credit you buy{mult !== 1 ? `, and as a ${tierName} member your points count ×${mult}` : ""}.</p>
        {new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10) <= HOLIDAY_BONUS.to && (
          <p className="flow-note">Holiday bonus: +{HOLIDAY_BONUS.points} points for every class you attend, {HOLIDAY_BONUS.label}. It is added after you are checked in at the studio.</p>
        )}
        {p?.tier.validUntil && <p className="muted small">{tierName} status is yours until {fmtDate(p.tier.validUntil)}.</p>}
        {p?.expiresAt && balance > 0 && (
          <p className={Date.parse(p.expiresAt) - Date.now() < 60 * 86400_000 ? "flow-note" : "muted small"}>
            Your points expire on {fmtDate(p.expiresAt)} if you do not buy a package before then. Every package you buy gives you another year.
          </p>
        )}
        {p?.next && (
          <>
            <div className="pts-bar"><i style={{ width: `${Math.min(100, (p.yearPoints / p.next.min) * 100)}%` }} /></div>
            <p className="muted small">{p.next.toGo} more points before 31 December {p.year} to become {p.next.name} (×{p.next.multiplier}). Once earned, you keep it for the rest of the year and the whole next year.</p>
          </>
        )}
        {p && !p.next && <p className="muted small">You are at the top. Thank you for showing up.</p>}
      </div>

      {bday && bday.state !== "claimed" && (
        <div className="flow-card flow-row">
          <div>
            <div className="eyebrow">Birthday gift</div>
            <div className="card-title">{bday.gift}</div>
            <div className="muted small">
              {bday.state === "ready" ? "Happy birthday! Your gift is ready." : bday.state === "wait" ? `Ready for you in your birthday month (${new Date(2000, (bday.month ?? 1) - 1, 1).toLocaleString("en-GB", { month: "long" })}).` : "Add your birthdate in Profile to get a gift in your birthday month."}
            </div>
          </div>
          {bday.state === "ready" && <button className="btn btn-primary btn-sm" onClick={claimBday}>Claim</button>}
        </div>
      )}
      <p className="muted small"><Link href="/membership" className="text-link">See what each tier gets</Link></p>
      <h2 className="h3">Rewards</h2>
      <p className="muted small">Trade your points for something nice. Each reward can be chosen once.</p>
      {rewards === null && <p className="muted">Loading…</p>}
      {rewards?.length === 0 && <p className="muted">Rewards are coming soon.</p>}
      <div className="rw-grid">
        {rewards?.map((r) => {
          const tierLocked = !!r.minTier && (TIER_RANK[myTier] ?? 0) < TIER_RANK[r.minTier];
          const out = r.left === 0, short = balance < r.points;
          const dim = r.done || tierLocked || out || short;
          const state = r.done ? "done" : tierLocked ? "tier" : out ? "out" : short ? "short" : "ok";
          return (
            <div key={r.id} className={`rw-card${r.done ? " is-done" : dim ? " is-locked" : ""}`}>
              <div className="rw-art">
                {r.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img className="rw-photo" src={r.image} alt={r.title} />
                ) : (
                  <div className="gc-wrap rw-gcw"><div className="gc gc-green rw-gc">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img className="gc-cat" src="/brand/twisty.png" alt="" />
                    <div className="gc-top">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img className="gc-logo" src="/brand/logo-pink.png" alt="Plot Twist" />
                      <span>reward</span>
                    </div>
                    <div className="gc-mid">
                      <div className="gc-for">Your reward</div>
                      <div className="gc-name">{r.kind === "discount" ? `${r.discountPct ?? 10}% off` : r.kind === "credit" ? `${r.credits ?? 1} free ${(r.credits ?? 1) === 1 ? "class" : "classes"}` : r.title}</div>
                      <span className="gc-what">{r.kind === "discount" ? "next package" : r.kind === "credit" ? `${r.credits ?? 1} ${(r.credits ?? 1) === 1 ? "credit" : "credits"}` : "reward"}</span>
                    </div>
                    <div className="gc-msg">{r.validDays ? `valid ${r.validDays} days` : ""}</div>
                  </div></div>
                )}
                {state === "short" && <span className="rw-lock" aria-hidden="true">🔒</span>}
              </div>
              <div className="rw-body">
                <div className="card-title">{r.title}</div>
                <p className="muted small">{r.desc}{r.left !== null && !out ? ` · ${r.left} left` : ""}{r.minTier ? ` · ${TIER_NEEDED[r.minTier]} members` : ""}</p>
                <div className="rw-row">
                  <div className="rw-pts">{r.points.toLocaleString("id-ID")}<small>PTS</small></div>
                  {state === "ok" ? <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => setConfirm(r)}>Redeem</button>
                    : state === "done" ? <span className="rw-pill rw-pill-done">Redeemed ✓</span>
                    : <span className="rw-pill">{state === "tier" ? "Locked" : state === "out" ? "All taken" : "Locked"}</span>}
                </div>
                {state === "short" && (
                  <>
                    <div className="rw-need">{(r.points - balance).toLocaleString("id-ID")} more points to go</div>
                    <div className="pts-bar"><i style={{ width: `${Math.min(100, (balance / r.points) * 100)}%` }} /></div>
                  </>
                )}
              </div>
            </div>
          );
        })}
        {rewards && rewards.length > 0 && (
          <div className="rw-more"><b>many more to come</b><span>We&apos;re adding new rewards all the time.</span></div>
        )}
      </div>
      {confirm && (
        <div className="trial-overlay" onClick={() => !busy && setConfirm(null)}>
          <div className="trial-modal" role="dialog" aria-modal="true" aria-label="Confirm redeem" onClick={(e) => e.stopPropagation()}>
            <h2 className="trial-h" style={{ fontSize: 26 }}>Redeem {confirm.title}?</h2>
            <p className="muted">It costs {confirm.points.toLocaleString("id-ID")} points. You will have {(balance - confirm.points).toLocaleString("id-ID")} points left. This cannot be undone.</p>
            <button className="btn btn-primary btn-block" onClick={doRedeem} disabled={busy}>{busy ? "Please wait…" : "Yes, redeem"}</button>
            <button type="button" className="trial-later" onClick={() => setConfirm(null)} disabled={busy}>Not now</button>
          </div>
        </div>
      )}
      {note && (
        <div className="trial-overlay" onClick={() => setNote("")}>
          <div className="trial-modal" role="dialog" aria-modal="true" aria-label="Message" onClick={(e) => e.stopPropagation()}>
            <p style={{ margin: 0, fontSize: 18, lineHeight: 1.5 }}>{note}</p>
            <button className="btn btn-primary btn-block" onClick={() => setNote("")}>OK</button>
          </div>
        </div>
      )}

      <h2 className="h3">Your points history</h2>
      {!hist && <p className="muted">Loading…</p>}
      {hist && history.length === 0 && <p className="muted">No points yet. They appear after your first paid package.</p>}
      {history.map((h) => (
        <div key={h.key} className="flow-card flow-row">
          <div>
            <div className="card-title">{h.title}</div>
            <div className="muted small">{fmtDate(h.date)}{h.sub ? ` · ${h.sub}` : ""}</div>
          </div>
          <div className="price-sm">{h.pts === 0 ? "Gift" : `${h.pts > 0 ? "+" : ""}${h.pts}`}</div>
        </div>
      ))}
    </>
  );
}

type EventInfo = { id: string; title: string; kind: "on" | "off"; date: string; time: string; place: string | null; description: string | null; minTier: "gold" | "platinum"; price: number; left: number; allowed: boolean; registered: boolean };

function EventsView() {
  const [data, setData] = useState<{ tier: string; tierName: string; events: EventInfo[] } | null>(null);
  const [filter, setFilter] = useState<"all" | "on" | "off">("all");
  const [msg, setMsg] = useState("");
  const load = useCallback(async () => { const r = await authFetch("/api/events"); if (r.ok) setData(await r.json()); }, []);
  useEffect(() => { load(); }, [load]);
  async function act(id: string, action: "register" | "cancel") {
    const r = await authFetch("/api/events/register", { method: "POST", body: JSON.stringify({ eventId: id, action }) });
    const j = await r.json().catch(() => ({}));
    setMsg(r.ok ? (action === "register" ? "You are registered. See you there!" : "Your spot was cancelled.") : j.message ?? "Something went wrong.");
    load();
  }
  if (!data) return <p className="muted">Loading…</p>;
  if (data.tier === "silver") return (
    <div className="flow-card ref-card">
      <div className="eyebrow">Members only</div>
      <div className="card-title">Events open at Goddess</div>
      <p className="muted small">On the mat and off the mat events are for Goddess and Lotus members. <Link href="/membership" className="text-link">See how to get there</Link></p>
    </div>
  );
  const list = data.events.filter((e) => filter === "all" || e.kind === filter);
  const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  return (
    <>
      <div className="seg" role="tablist">
        {(["all", "on", "off"] as const).map((k) => <button key={k} type="button" className={filter === k ? "is-on" : ""} onClick={() => setFilter(k)}>{k === "all" ? "All" : k === "on" ? "On the mat" : "Off the mat"}</button>)}
      </div>
      {msg && <p className="flow-note" role="status">{msg}</p>}
      {list.length === 0 && <p className="muted">No events coming up yet. We will tell you when there is one.</p>}
      {list.map((e) => (
        <div key={e.id} className="flow-card">
          <div className="flow-row">
            <div>
              <div className="eyebrow">{e.kind === "on" ? "On the mat" : "Off the mat"}{e.minTier === "platinum" ? " · Lotus only" : ""}</div>
              <div className="card-title">{e.title}</div>
              <div className="muted small">{day(e.date)} · {e.time}{e.place ? ` · ${e.place}` : ""}</div>
              {e.description && <div className="muted small">{e.description}</div>}
              <div className="small strong deep">{e.price > 0 ? formatIDR(e.price) + " (pay at the studio)" : "Free"} · {e.left} {e.left === 1 ? "spot" : "spots"} left</div>
            </div>
            {e.registered
              ? <button className="btn btn-outline btn-sm" onClick={() => { if (window.confirm("Cancel your spot?")) act(e.id, "cancel"); }}>Registered · Cancel</button>
              : <button className="btn btn-primary btn-sm" disabled={!e.allowed || e.left === 0} onClick={() => act(e.id, "register")}>{!e.allowed ? "Lotus only" : e.left === 0 ? "Full" : "Register"}</button>}
          </div>
        </div>
      ))}
    </>
  );
}

function HistoryView({ hist, className }: { hist: History | null; className: (key: string) => string }) {
  if (!hist) return <p className="muted">Loading…</p>;
  const past = hist.bookings.filter((b) => b.status === "cancelled" || isPast(b.class_key));
  const bookingLabel = (b: History["bookings"][number]) =>
    b.status === "cancelled" ? "Cancelled" : b.status === "waitlist" ? "Waitlist, no spot" : b.checked_in_at ? "Attended" : "Booked";

  return (
    <>
      <h2 className="h3">Classes</h2>
      {past.length === 0 && <p className="muted">No past classes yet.</p>}
      {past.map((b) => {
        const [iso, time] = b.class_key.split("_");
        return (
          <div key={b.id} className="flow-card flow-row">
            <div>
              <div className="card-title">{className(b.class_key)}</div>
              <div className="muted small">{formatFullDay(parseISO(iso))} · {time}</div>
            </div>
            <span className="chip">{bookingLabel(b)}</span>
          </div>
        );
      })}

      <h2 className="h3">Payments</h2>
      {hist.orders.length === 0 && <p className="muted">No payments yet.</p>}
      {hist.orders.map((o) => (
        <div key={o.id} className="flow-card flow-row">
          <div>
            <div className="card-title">{o.gift_card_id ? "Gift card · " : ""}{packName(o.package_id)}</div>
            <div className="muted small">{fmtDate(o.created_at)} · {o.status === "paid" ? "Paid" : o.status === "pending" ? "Waiting for payment" : "Expired"}</div>
          </div>
          <div className="price-sm">{formatIDR(o.amount)}</div>
        </div>
      ))}
    </>
  );
}

// Draws the shareable 1080x1920 story image in the browser (no server needed)
async function makeStory(code: string): Promise<Blob | null> {
  try {
    const font = new FontFace("PTShrikhand", "url(/fonts/Shrikhand.ttf)");
    await font.load(); document.fonts.add(font);
  } catch { /* falls back to Georgia */ }
  const logo = await new Promise<HTMLImageElement | null>((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = "/logo-pink.png"; });
  const c = document.createElement("canvas"); c.width = 1080; c.height = 1920;
  const g = c.getContext("2d"); if (!g) return null;
  const hand = '"PTShrikhand", Georgia, serif';
  g.fillStyle = "#f9f6ea"; g.fillRect(0, 0, 1080, 1920);
  g.textAlign = "center";
  if (logo) { const w = 220, h = (logo.height / logo.width) * w; g.drawImage(logo, 540 - w / 2, 270, w, h); }
  g.fillStyle = "#8f0043"; g.font = "700 28px Helvetica, Arial, sans-serif";
  (g as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = "8px";
  g.fillText("MY CODE", 540, 560);
  (g as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = "0px";
  g.fillStyle = "#f2056f"; g.font = `110px ${hand}`;
  g.fillText("join me at", 540, 720); g.fillText("plot twist", 540, 850);
  g.fillStyle = "#3b2226"; g.font = "600 52px Georgia, serif";
  g.fillText(`${REFERRAL_DISCOUNT_PCT}% off your first package`, 540, 980);
  g.fillStyle = "#fff5f9"; g.strokeStyle = "#f2056f"; g.lineWidth = 6; g.setLineDash([26, 18]);
  g.beginPath(); g.roundRect(150, 1090, 780, 250, 44); g.fill(); g.stroke(); g.setLineDash([]);
  g.fillStyle = "#8f0043"; g.font = "700 26px Helvetica, Arial, sans-serif"; g.fillText("USE CODE", 540, 1160);
  g.fillStyle = "#d4005f"; g.font = `${code.length > 11 ? 78 : 96}px ${hand}`; g.fillText(code, 540, 1275);
  g.fillStyle = "#6b5252"; g.font = "400 34px Helvetica, Arial, sans-serif"; g.fillText("trial prices from Rp 99.000", 540, 1430);
  g.fillStyle = "#8f0043"; g.font = "700 30px Helvetica, Arial, sans-serif"; g.fillText("PLOTTWIST.ID", 540, 1530);
  return new Promise((res) => c.toBlob((b) => res(b), "image/png"));
}

function ReferralCard({ r }: { r: Referral }) {
  const [copied, setCopied] = useState("");
  const [note, setNote] = useState("");
  const link = `${typeof window === "undefined" ? "" : window.location.origin}/?ref=${r.code}`;
  const text = `Join me at Plot Twist Studio! Use my code ${r.code} for ${REFERRAL_DISCOUNT_PCT}% off your first package: ${link}`;
  const threadsText = `found my yoga place 🤍 Plot Twist in Lippo Karawaci. use my code ${r.code} for ${REFERRAL_DISCOUNT_PCT}% off your first package (trial prices too!)\n\n${link}`;
  async function copy(what: string, value: string) {
    try { await navigator.clipboard.writeText(value); setCopied(what); setNote(what === "link" ? "Link copied ✓" : "Code copied ✓"); setTimeout(() => { setCopied(""); setNote(""); }, 2500); } catch { setNote("Could not copy. Please copy it by hand."); }
  }
  async function story() {
    setNote("Making your story image…");
    const blob = await makeStory(r.code!);
    if (!blob) { setNote("Could not make the image. Please try again."); return; }
    const file = new File([blob], `plot-twist-${r.code}.png`, { type: "image/png" });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (nav.canShare?.({ files: [file] })) {
      try { await nav.share({ files: [file], text: `Use my code ${r.code}` }); setNote("Pick Instagram, then Stories ✓"); return; }
      catch (e) { if ((e as Error).name === "AbortError") { setNote(""); return; } }
    }
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
    setNote("Image saved. Open Instagram and add it to your story ✓");
  }
  return (
    <div className="flow-card ref-card">
      <div className="eyebrow">Invite a friend</div>
      <div className="card-title">Your code: {r.code}</div>
      <p className="muted small">
        Your friend gets {REFERRAL_DISCOUNT_PCT}% off their first package, trial prices included. For every new member who joins with your code and buys their first package, you get {REFERRAL_REWARD_POINTS} points.
      </p>
      <p className="small"><b>{r.qualified}</b> {r.qualified === 1 ? "friend" : "friends"} joined · <b>{r.qualified * REFERRAL_REWARD_POINTS}</b> points earned</p>
      <div className="share-grid">
        <button className="btn btn-outline btn-sm" onClick={() => copy("link", link)}>{copied === "link" ? "Copied" : "🔗 Copy link"}</button>
        <button className="btn btn-outline btn-sm" onClick={() => copy("code", r.code!)}>{copied === "code" ? "Copied" : "📋 Copy code"}</button>
        <button className="btn btn-primary btn-sm" onClick={story}>📸 IG Story</button>
        <a className="btn btn-dark btn-sm" href={`https://www.threads.net/intent/post?text=${encodeURIComponent(threadsText)}`} target="_blank" rel="noopener noreferrer">@ Threads</a>
        <a className="btn btn-outline btn-sm share-wide" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">Share on WhatsApp</a>
      </div>
      {note && <p className="flow-note" role="status">{note}</p>}
      <p className="muted small">The link fills in your code for your friend automatically.</p>
    </div>
  );
}
