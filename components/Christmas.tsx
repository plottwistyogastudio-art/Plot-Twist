"use client";

import { useEffect, useRef } from "react";
import { xmasOn } from "@/lib/season";

// Medium density snowfall over the whole page, plus the Christmas favicon.
// Never blocks clicks, stays off for "reduce motion", and pauses while the tab is hidden.
export default function Christmas() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!xmasOn()) return;

    // Christmas favicon and home screen icon
    const swap = (sel: string, href: string) =>
      document.querySelectorAll<HTMLLinkElement>(sel).forEach((l) => {
        l.href = href;
      });
    swap('link[rel~="icon"][href*="favicon"]', "/xmas/favicon.ico");
    swap('link[rel~="icon"]:not([href*="favicon"])', "/xmas/icon.png");
    swap('link[rel="apple-touch-icon"]', "/xmas/apple-icon.png");

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let w = 0, h = 0, raf = 0, running = false;
    type Flake = { x: number; y: number; r: number; vy: number; vx: number; ph: number; sw: number; a: number };
    let flakes: Flake[] = [];
    const make = (rand: boolean): Flake => {
      const z = Math.random();
      return { x: Math.random() * w, y: rand ? Math.random() * h : -10, r: 1 + z * 3.2, vy: 0.35 + z * 1.1, vx: (Math.random() - 0.5) * 0.3, ph: Math.random() * 6.28, sw: 0.4 + Math.random() * 0.9, a: 0.55 + z * 0.4 };
    };
    const size = () => {
      w = window.innerWidth; h = window.innerHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.max(20, Math.min(Math.round((w * h) / 9000), 260));
      flakes = Array.from({ length: n }, () => make(true));
    };
    const tick = () => {
      ctx.clearRect(0, 0, w, h);
      ctx.shadowColor = "rgba(143,0,67,.45)";
      ctx.shadowBlur = 3;
      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        f.ph += 0.012; f.x += f.vx + Math.sin(f.ph) * f.sw * 0.35; f.y += f.vy;
        if (f.y > h + 10 || f.x < -12 || f.x > w + 12) { flakes[i] = make(false); continue; }
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.283);
        ctx.fillStyle = `rgba(255,255,255,${f.a})`; ctx.fill();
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
