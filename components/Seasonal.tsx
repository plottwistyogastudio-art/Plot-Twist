"use client";

import { useEffect, useRef } from "react";
import { seasonTheme } from "@/lib/season";

// Snow at Christmas, confetti at New Year (whole page, medium amount), plus the matching favicon.
// Never blocks clicks, stays off for "reduce motion", and pauses while the tab is hidden.
export default function Seasonal() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const theme = seasonTheme();
    if (!theme) return;
    const dir = theme === "xmas" ? "/xmas" : "/newyear";

    // Favicon and home screen icon
    const swap = (sel: string, href: string) =>
      document.querySelectorAll<HTMLLinkElement>(sel).forEach((l) => { l.href = href; });
    swap('link[rel~="icon"][href*="favicon"]', `${dir}/favicon.ico`);
    swap('link[rel~="icon"]:not([href*="favicon"])', `${dir}/icon.png`);
    swap('link[rel="apple-touch-icon"]', `${dir}/apple-icon.png`);

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const COLORS = ["#f2056f", "#f5b82e", "#0f5a3d", "#ffffff", "#ff9bc8"];
    let w = 0, h = 0, raf = 0, running = false;
    type P = { x: number; y: number; r: number; s: number; vy: number; vx: number; ph: number; sw: number; a: number; rot: number; vr: number; c: string };
    let ps: P[] = [];
    const make = (rand: boolean): P => {
      const z = Math.random();
      return {
        x: Math.random() * w, y: rand ? Math.random() * h : -12,
        r: 1 + z * 3.2, s: 5 + Math.random() * 7, vy: theme === "xmas" ? 0.35 + z * 1.1 : 0.8 + Math.random() * 1.6,
        vx: (Math.random() - 0.5) * 0.3, ph: Math.random() * 6.28, sw: 0.4 + Math.random() * 0.9, a: 0.55 + z * 0.4,
        rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.12, c: COLORS[Math.floor(Math.random() * COLORS.length)],
      };
    };
    const size = () => {
      w = window.innerWidth; h = window.innerHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = theme === "xmas" ? Math.max(20, Math.min(Math.round((w * h) / 9000), 260)) : Math.max(30, Math.min(Math.round((w * h) / 14000), 110));
      ps = Array.from({ length: n }, () => make(true));
    };
    const tick = () => {
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < ps.length; i++) {
        const p = ps[i];
        p.ph += 0.012; p.x += p.vx + Math.sin(p.ph) * p.sw * 0.35; p.y += p.vy; p.rot += p.vr;
        if (p.y > h + 14 || p.x < -14 || p.x > w + 14) { ps[i] = make(false); continue; }
        if (theme === "xmas") {
          ctx.shadowColor = "rgba(143,0,67,.45)"; ctx.shadowBlur = 3;
          ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.283); ctx.fillStyle = `rgba(255,255,255,${p.a})`; ctx.fill();
        } else {
          ctx.shadowBlur = 0;
          ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore();
        }
      }
      raf = requestAnimationFrame(tick);
    };
    const start = () => { if (running) return; running = true; size(); tick(); };
    const stop = () => { running = false; cancelAnimationFrame(raf); ctx.clearRect(0, 0, w, h); };
    const onVis = () => (document.hidden ? stop() : start());
    const onResize = () => { if (running) size(); };
    start();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("resize", onResize);
    return () => { stop(); document.removeEventListener("visibilitychange", onVis); window.removeEventListener("resize", onResize); };
  }, []);

  return <canvas ref={ref} className="snow" aria-hidden="true" />;
}
