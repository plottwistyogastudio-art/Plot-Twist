// The gift card picture (HTML + CSS, so it stays sharp and can show any name or message).
import type { GiftStyle } from "@/data/giftcards";

export default function GiftCardArt({
  style, toName, classes, message, code, mini,
}: { style: GiftStyle | string; toName: string; classes: number; message?: string; code?: string; mini?: boolean }) {
  const s = style === "beige" || style === "xmas" ? style : "green";
  const img = s === "xmas" ? "/xmas/twisty.png" : "/brand/twisty.png";
  const what = `${classes} ${classes === 1 ? "class" : "classes"}`;
  return (
    <div className={`gc gc-${s}${mini ? " gc-mini" : ""}`} aria-label={`Plot Twist gift card for ${toName}, ${what}`}>
      {s === "xmas" && !mini && (
        <div className="gc-flakes" aria-hidden="true">
          {Array.from({ length: 14 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `-${(i * 0.7).toFixed(1)}s`, animationDuration: `${5 + (i % 4)}s` }} />)}
        </div>
      )}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="gc-cat" src={img} alt="" />
      {!mini && (
        <>
          <div className="gc-top">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="gc-logo" src="/brand/logo-pink.png" alt="Plot Twist" />
            <span>gift card</span>
          </div>
          <div className="gc-mid">
            <div className="gc-for">For</div>
            <div className="gc-name">{toName}</div>
            <span className="gc-what">{what}</span>
          </div>
          <div className="gc-msg">{message ? `“${message}”` : ""}</div>
          {code && <div className="gc-code">{code}</div>}
        </>
      )}
    </div>
  );
}
