"use client";

import { useCallback, useEffect, useState } from "react";
import { authFetch, supabaseBrowser } from "@/lib/supabase";
import { AuthForm } from "@/components/BookingFlow";
import GiftCardArt from "@/components/GiftCardArt";
import { formatIDR, packages } from "@/data/packages";
import { GIFT_MESSAGE_MAX, GIFT_NAME_MAX, GIFT_PACKAGE_IDS, GIFT_STYLES, GIFT_VALID_MONTHS, styleAvailable, type GiftStyle } from "@/data/giftcards";

const SIMULATE = process.env.NEXT_PUBLIC_PAYMENT_MODE === "simulate";
const gifts = packages.filter((p) => GIFT_PACKAGE_IDS.includes(p.id));
const todayJ = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);

type Done = { code: string; link: string; toName: string; delivery: string; deliverOn: string };

export default function GiftBuy() {
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [name, setName] = useState("");
  const [pkgId, setPkgId] = useState(gifts.find((p) => p.id === "pack-5")?.id ?? gifts[0].id);
  const [style, setStyle] = useState<GiftStyle>("green");
  const [now, setNow] = useState<Date | null>(null);
  const [toName, setToName] = useState("");
  const [fromName, setFromName] = useState("");
  const [message, setMessage] = useState("");
  const [delivery, setDelivery] = useState<"email" | "link" | "date">("email");
  const [email, setEmail] = useState("");
  const [deliverOn, setDeliverOn] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [order, setOrder] = useState<{ id: string; cardId: string; payUrl: string | null; toName: string; delivery: string; deliverOn: string } | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [copied, setCopied] = useState("");

  const load = useCallback(async () => {
    const { data } = await supabaseBrowser().auth.getSession();
    setSignedIn(!!data.session);
    if (data.session) {
      const r = await authFetch("/api/me");
      if (r.ok) { const m = await r.json(); setFromName((v) => v || String(m.profile?.full_name ?? "").split(" ")[0].slice(0, GIFT_NAME_MAX)); }
    }
    setReady(true);
  }, []);
  useEffect(() => { load(); setNow(new Date()); }, [load]);

  const pkg = gifts.find((p) => p.id === pkgId)!;
  // Seasonal designs only show while they are on sale (see lib/season.ts); the server checks again
  const styles = GIFT_STYLES.filter((s) => !s.season || (now !== null && styleAvailable(s.id, now)));
  const shownStyle: GiftStyle = styles.some((s) => s.id === style) ? style : "green";

  // After paying: fetch the card's code and link
  const finish = useCallback(async (cardId: string, o: { toName: string; delivery: string; deliverOn: string }) => {
    const r = await authFetch("/api/gifts");
    if (!r.ok) return;
    const g = (await r.json()).gifts.find((x: { id: string }) => x.id === cardId);
    if (g) setDone({ code: g.code, link: g.link, toName: o.toName, delivery: o.delivery, deliverOn: o.deliverOn });
  }, []);

  useEffect(() => {
    if (!order || done) return;
    const t = setInterval(async () => {
      const r = await authFetch(`/api/orders/${order.id}`);
      if (r.ok && (await r.json()).status === "paid") finish(order.cardId, order);
    }, 4000);
    return () => clearInterval(t);
  }, [order, done, finish]);

  async function pay() {
    setError("");
    if (!toName.trim() || !fromName.trim()) { setError("Please fill in both names."); return; }
    if (delivery !== "link" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError("Please enter a valid email for the receiver."); return; }
    if (delivery === "date" && (!deliverOn || deliverOn < todayJ())) { setError("Please pick a date that is today or later."); return; }
    setBusy(true);
    const r = await authFetch("/api/gift", { method: "POST", body: JSON.stringify({ packageId: pkgId, toName, fromName, message, style: shownStyle, delivery, recipientEmail: email, deliverOn }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setError(j.error ?? "Could not start the payment."); return; }
    setOrder({ id: j.order.id, cardId: j.cardId, payUrl: j.payUrl ?? null, toName: toName.trim(), delivery, deliverOn });
  }

  async function simulate() {
    if (!order) return;
    setBusy(true);
    await authFetch(`/api/orders/${order.id}/simulate-pay`, { method: "POST" });
    await finish(order.cardId, order);
    setBusy(false);
  }

  function reset() { setOrder(null); setDone(null); setToName(""); setMessage(""); setEmail(""); setDeliverOn(""); setError(""); }
  async function copy(what: string, text: string) {
    try { await navigator.clipboard.writeText(text); setCopied(what); setTimeout(() => setCopied(""), 2000); } catch { /* ignore */ }
  }

  if (!ready) return <p className="muted">Loading…</p>;

  // ---------- Done ----------
  if (done) {
    const share = `https://wa.me/?text=${encodeURIComponent(`Hi ${done.toName}, I got you a Plot Twist gift! Add it here: ${done.link}`)}`;
    return (
      <div className="flow">
        <div className="eyebrow">Gift sent</div>
        <h1 className="h1 h1-page">Thank you!</h1>
        <div className="gc-ok">
          {done.delivery === "link" ? `Your gift for ${done.toName} is ready. Send them the link below.`
            : done.delivery === "date" ? `We will email ${done.toName} on ${done.deliverOn}. You can also share the link yourself.`
            : `We emailed ${done.toName}. You can also share the link yourself.`}
        </div>
        <div className="gc-code-box">{done.code}</div>
        <div className="gc-actions">
          <button className="btn btn-primary" onClick={() => copy("link", done.link)}>{copied === "link" ? "Copied" : "Copy link"}</button>
          <a className="btn btn-outline" href={share} target="_blank" rel="noopener noreferrer">Share on WhatsApp</a>
          <button className="btn btn-outline" onClick={reset}>Send another gift</button>
        </div>
        <p className="flow-note">We also emailed you a receipt with the link. You can see every gift you sent under My account, Packages.</p>
      </div>
    );
  }

  // ---------- Payment ----------
  if (order) {
    return (
      <div className="flow">
        <div className="eyebrow">Last step</div>
        <h1 className="h1 h1-page">Pay with QRIS</h1>
        <div className="flow-card center-col">
          <div className="flow-row"><div><div className="card-title">Gift for {order.toName}</div><div className="muted small">{pkg.name}</div></div><div className="price-sm">{formatIDR(pkg.price)}</div></div>
          {order.payUrl ? (
            <>
              <a href={order.payUrl} target="_blank" rel="noopener noreferrer" className="btn btn-primary btn-block">Open QRIS payment</a>
              <div className="muted small center">A secure payment page opens in a new tab. Scan the QR with any banking or e-wallet app, then come back here. We confirm automatically once it is paid.</div>
            </>
          ) : (
            <>
              <div className="qr-box" role="img" aria-label="QR code placeholder" />
              <div className="muted small center">Scan with any banking or e-wallet app. We confirm automatically once it is paid.</div>
            </>
          )}
        </div>
        {SIMULATE && <button className="btn btn-dark btn-block" onClick={simulate} disabled={busy}>Simulate payment (testing only)</button>}
        {error && <p className="flow-error" role="alert">{error}</p>}
      </div>
    );
  }

  // ---------- Form ----------
  return (
    <div>
      <div className="eyebrow">Gift cards</div>
      <h1 className="h1 h1-page">Give someone a <em>plot twist</em></h1>
      <p className="muted" style={{ margin: "0 0 26px", maxWidth: 560 }}>Pick a class pack, add a few words, and we send a card they can use in their own account.</p>
      <div className="gc-grid">
        <div>
          <div className="gc-step"><h3><span>1</span>Choose a gift</h3>
            <div className="gc-opts">
              {gifts.map((p) => (
                <button key={p.id} type="button" className="gc-opt" aria-pressed={p.id === pkgId} onClick={() => setPkgId(p.id)}>
                  <span className="gc-opt-t">{p.name}</span><span className="gc-opt-p">{formatIDR(p.price)}</span>
                  <small>{p.classes} {p.classes === 1 ? "class" : "classes"} · valid {p.validity.replace("from your first booking", "after the first booking").replace("from purchase", "after adding it")}</small>
                </button>
              ))}
            </div></div>
          <div className="gc-step"><h3><span>2</span>Pick a card</h3>
            <div className="gc-sws" style={{ gridTemplateColumns: `repeat(${Math.min(3, styles.length)}, minmax(0, 1fr))` }}>
              {styles.map((s) => (
                <button key={s.id} type="button" className="gc-sw" aria-pressed={s.id === shownStyle} onClick={() => setStyle(s.id)}>
                  <div className={`gc-th ${s.id}`}>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={s.id === "xmas" ? "/xmas/twisty.png" : s.id.startsWith("ny-") ? "/newyear/twisty.png" : "/brand/twisty.png"} alt="" /></div>
                  {s.label}{s.note && <small>{s.note}</small>}
                </button>
              ))}
            </div></div>
          <div className="gc-step"><h3><span>3</span>Make it personal</h3>
            <div className="gc-two">
              <label className="field">To<input value={toName} maxLength={GIFT_NAME_MAX} onChange={(e) => setToName(e.target.value)} placeholder="Their name" /></label>
              <label className="field">From<input value={fromName} maxLength={GIFT_NAME_MAX} onChange={(e) => setFromName(e.target.value)} placeholder="Your name" /></label>
            </div>
            <label className="field" style={{ marginTop: 12 }}>Message (optional)
              <textarea className="gc-area" maxLength={GIFT_MESSAGE_MAX} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Happy birthday! Go stretch, you deserve it." />
            </label>
            <div className="gc-cnt">{message.length}/{GIFT_MESSAGE_MAX}</div></div>
          <div className="gc-step"><h3><span>4</span>How should it arrive?</h3>
            <div className="gc-chips">
              <button type="button" className="gc-chip" aria-pressed={delivery === "email"} onClick={() => setDelivery("email")}>Email it to them</button>
              <button type="button" className="gc-chip" aria-pressed={delivery === "link"} onClick={() => setDelivery("link")}>Give me a link (WhatsApp)</button>
              <button type="button" className="gc-chip" aria-pressed={delivery === "date"} onClick={() => setDelivery("date")}>Send on a date</button>
            </div>
            {delivery === "link"
              ? <p className="muted small">After paying you get a private link, ready to send on WhatsApp.</p>
              : <label className="field">Their email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@email.com" /></label>}
            {delivery === "date" && <label className="field" style={{ marginTop: 12 }}>Send on<input type="date" min={todayJ()} value={deliverOn} onChange={(e) => setDeliverOn(e.target.value)} /></label>}
          </div>

          {!signedIn ? (
            <div className="flow-card"><div className="card-title">One more thing: sign in to pay</div>
              <p className="muted small">You need an account so you can see your gifts later. It takes a minute.</p>
              <AuthForm onDone={load} /></div>
          ) : (
            <>
              <div className="gc-total"><span className="muted">Total</span><b>{formatIDR(pkg.price)}</b></div>
              {error && <p className="flow-error" role="alert">{error}</p>}
              <button className="btn btn-primary btn-block" onClick={pay} disabled={busy}>{busy ? "Please wait…" : "Pay with QRIS"}</button>
            </>
          )}
          <div className="gc-rules"><b>Good to know</b><ul>
            <li>Gift cards use our regular package prices. Promos and codes do not apply.</li>
            <li>The card must be added to an account within {GIFT_VALID_MONTHS} months of buying it. After that, the classes follow the pack&apos;s normal validity.</li>
            <li>No refunds and no cash value.</li>
            <li>You earn member points on the purchase. The person receiving it does not earn points from the card.</li>
            <li>Want to give more than one? Just send another gift when you are done.</li></ul></div>
        </div>
        <div className="gc-sticky">
          <div className="eyebrow" style={{ marginBottom: 8 }}>Live preview</div>
          <GiftCardArt style={shownStyle} toName={toName.trim() || "Dinda"} classes={pkg.classes} message={message} code="TWIST-XXXX-XXXX" />
          <p className="muted small" style={{ marginTop: 10 }}>The code shown is just an example. Each card gets its own.</p>
        </div>
      </div>
    </div>
  );
}
