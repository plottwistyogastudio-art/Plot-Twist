"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { authFetch, supabaseBrowser } from "@/lib/supabase";
import { formatIDR } from "@/data/packages";
import { BACKDROP_HOURS, EARLY_PRICE, REGULAR_PRICE, SLOTS, SLOT_SEATS } from "@/data/photoshoot";

const SIMULATE = process.env.NEXT_PUBLIC_PAYMENT_MODE === "simulate";

const PHOTOS = [
  { src: "/photoshoot/duo.jpg", alt: "Two people in a partner yoga pose", fit: "cover", pos: "50% 40%" },
  { src: "/photoshoot/arm.jpg", alt: "Forearm balance with legs over a white cube", fit: "cover", pos: "50% 45%" },
  { src: "/photoshoot/black.jpg", alt: "Warrior II on a dark backdrop", fit: "contain", pos: "50% 50%" },
  { src: "/photoshoot/cube.jpg", alt: "Backbend on a white cube", fit: "cover", pos: "50% 40%" },
  { src: "/photoshoot/stretch.jpg", alt: "Side stretch in warm light", fit: "cover", pos: "50% 30%" },
  { src: "/photoshoot/seat.jpg", alt: "Seated twist on a light backdrop", fit: "cover", pos: "50% 40%" },
];

type Info = { open: boolean; earlyBird: boolean; price: number; left: Record<string, number>; mine: { when: string; backdrop: string; seats: number }[] };
type Order = { id: string; payUrl: string | null; seats: number; slotId: string; amount: number };

function Gallery() {
  const track = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  const go = (n: number) => { const el = track.current; if (!el) return; const k = (n + PHOTOS.length) % PHOTOS.length; setI(k); el.scrollTo({ left: k * el.clientWidth, behavior: "smooth" }); };
  return (
    <div className="ps-gal">
      <div className="ps-track" ref={track} onScroll={() => { const el = track.current; if (el) setI(Math.round(el.scrollLeft / el.clientWidth)); }}>
        {PHOTOS.map((p) => (
          <div className="ps-photo" key={p.src}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.src} alt={p.alt} style={{ objectFit: p.fit as "cover" | "contain", objectPosition: p.pos }} />
          </div>
        ))}
      </div>
      <div className="ps-count">{i + 1} / {PHOTOS.length}</div>
      <button type="button" className="ps-arrow ps-prev" onClick={() => go(i - 1)} aria-label="Previous photo">‹</button>
      <button type="button" className="ps-arrow ps-next" onClick={() => go(i + 1)} aria-label="Next photo">›</button>
      <div className="ps-dots" aria-hidden="true">{PHOTOS.map((p, k) => <i key={p.src} className={k === i ? "on" : ""} />)}</div>
    </div>
  );
}

