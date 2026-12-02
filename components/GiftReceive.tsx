"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { authFetch, supabaseBrowser } from "@/lib/supabase";
import { AuthForm } from "@/components/BookingFlow";
import GiftCardArt from "@/components/GiftCardArt";
import { GIFT_STORAGE_KEY } from "@/data/giftcards";

type Gift = { code: string; toName: string; fromName: string; message: string; style: string; classes: number; packName: string; validity: string; expiresAt: string; state: "active" | "redeemed" | "expired" };
const fmt = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

export default function GiftReceive({ code }: { code: string }) {
  const [gift, setGift] = useState<Gift | null | undefined>(undefined);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [added, setAdded] = useState<{ classes: number; validity: string } | null>(null);

  useEffect(() => {
    fetch(`/api/gift/${encodeURIComponent(code)}`).then(async (r) => setGift(r.ok ? await r.json() : null)).catch(() => setGift(null));
    supabaseBrowser().auth.getSession().then(({ data }) => setSignedIn(!!data.session));
  }, [code]);

  // Remember the code while they sign up and confirm their email, so it is added by itself afterwards
  useEffect(() => {
    if (gift?.state === "active" && signedIn === false) {
      try { localStorage.setItem(GIFT_STORAGE_KEY, gift.code); } catch { /* storage blocked: they can type the code in My account */ }
    }
  }, [gift, signedIn]);

  const redeem = useCallback(async () => {
    setBusy(true); setError("");
    const r = await authFetch("/api/gift/redeem", { method: "POST", body: JSON.stringify({ code }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setError(j.error ?? "Could not add the gift card."); return; }
    try { localStorage.removeItem(GIFT_STORAGE_KEY); } catch { /* ignore */ }
    setAdded({ classes: j.classes, validity: j.validity });
  }, [code]);

  if (gift === undefined || signedIn === null) return <p className="muted">Loading…</p>;
  if (gift === null) return (
    <div className="flow"><h1 className="h1 h1-page">Gift card</h1>
      <p className="muted">We could not find this gift card. Please check the link, or message the studio on WhatsApp.</p>
      <Link href="/" className="text-link">Back to the home page</Link></div>
  );

  const nClasses = `${gift.classes} ${gift.classes === 1 ? "class" : "classes"}`;
  if (added) return (
    <div className="flow">
      <div className="eyebrow">Plot Twist</div>
      <h1 className="h1 h1-page">Welcome!</h1>
      <div className="gc-ok"><b>{nClasses.charAt(0).toUpperCase() + nClasses.slice(1)} {gift.classes === 1 ? "was" : "were"} added to your account.</b><br />Use {gift.classes === 1 ? "it" : "them"} {added.validity.replace("from purchase", "from today").replace("from your first booking", "after your first booking")}.</div>
      <div className="gc-actions"><Link href="/schedule" className="btn btn-primary">Book a class</Link><Link href="/account#packages" className="btn btn-outline">See my account</Link></div>
    </div>
  );

  return (
    <div className="flow">
      <div className="eyebrow">Plot Twist</div>
      <h1 className="h1 h1-page">{gift.fromName} sent you a gift</h1>
      <GiftCardArt style={gift.style} toName={gift.toName} classes={gift.classes} message={gift.message} code={gift.code} />
      {gift.state === "redeemed" && <p className="flow-note" style={{ marginTop: 16 }}>This gift card has already been added to an account.</p>}
      {gift.state === "expired" && <p className="flow-note" style={{ marginTop: 16 }}>This gift card expired on {fmt(gift.expiresAt)}. Please message the studio on WhatsApp and we will see what we can do.</p>}
      {gift.state === "active" && (
        <>
          <div className="gc-code-box">{gift.code}</div>
          {signedIn ? (
            <>
              {error && <p className="flow-error" role="alert">{error}</p>}
              <button className="btn btn-primary btn-block" onClick={redeem} disabled={busy}>{busy ? "Please wait…" : "Add to my account"}</button>
            </>
          ) : (
            <div className="flow-card">
              <div className="card-title">Your gift is saved for you</div>
              <p className="muted small">Create a free account to add it. If you already have one, choose Sign in. The gift is added by itself after you log in, even if you need to confirm your email first.</p>
              <AuthForm startMode="signup" onDone={() => { setSignedIn(true); redeem(); }} />
            </div>
          )}
          <p className="flow-note">Valid until {fmt(gift.expiresAt)}.</p>
        </>
      )}
    </div>
  );
}
