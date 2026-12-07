"use client";

import { useState } from "react";
import { authFetch, SESSION_EXPIRED } from "@/lib/supabase";
import type { TeacherRec } from "@/data/teachers";

// Shrinks the picture in the browser first (max 1200 px), so uploads are small and fast
async function shrink(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1200 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("resize"))), "image/jpeg", 0.85));
}

export function PhotoField({ photo, onChange, onError }: { photo: string; onChange: (url: string) => void; onError: (t: string) => void }) {
  const [busy, setBusy] = useState(false);
  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      const blob = await shrink(file);
      const r = await authFetch("/api/admin/upload", { method: "POST", headers: { "content-type": "image/jpeg" }, body: blob });
      const j = await r.json().catch(() => ({}));
      if (r.ok) onChange(j.url);
      else onError(r.status === 401 || r.status === 403 ? SESSION_EXPIRED : j.error ?? "Upload failed.");
    } catch {
      onError("Could not read that image. Try a JPG or PNG.");
    }
    setBusy(false);
  }
  return (
    <div className="photo-field">
      {photo ? <span className="photo-thumb" style={{ backgroundImage: `url(${photo})` }} /> : <span className="photo-thumb photo-empty">No photo</span>}
      <label className="btn btn-outline btn-sm">
        {busy ? "Uploading…" : photo ? "Change photo" : "Upload photo"}
        <input type="file" accept="image/*" hidden disabled={busy} onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      {photo && <button type="button" className="text-link small" onClick={() => onChange("")}>Remove photo</button>}
    </div>
  );
}


// The profile fields of one coach (shown on the website's teacher cards and profile page)
export function TeacherFields({ t, set, onError }: { t: TeacherRec; set: (fn: (x: TeacherRec) => void) => void; onError: (text: string) => void }) {
  return (
    <div className="teacher-edit-fields">
      <input className="admin-input" value={t.name} placeholder="Name" aria-label="Teacher name" onChange={(e) => set((x) => { x.name = e.target.value; })} />
      <div className="teacher-edit-two">
        <input className="admin-input" value={t.title ?? ""} placeholder="Certification, e.g. CYT 200H" aria-label="Certification" onChange={(e) => set((x) => { x.title = e.target.value; })} />
        <input className="admin-input" value={t.styles} placeholder="Styles, e.g. Vinyasa · Slow Flow" aria-label="Styles" onChange={(e) => set((x) => { x.styles = e.target.value; })} />
      </div>
      <textarea className="admin-input" value={t.bio} placeholder="Short bio (shown on the teacher cards)" aria-label="Short bio" rows={4} onChange={(e) => set((x) => { x.bio = e.target.value; })} />
      <input className="admin-input" value={t.quote ?? ""} placeholder="Teaching philosophy / quote" aria-label="Quote" onChange={(e) => set((x) => { x.quote = e.target.value; })} />
      <textarea className="admin-input" value={t.story ?? ""} placeholder="Their story, in their own words (optional)" aria-label="Story" rows={4} onChange={(e) => set((x) => { x.story = e.target.value; })} />
      <textarea className="admin-input" value={t.qualifications ?? ""} placeholder={"Qualifications, one per line\nCYT 200H, Dini Yoga School, 2026"} aria-label="Qualifications" rows={3} onChange={(e) => set((x) => { x.qualifications = e.target.value; })} />
      <PhotoField photo={t.photo ?? ""} onChange={(url) => set((x) => { x.photo = url; })} onError={onError} />
    </div>
  );
}
