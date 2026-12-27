"use client";

import { useEffect, useState } from "react";
import { authFetch } from "@/lib/supabase";
import { formatIDR } from "@/data/packages";
import { SLOT_SEATS } from "@/data/photoshoot";

type Person = { name: string; whatsapp: string; seats: number; amount: number };
type SlotRow = { id: string; start: string; end: string; backdrop: string; people: Person[] };

export default function PhotoshootAdminView() {
  const [d, setD] = useState<{ slots: SlotRow[]; seats: number; income: number } | null>(null);
  useEffect(() => { (async () => { const r = await authFetch("/api/admin/photoshoot"); if (r.ok) setD(await r.json()); })(); }, []);
  if (!d) return <p className="muted">Loading…</p>;
  return (
    <div>
      <h1 className="h1 h1-page">Photoshoot · Sat 30 Jan</h1>
      <p className="muted">{d.seats} seats paid · {formatIDR(d.income)}</p>
      <div style={{ display: "grid", gap: 12, marginTop: 20 }}>
        {d.slots.map((s) => {
          const used = s.people.reduce((n, p) => n + p.seats, 0);
          return (
            <div className="card" key={s.id}>
              <div className="card-title">{s.start} – {s.end} <span className="muted small">· {s.backdrop} backdrop · {used}/{SLOT_SEATS} seats</span></div>
              {s.people.length === 0 ? <div className="muted small">No one yet</div> : s.people.map((p, i) => (
                <div key={i} className="small">{p.name} · {p.seats} {p.seats === 1 ? "seat" : "seats"} · {formatIDR(p.amount)}{p.whatsapp ? ` · ${p.whatsapp}` : ""}</div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