export default function PhotoshootBook() {
  const [info, setInfo] = useState<Info | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const [seats, setSeats] = useState<1 | 2>(1);
  const [slot, setSlot] = useState("");
  const [agree, setAgree] = useState(false);
  const [order, setOrder] = useState<Order | null>(null);
  const [done, setDone] = useState<{ when: string; seats: number } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data } = await supabaseBrowser().auth.getSession();
    setSignedIn(!!data.session);
    const r = await authFetch("/api/photoshoot");
    if (r.ok) setInfo(await r.json());
  }, []);
  useEffect(() => { load(); }, [load]);

  const finish = useCallback((o: Order) => {
    const s = SLOTS.find((x) => x.id === o.slotId);
    setDone({ when: s ? `${s.start} – ${s.end}` : o.slotId, seats: o.seats });
  }, []);

  useEffect(() => {
    if (!order || done) return;
    const t = setInterval(async () => {
      const r = await authFetch(`/api/orders/${order.id}`);
      if (r.ok && (await r.json()).status === "paid") finish(order);
    }, 4000);
    return () => clearInterval(t);
  }, [order, done, finish]);

  async function book() {
    setError("");
    if (!slot) { setError("Please pick a time slot."); return; }
    if (!agree) { setError("Please tick the box to confirm you understand there are no cancellations."); return; }
    setBusy(true);
    const r = await authFetch("/api/photoshoot", { method: "POST", body: JSON.stringify({ slot, seats }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setError(j.error ?? "Something went wrong. Please try again."); load(); return; }
    setOrder({ id: j.order.id, payUrl: j.payUrl ?? null, seats, slotId: slot, amount: j.order.amount });
  }
  async function simulate() {
    if (!order) return;
    setBusy(true);
    await authFetch(`/api/orders/${order.id}/simulate-pay`, { method: "POST" });
    finish(order);
    setBusy(false);
  }

  if (!info) return <p className="muted">Loading…</p>;

  // ---------- Done ----------
  if (done) {
    return (
      <div className="flow">
        <div className="flow-tick" aria-hidden="true">✓</div>
        <div className="eyebrow">You&apos;re booked</div>
        <h1 className="h1 h1-page">See you on set!</h1>
        <div className="flow-card">
          <div className="card-title">Saturday, 30 January 2027</div>
          <div className="muted">{done.when} · {done.seats} {done.seats === 1 ? "seat" : "seats"}</div>
        </div>
        <p className="flow-note">We sent you a confirmation. Please arrive 15 minutes early to warm up. If you are late your time gets cut and we use a timer.</p>
        <Link href="/" className="btn btn-outline">Back to home</Link>
      </div>
    );
  }

  // ---------- Payment ----------
  if (order) {
    const s = SLOTS.find((x) => x.id === order.slotId);
    return (
      <div className="flow" style={{ maxWidth: 520, margin: "0 auto" }}>
        <div className="eyebrow">Last step</div>
        <h1 className="h1 h1-page">Pay with QRIS</h1>
        <div className="flow-card center-col">
          <div className="flow-row"><div><div className="card-title">Light &amp; Dark Twist</div><div className="muted small">30 Jan · {s?.start} – {s?.end} · {order.seats} {order.seats === 1 ? "seat" : "seats"}</div></div><div className="price-sm">{formatIDR(order.amount)}</div></div>
          {order.payUrl ? (
            <>
              <a href={order.payUrl} target="_blank" rel="noopener noreferrer" className="btn btn-primary btn-block">Open QRIS payment</a>
              <div className="muted small center">A secure payment page opens in a new tab. Scan the QR with any banking or e-wallet app, then come back here. Your seats are held for 30 minutes and we confirm automatically once it is paid.</div>
            </>
          ) : (
            <>
              <div className="qr-box" role="img" aria-label="QR code placeholder" />
              <div className="muted small center">Scan with any banking or e-wallet app. We confirm automatically once it is paid.</div>
            </>
          )}
        </div>
        {SIMULATE && <button className="btn btn-dark btn-block" onClick={simulate} disabled={busy}>Simulate payment (testing only)</button>}
        <button className="text-link forgot" onClick={() => { setOrder(null); load(); }}>Pick a different slot</button>
      </div>
    );
  }

  const price = info.price;
  const total = price * seats;
  const left = (id: string) => info.left[id] ?? 0;
  const group = (b: "light" | "dark") => SLOTS.filter((s) => s.backdrop === b);

  return (
    <div className="ps">
      <div className="ps-hero">
        <Gallery />
        <div className="ps-head">
          <div className="eyebrow">Yoga photoshoot</div>
          <h1 className="h1 h1-page">Light <em>&amp;</em> Dark Twist</h1>
          <p className="lead">Saturday, 30 January 2027 · Plot Twist Studio, Lippo Karawaci</p>
          <div className="ps-prices">
            <div className={info.earlyBird ? "ps-price on" : "ps-price"}><span>Early bird · until 3 Jan</span><b>{formatIDR(EARLY_PRICE)}</b></div>
            <div className={!info.earlyBird ? "ps-price on" : "ps-price"}><span>Regular · from 4 Jan</span><b>{formatIDR(REGULAR_PRICE)}</b></div>
          </div>
          <p className="muted small">Per person, 30 minutes in front of the camera. Each slot is 60 minutes shared by 2 people, taking turns.</p>
          <ul className="ps-get">
            <li>30-minute photoshoot with Yedija Luhur from Bareform Studio</li>
            <li>5 edited photos + all your raw files</li>
            <li>A certified yoga teacher (RYS 200H) spotting you through every pose</li>
            <li>1 free Plot Twist class credit</li>
            <li>A special rate for your next shoot with Bareform Studio</li>
            <li>Jamu from Jamu Mbak Suni</li>
          </ul>
        </div>
      </div>

      {info.mine.length > 0 && (
        <div className="flow-card" style={{ margin: "8px 0 24px" }}>
          <div className="eyebrow">Your booking</div>
          {info.mine.map((m, i) => <div key={i}>30 Jan · {m.when} · {m.seats} {m.seats === 1 ? "seat" : "seats"} · {m.backdrop} backdrop</div>)}
        </div>
      )}

      {!info.open ? (
        <div className="flow-card"><div className="card-title">Bookings are closed</div><div className="muted">Thank you! Follow our Instagram for the next one.</div></div>
      ) : (
        <div className="flow" style={{ maxWidth: 720 }}>
          <h2 className="card-title">How many seats?</h2>
          <div className="ps-seats">
            {([1, 2] as const).map((n) => (
              <button type="button" key={n} className={seats === n ? "ps-seat on" : "ps-seat"} onClick={() => { setSeats(n); setSlot(""); }}>
                <b>{n} {n === 1 ? "seat" : "seats"}</b><span>{n === 1 ? "Just me" : "Me + a friend"}</span>
              </button>
            ))}
          </div>

          <h2 className="card-title" style={{ marginTop: 14 }}>Pick your slot</h2>
          <p className="muted small">The slot decides your backdrop. You can choose only 1 backdrop per session. There is a 10-minute break between slots.</p>
          {(["light", "dark"] as const).map((b) => (
            <div key={b}>
              <div className="ps-bd"><i className={b === "dark" ? "dk" : ""} /> {b === "light" ? "Light" : "Dark"} backdrop <span className="muted small">· {BACKDROP_HOURS[b]}</span></div>
              <div className="ps-slots">
                {group(b).map((s) => {
                  const n = left(s.id), full = n < seats;
                  return (
                    <button type="button" key={s.id} disabled={full} className={slot === s.id ? "ps-slot on" : "ps-slot"} onClick={() => setSlot(s.id)}>
                      <b>{s.start}</b>
                      <span>{n === 0 ? "Full" : n < seats ? "Not enough seats" : `${n} of ${SLOT_SEATS} left`}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          <div className="flow-card">
            <div className="card-title">Good to know</div>
            <ul className="ps-know">
              <li><b>No cancellation, refund or reschedule.</b></li>
              <li>Arrive 15 minutes early for warm ups.</li>
              <li>Running late? Your time gets cut, we use a timer.</li>
              <li>Hair &amp; makeup ready upon arrival. Bring your own outfit, any colour.</li>
              <li>Choose poses you are familiar with.</li>
            </ul>
            <label className="check"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /><span>I understand this booking can&apos;t be cancelled or refunded.</span></label>
          </div>

          {error && <p className="flow-error" role="alert">{error}</p>}
          <div className="ps-bar">
            <div><div className="muted small">Total{slot ? ` · ${slot}` : ""}</div><div className="price-sm">{formatIDR(total)}</div></div>
            {signedIn
              ? <button className="btn btn-primary" onClick={book} disabled={busy}>{busy ? "One moment…" : "Pay with QRIS"}</button>
              : <Link href="/login?mode=signup&next=/photoshoot" className="btn btn-primary">Log in to book</Link>}
          </div>
          {!signedIn && <p className="flow-note">You need a free Plot Twist account to book. It takes a minute, and you come right back here.</p>}
        </div>
      )}
    </div>
  );
}
