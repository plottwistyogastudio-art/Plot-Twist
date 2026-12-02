// The gift card picture (HTML + CSS, so it stays sharp and can show any name or message).
import { isGiftStyle, type GiftStyle } from "@/data/giftcards";

const SPARKLES: [number, number, number][] = [[8, 12, 14], [40, 8, 10], [62, 20, 12], [90, 10, 16], [78, 52, 10], [48, 80, 12], [6, 60, 10], [30, 40, 8]];
const CONFETTI = ["#f9f6ea", "#f5b82e", "#0f5a3d", "#ff9bc8", "#1c1c8c"];

export default function GiftCardArt({
  style, toName, classes, message, code, mini,
}: { style: GiftStyle | string; toName: string; classes: number; message?: string; code?: string; mini?: boolean }) {
  const s: GiftStyle = isGiftStyle(style) ? style : "green";
  const ny = s.startsWith("ny-");
  const img = s === "xmas" ? "/xmas/twisty.png" : ny ? "/newyear/twisty.png" : "/brand/twisty.png";
  const logo = s === "ny-confetti" ? "/brand/logo-cream.png" : "/brand/logo-pink.png";
  const what = `${classes} ${classes === 1 ? "class" : "classes"}`;
  return (
    <div className={`gc-wrap${mini ? " gc-wrap-mini" : ""}`}>
    <div className={`gc gc-${s}${mini ? " gc-mini" : ""}`} aria-label={`Plot Twist gift card for ${toName}, ${what}`}>
      {s === "xmas" && !mini && (
        <div className="gc-flakes" aria-hidden="true">
          {Array.from({ length: 14 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `-${(i * 0.7).toFixed(1)}s`, animationDuration: `${5 + (i % 4)}s` }} />)}
        </div>
      )}
      {ny && !mini && (
        <div className="gc-sp" aria-hidden="true">
          {s === "ny-confetti"
            ? Array.from({ length: 26 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, top: `${(i * 53) % 100}%`, background: CONFETTI[i % 5], transform: `rotate(${(i * 47) % 180}deg)` }} />)
            : SPARKLES.map((p, i) => <b key={i} style={{ left: `${p[0]}%`, top: `${p[1]}%`, fontSize: p[2] }}>{"\u2726"}</b>)}
        </div>
      )}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="gc-cat" src={img} alt="" />
      {!mini && (
        <>
          {ny && <span className="gc-ny">Happy New Year</span>}
          <div className="gc-top">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="gc-logo" src={logo} alt="Plot Twist" />
            <span>gift card</span>
          </div>
          <div className="gc-mid">
            <div className="gc-for">For</div>
            <div className="gc-name">{toName}</div>
            <span className="gc-what">{what}</span>
          </div>
          <div className="gc-msg">{message ? `\u201C${message}\u201D` : ""}</div>
          {code && <div className="gc-code">{code}</div>}
        </>
      )}
    </div>
    </div>
  );
}
