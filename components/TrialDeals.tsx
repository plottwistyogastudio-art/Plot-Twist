"use client";
import { useEffect, useState } from "react";
import { supabaseBrowser, authFetch } from "@/lib/supabase";
import { formatIDR, perClass, trials } from "@/data/packages";

// Trial prices: logged out sees "Sign up to unlock", a new member can buy, everyone else sees nothing
export default function TrialDeals({ compact = false }: { compact?: boolean }) {
  const [state, setState] = useState<"loading" | "out" | "new" | "no">("loading");
  useEffect(() => {
    (async () => {
      const { data } = await supabaseBrowser().auth.getSession();
      if (!data.session) return setState("out");
      const r = await authFetch("/api/me");
      const j = r.ok ? await r.json() : null;
      setState(j?.trialEligible ? "new" : "no");
    })().catch(() => setState("no"));
  }, []);
  if (state === "loading" || state === "no") return null;
  return (
    <div className="deal">
      <div className="eyebrow">New members only</div>
      <h2 className="h2 deal-title">Trial prices</h2>
      <p className="muted deal-text">New here? Try Plot Twist for less. One trial per person, for members who have not bought a package yet.</p>
      <div className="grid grid-2 deal-grid">
        {trials.map((p) => (
          <div key={p.id} className={`card package-card ${p.featured ? "is-featured" : ""}`}>
            <div className="eyebrow">{p.tag}</div>
            <h3 className="card-title">{p.name}</h3>
            <p className="muted grow">{p.desc}</p>
            <div className="price">{formatIDR(p.price)}</div>
            {p.regularPrice && <div className="muted small">Regular <s>{formatIDR(p.regularPrice)}</s></div>}
            {p.classes > 1 && <div className="muted small">{formatIDR(perClass(p))} per class</div>}
            {!compact && <div className="muted small">Valid for {p.validity}</div>}
            {state === "out"
              ? <a href={`/login?mode=signup&next=${encodeURIComponent(`/book?package=${p.id}`)}`} className="btn btn-dark btn-block">Sign up to unlock</a>
              : <a href={`/book?package=${p.id}`} className="btn btn-dark btn-block">Buy {p.name}</a>}
          </div>
        ))}
      </div>
    </div>
  );
}
