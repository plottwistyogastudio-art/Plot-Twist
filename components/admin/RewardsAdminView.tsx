"use client";
import { useCallback, useEffect, useState } from "react";
import { authFetch } from "@/lib/supabase";

type Reward = {
  id: string; title: string; desc: string; kind: "credit" | "discount" | "merch"; points: number;
  credits?: number; discountPct?: number; validDays?: number; stock: number | null; active: boolean; redeemed?: number;
  minTier?: "gold" | "platinum"; maxPerYear?: number; repeatable?: boolean; image?: string;
};
type Row = { id: string; delta: number; kind: string; reward_title: string | null; status: string; note: string | null; admin_email: string | null; created_at: string; name: string; whatsapp: string | null };

const KIND = { credit: "Free class credit", discount: "Discount code", merch: "Merch (hand over)" };
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "reward";
const fmt = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

export default function RewardsAdminView() {
  const [rewards, setRewards] = useState<Reward[] | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [msg, setMsg] = useState("");
  const [dirty, setDirty] = useState(false);
  const [adj, setAdj] = useState({ email: "", delta: "", note: "" });

  const load = useCallback(async () => {
    const r = await authFetch("/api/admin/rewards");
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg(j.error ?? "Could not load."); setRewards([]); return; }
    setRewards(j.rewards); setRows(j.ledger); setDirty(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function post(body: object, ok: string) {
    const r = await authFetch("/api/admin/rewards", { method: "POST", body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    setMsg(r.ok ? ok : j.error ?? "Something went wrong.");
    if (r.ok) load();
    return r.ok;
  }

  const edit = (i: number, patch: Partial<Reward>) => { setRewards((l) => l!.map((r, k) => (k === i ? { ...r, ...patch } : r))); setDirty(true); };
  const add = () => {
    setRewards((l) => [...(l ?? []), { id: `new-${Date.now().toString(36)}`, title: "", desc: "", kind: "merch", points: 100, stock: null, active: true }]);
    setDirty(true);
  };
  const remove = (i: number) => { setRewards((l) => l!.filter((_, k) => k !== i)); setDirty(true); };
  const save = () => post({ action: "save", rewards: rewards!.map((r) => ({ ...r, id: r.id.startsWith("new-") ? slug(r.title) + "-" + r.id.slice(4, 7) : r.id })) }, "Rewards saved.");

  const pending = rows.filter((r) => r.kind === "redeem" && r.status === "pending");

  return (
    <>
      <div className="admin-head">
        <h1 className="admin-title">Rewards</h1>
        <div className="admin-actions">
          <button className="btn btn-outline btn-sm" onClick={add}>Add reward</button>
          <button className="btn btn-primary btn-sm" onClick={save} disabled={!dirty}>Save changes</button>
        </div>
      </div>
      {msg && <p className="flow-note" role="status">{msg}</p>}
      <p className="muted small">Members trade their points for these. Free class adds a credit by itself, a discount creates a one-time code by itself, merch waits below until you hand it over.</p>

      {rewards === null && <p className="muted">Loading…</p>}
      {rewards?.map((r, i) => (
        <div key={r.id} className="admin-panel promo-form">
          <div className="promo-grid">
            <label>Name<input className="admin-input" value={r.title} onChange={(e) => edit(i, { title: e.target.value })} placeholder="Plot Twist tote" /></label>
            <label>Type
              <select className="admin-input" value={r.kind} onChange={(e) => edit(i, { kind: e.target.value as Reward["kind"] })}>
                {Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label>Points needed<input className="admin-input" inputMode="numeric" value={r.points} onChange={(e) => edit(i, { points: Number(e.target.value.replace(/\D/g, "")) })} /></label>
            {r.kind === "credit" && <label>Credits given<input className="admin-input" inputMode="numeric" value={r.credits ?? 1} onChange={(e) => edit(i, { credits: Number(e.target.value.replace(/\D/g, "")) })} /></label>}
            {r.kind === "discount" && <label>Percent off<input className="admin-input" inputMode="numeric" value={r.discountPct ?? 10} onChange={(e) => edit(i, { discountPct: Number(e.target.value.replace(/\D/g, "")) })} /></label>}
            {r.kind !== "merch" && <label>Valid for (days)<input className="admin-input" inputMode="numeric" value={r.validDays ?? 30} onChange={(e) => edit(i, { validDays: Number(e.target.value.replace(/\D/g, "")) })} /></label>}
            <label>Total available<input className="admin-input" inputMode="numeric" placeholder="Unlimited" value={r.stock ?? ""} onChange={(e) => edit(i, { stock: e.target.value === "" ? null : Number(e.target.value.replace(/\D/g, "")) })} /></label>
            <label>Who can trade
              <select className="admin-input" value={r.minTier ?? ""} onChange={(e) => edit(i, { minTier: (e.target.value || undefined) as Reward["minTier"] })}>
                <option value="">Everyone</option><option value="gold">Goddess and Lotus</option><option value="platinum">Lotus only</option>
              </select>
            </label>
            <label>Picture (merch)<input className="admin-input" value={r.image ?? ""} onChange={(e) => edit(i, { image: e.target.value })} placeholder="/rewards/tee-bend.jpg" /></label>
            <label>Can a member choose it again?
              <select className="admin-input" value={r.repeatable ? "yes" : "no"} onChange={(e) => edit(i, { repeatable: e.target.value === "yes" })}>
                <option value="no">No, once per member</option><option value="yes">Yes, again and again</option>
              </select>
            </label>
            {r.repeatable && <label>Max per member per year<input className="admin-input" inputMode="numeric" placeholder="No limit" value={r.maxPerYear ?? ""} onChange={(e) => edit(i, { maxPerYear: e.target.value === "" ? undefined : Number(e.target.value.replace(/\D/g, "")) })} /></label>}
            <label>Short description<input className="admin-input" value={r.desc} onChange={(e) => edit(i, { desc: e.target.value })} placeholder="Pick it up at the studio" /></label>
          </div>
          <div className="admin-between">
            <label className="promo-check"><input type="checkbox" checked={r.active} onChange={(e) => edit(i, { active: e.target.checked })} /> Shown to members</label>
            <span className="muted small">{r.redeemed ?? 0} traded{r.stock !== null ? ` · ${Math.max(0, r.stock - (r.redeemed ?? 0))} left` : ""}</span>
            <button className="btn btn-outline btn-sm" onClick={() => { if (window.confirm(`Remove "${r.title || "this reward"}" from the list? Past trades stay in the history.`)) remove(i); }}>Remove</button>
          </div>
        </div>
      ))}

      <h2 className="h3">To hand over</h2>
      {pending.length === 0 && <p className="muted">Nothing waiting.</p>}
      {pending.map((r) => (
        <div key={r.id} className="admin-panel">
          <div className="admin-between">
            <span><b>{r.reward_title}</b> · {r.name}{r.whatsapp ? ` · ${r.whatsapp}` : ""} <span className="muted small">· {fmt(r.created_at)}</span></span>
            <button className="btn btn-primary btn-sm" onClick={() => post({ action: "handed", id: r.id }, "Marked as handed over.")}>Mark handed over</button>
          </div>
        </div>
      ))}

      <h2 className="h3">Add or remove points by hand</h2>
      <div className="admin-panel">
        <div className="fin-form">
          <label>Member email<input className="admin-input" type="email" value={adj.email} onChange={(e) => setAdj({ ...adj, email: e.target.value })} /></label>
          <label>Points (use - to take away)<input className="admin-input" inputMode="numeric" value={adj.delta} onChange={(e) => setAdj({ ...adj, delta: e.target.value.replace(/[^\d-]/g, "") })} /></label>
          <label className="fin-note">Reason<input className="admin-input" value={adj.note} onChange={(e) => setAdj({ ...adj, note: e.target.value })} placeholder="Thank you for helping at the event" /></label>
          <button className="btn btn-primary btn-sm" onClick={async () => { if (await post({ action: "adjust", ...adj }, "Points updated.")) setAdj({ email: "", delta: "", note: "" }); }}>Save</button>
        </div>
      </div>

      <h2 className="h3">Latest activity</h2>
      {rows.length === 0 && <p className="muted">No trades yet.</p>}
      {rows.map((r) => (
        <div key={r.id} className="admin-panel">
          <div className="admin-between">
            <span><b>{r.name}</b> · {r.kind === "redeem" ? `traded for ${r.reward_title}` : `adjusted: ${r.note}`}{r.kind === "redeem" && r.note ? ` · code ${r.note}` : ""}</span>
            <span className="muted small">{r.delta > 0 ? "+" : ""}{r.delta} pts · {fmt(r.created_at)}{r.status === "pending" ? " · waiting" : r.status === "handed" ? " · handed over" : ""}</span>
          </div>
        </div>
      ))}
    </>
  );
}
