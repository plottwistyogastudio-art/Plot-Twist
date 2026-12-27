"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { EARLY_PRICE, REGULAR_PRICE } from "@/data/photoshoot";

const PHOTOS = [
  { src: "/home/studio-4.jpg", alt: "Two students reaching up in a side stretch by the window", pos: "50% 40%" },
  { src: "/home/studio-1.jpg", alt: "A class in side angle in front of the Plot Twist mirror", pos: "50% 55%" },
  { src: "/home/studio-3.jpg", alt: "Hands pressing into Plot Twist mats", pos: "50% 60%" },
  { src: "/home/studio-2.jpg", alt: "Students sitting in meditation", pos: "50% 50%" },
  { src: "/home/studio-5.jpg", alt: "A class resting in savasana", pos: "50% 55%" },
];

// Photo slideshow behind the homepage headline. Swipe, arrows or auto-advance.
export default function HomeSlider({ promo = false, early = true }: { promo?: boolean; early?: boolean }) {
  const total = PHOTOS.length + (promo ? 1 : 0);
  const track = useRef<HTMLDivElement>(null);
  const [idx, setIdx] = useState(0);
  const idxRef = useRef(0);
  const paused = useRef(false);

  const go = useCallback((i: number) => {
    const el = track.current;
    if (!el) return;
    const n = (i + total) % total;
    idxRef.current = n;
    setIdx(n);
    el.scrollTo({ left: n * el.clientWidth, behavior: "smooth" });
  }, []);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => { if (!paused.current) go(idxRef.current + 1); }, 5000);
    return () => clearInterval(t);
  }, [go]);

  // While the photoshoot slide is showing, the headline text steps aside (see .home-hero[data-promo] in globals.css)
  useEffect(() => {
    track.current?.closest(".home-hero")?.setAttribute("data-promo", promo && idx === 0 ? "1" : "0");
  }, [idx, promo]);

  function onScroll() {
    const el = track.current;
    if (!el) return;
    const n = Math.round(el.scrollLeft / el.clientWidth);
    if (n !== idxRef.current && n >= 0 && n < total) { idxRef.current = n; setIdx(n); }
  }

  return (
    <div
      className="hs"
      onMouseEnter={() => (paused.current = true)}
      onMouseLeave={() => (paused.current = false)}
      onTouchStart={() => (paused.current = true)}
      onTouchEnd={() => (paused.current = false)}
    >
      <div className="hs-track" ref={track} onScroll={onScroll}>
        {promo && (
          <div className="hs-slide hs-promo">
            <Link href="/photoshoot" className="hsp" aria-label="Light and Dark Twist photoshoot, pick your slot">
              <div className="hsp-copy">
                <div className="hsp-eyebrow">Yoga photoshoot</div>
                <div className="hsp-title">Light <i>&amp;</i> Dark Twist</div>
                <div className="hsp-date">Sat, 30 Jan 2027 · Plot Twist Studio</div>
                <div className="hsp-price">{early ? <>Early bird <b>{Math.round(EARLY_PRICE / 1000)}K</b> until 3 Jan · then {Math.round(REGULAR_PRICE / 1000)}K</> : <><b>{Math.round(REGULAR_PRICE / 1000)}K</b></>} <span>/ person · 30 min</span></div>
                <span className="hsp-btn">Pick your slot</span>
              </div>
              <div className="hsp-arches">
                <div className="hsp-arch">{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/photoshoot/arm.jpg" alt="" style={{ objectPosition: "18% 55%" }} /><span>Light backdrop</span></div>
                <div className="hsp-arch dk">{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/photoshoot/black.jpg" alt="" style={{ objectPosition: "62% 50%" }} /><span>Dark backdrop</span></div>
              </div>
            </Link>
          </div>
        )}
        {PHOTOS.map((p, i) => (
          <div className="hs-slide" key={p.src}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.src} alt={p.alt} style={{ objectPosition: p.pos }} loading={i === 0 && !promo ? "eager" : "lazy"} />
          </div>
        ))}
      </div>
      <div className="hs-shade" aria-hidden="true" />
      <div className="hs-ui">
        <div className="hs-count">0{idx + 1} <span>/ 0{total}</span></div>
        <button type="button" onClick={() => go(idx - 1)} aria-label="Previous photo">‹</button>
        <button type="button" onClick={() => go(idx + 1)} aria-label="Next photo">›</button>
      </div>
      <div className="hs-bar" aria-hidden="true">
        {Array.from({ length: total }, (_, i) => <i key={i} className={i === idx ? "on" : ""} />)}
      </div>
    </div>
  );
}
