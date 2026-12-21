"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { supabaseBrowser } from "@/lib/supabase";
import { formatIDR, trials } from "@/data/packages";
import { WELCOME_POINTS } from "@/data/points";
import { CIRCLE_URL } from "@/data/circle";
import { REFERRAL_DISCOUNT_PCT, REFERRAL_STORAGE_KEY, normaliseCode } from "@/data/referral";

const KEY = "pt_trial_popup";
const AGAIN_DAYS = 7;

// First visit: invite people who are not signed in to sign up for the trial prices. Shown again after a week if they did not sign up.
export default function TrialPopup() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [saved, setSaved] = useState(false);
  const skip = path.startsWith("/admin") || path.startsWith("/coach") || path.startsWith("/login") || path.startsWith("/reset-password");

  useEffect(() => {
    if (skip) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    (async () => {
      let last = 0;
      try { last = Number(localStorage.getItem(KEY) ?? 0); } catch { /* ignore */ }
      if (last && Date.now() - last < AGAIN_DAYS * 86400_000) return;
      const { data } = await supabaseBrowser().auth.getSession();
      if (data.session) return;
      timer = setTimeout(() => setOpen(true), 1500);
    })().catch(() => {});
    return () => clearTimeout(timer);
  }, [skip]);

  function close() {
    setOpen(false);
    try { localStorage.setItem(KEY, String(Date.now())); } catch { /* ignore */ }
  }
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open]);

  // The code is remembered in this browser and applied automatically once the person has signed up
  function saveCode() {
    const c = normaliseCode(code).slice(0, 20);
    if (!c) return;
    try { localStorage.setItem(REFERRAL_STORAGE_KEY, c); } catch { /* ignore */ }
    setSaved(true);
  }

  if (!open || skip) return null;
  return (
    <div className="trial-overlay" onClick={close}>
      <div className="trial-modal" role="dialog" aria-modal="true" aria-labelledby="trial-title" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="trial-x" onClick={close} aria-label="Close">✕</button>
        <span className="trial-tag">WELCOME GIFT</span>
        <h2 id="trial-title" className="trial-h">Try Plot Twist for <em>less</em></h2>
        <p className="muted">Sign up free and unlock trial prices that are only for new members.</p>
        <div className="trial-opts">
          {trials.map((p) => (
            <div key={p.id} className={`trial-opt ${p.featured ? "is-hot" : ""}`}>
              <div className="muted small">{p.classes} {p.classes === 1 ? "class" : "classes"}</div>
              <div className="trial-price">{formatIDR(p.price)}</div>
              {p.regularPrice && <s className="muted small">{formatIDR(p.regularPrice)}</s>}
            </div>
          ))}
        </div>
        <p className="trial-pts">+ {WELCOME_POINTS} welcome points the moment you sign up</p>
        <Link href="/login?mode=signup&next=%2Fbook" className="btn btn-primary btn-block" onClick={close}>Sign up to unlock</Link>
        <button type="button" className="trial-later" onClick={close}>Maybe later</button>
        <div className="muted small">New members only · one trial per person</div>
        <div className="circle-strip trial-circle-strip">
          <img src="/brand/twisty-round.png" alt="" />
          <div className="circle-txt"><b>Plot Twist Circle is open</b><span>Our WhatsApp community for Twisties</span></div>
          <a className="circle-join" href={CIRCLE_URL} target="_blank" rel="noopener noreferrer">Join</a>
        </div>
        <details className="trial-ref">
          <summary>Want another {REFERRAL_DISCOUNT_PCT}% off? Have a referral code?</summary>
          <div className="trial-ref-row">
            <input aria-label="Referral code" placeholder="PLOT-XXXXX" value={code} onChange={(e) => { setCode(e.target.value); setSaved(false); }} />
            <button type="button" className="btn btn-outline btn-sm" onClick={saveCode}>Save</button>
          </div>
          {saved && <p className="muted small" role="status">Saved. We&apos;ll apply it once you&apos;ve signed up.</p>}
        </details>
      </div>
    </div>
  );
}
