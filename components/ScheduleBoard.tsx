"use client";

import { useEffect, useState } from "react";
import { authFetch, supabaseBrowser } from "@/lib/supabase";
import { OPENING_DATE, WEEKS_AHEAD, getClasses, typeFilters, type SiteConfig } from "@/data/schedule";
import {
  WEEKDAYS_SHORT,
  MONTHS_SHORT,
  addDays,
  formatFullDay,
  formatRange,
  parseISO,
  startOfWeek,
  toISO,
  today,
} from "@/lib/dates";

const opening = parseISO(OPENING_DATE);
const firstWeek = startOfWeek(opening); // Monday of the opening week

export default function ScheduleBoard({ config }: { config: SiteConfig }) {
  const [week, setWeek] = useState(0); // 0 = opening week
  const [base, setBase] = useState(0);   // the visitor's current week: browsing runs from here to base + WEEKS_AHEAD
  const [ready, setReady] = useState(false);
  const [openClass, setOpenClass] = useState("");
  const [dir, setDir] = useState<"next" | "prev">("next");
  const [touch, setTouch] = useState<{ x: number; y: number } | null>(null);
  const [selected, setSelected] = useState<string>(OPENING_DATE);
  const [type, setType] = useState<(typeof typeFilters)[number]>("All");

  // The signed-in member's own bookings, so booked classes show "Reserved" instead of "Book"
  const [mine, setMine] = useState<Record<string, string>>({});
  useEffect(() => {
    (async () => {
      try {
        const { data } = await supabaseBrowser().auth.getSession();
        if (!data.session) return;
        const r = await authFetch("/api/me");
        if (!r.ok) return;
        const j = await r.json();
        const m: Record<string, string> = {};
        for (const b of j.bookings ?? []) m[b.class_key] = b.status;
        setMine(m);
      } catch { /* not signed in: show Book */ }
    })();
  }, []);

  // After the page loads, jump to the visitor's current week/day (never before opening)
  useEffect(() => {
    const now = today();
    const start = now < opening ? opening : now;
    const w = Math.floor((startOfWeek(start).getTime() - firstWeek.getTime()) / (7 * 86400000));
    const b = Math.max(0, w);
    setBase(b);
    setWeek(b);
    setSelected(toISO(start));
    setReady(true);
  }, []);

  const weekStart = addDays(firstWeek, week * 7);
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  const lastWeek = base + WEEKS_AHEAD;

  function goToWeek(next: number) {
    if (next < base || next > lastWeek) return;
    const start = addDays(firstWeek, next * 7);
    // select today when going back to the current week, otherwise the first open day of that week
    const from = next === base ? (today() < opening ? opening : today()) : opening;
    const firstOpen = Array.from({ length: 7 }, (_, i) => addDays(start, i)).find((d) => d >= from)!;
    setDir(next > week ? "next" : "prev");
    setWeek(next);
    setSelected(toISO(firstOpen));
  }

  // Swipe left = next week, swipe right = previous week (mostly horizontal drags only)
  function onTouchEnd(e: React.TouchEvent) {
    if (!touch) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - touch.x;
    const dy = t.clientY - touch.y;
    setTouch(null);
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    goToWeek(dx < 0 ? week + 1 : week - 1);
  }

  const selectedDate = parseISO(selected);
  const beforeOpening = selectedDate < opening;
  const list = beforeOpening
    ? []
    : getClasses(selectedDate, config).filter((c) => type === "All" || c.type === type);

  return (
    <div>
      <div className="week-nav">
        <button
          type="button"
          className="week-arrow"
          onClick={() => goToWeek(week - 1)}
          disabled={week <= base}
          aria-label="Previous week"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 6l-6 6 6 6" />
          </svg>
        </button>
        <div className="week-label" aria-live="polite">
          {formatRange(weekStart, addDays(weekStart, 6))}
        </div>
        <button
          type="button"
          className="week-arrow"
          onClick={() => goToWeek(week + 1)}
          disabled={week >= lastWeek}
          aria-label="Next week"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 6l6 6-6 6" />
          </svg>
        </button>
      </div>

      <div className="week-dots" aria-hidden="true">
        {Array.from({ length: WEEKS_AHEAD + 1 }, (_, i) => (
          <span key={i} className={base + i === week ? "is-on" : ""} />
        ))}
      </div>

      <div
        className={`swipe-area ${ready ? "" : "is-wait"}`}
        onTouchStart={(e) => setTouch({ x: e.touches[0].clientX, y: e.touches[0].clientY })}
        onTouchEnd={onTouchEnd}
      >
      <div className={`day-row week-slide-${dir}`} key={week} role="group" aria-label="Day">
        {weekDays.map((d) => {
          const iso = toISO(d);
          const closed = d < opening;
          const on = iso === selected;
          return (
            <button
              key={iso}
              type="button"
              className={`chip chip-day ${on ? "is-on" : ""}`}
              aria-pressed={on}
              disabled={closed}
              onClick={() => setSelected(iso)}
            >
              <span className="chip-dow">{WEEKDAYS_SHORT[d.getUTCDay()]}</span>
              <span className="chip-date">{d.getUTCDate()}</span>
              {d.getUTCDate() === 1 || iso === toISO(weekStart) ? (
                <span className="chip-month">{MONTHS_SHORT[d.getUTCMonth()]}</span>
              ) : null}
            </button>
          );
        })}
      </div>

      <div className="chip-row chip-row-sm" role="group" aria-label="Class type">
        <span className="chip-label">Class type</span>
        {typeFilters.map((t) => (
          <button
            key={t}
            type="button"
            className={`chip chip-type ${type === t ? "is-on" : ""}`}
            aria-pressed={type === t}
            onClick={() => setType(t)}
          >
            {t}
          </button>
        ))}
      </div>

      <h2 className="day-heading">{formatFullDay(selectedDate)}</h2>

      <div className="class-list">
        {list.map((c) => (
          <div className={`class-row ${c.cancelled ? "is-cancelled" : ""}`} key={c.time + c.name}>
            <div>
              <div className="class-time">{c.time}</div>
              <div className="muted small">{c.duration}</div>
            </div>
            <div>
              {c.desc ? (
                <button type="button" className="class-name class-name-btn" aria-expanded={openClass === selected + "_" + c.time} onClick={() => setOpenClass(openClass === selected + "_" + c.time ? "" : selected + "_" + c.time)}>
                  {c.name}
                  {c.special && <span className="pill pill-special">{c.invite ? "INVITE ONLY" : "SPECIAL"}</span>}
                  {c.free && <span className="pill pill-free"> Free</span>}
                  <span className="class-chev" aria-hidden="true">{openClass === selected + "_" + c.time ? "▲" : "▼"}</span>
                </button>
              ) : (
                <div className="class-name">{c.name}{c.special && <span className="pill pill-special">{c.invite ? "INVITE ONLY" : "SPECIAL"}</span>}{c.free && <span className="pill pill-free"> Free</span>}</div>
              )}
              <div className="muted small">{c.type}<span className="teacher-inline"> · {c.teacher}{c.sub ? " (sub)" : ""}</span></div>
              <span className="pill pill-inline">{c.level}</span>
            </div>
            <div className="muted">{c.teacher}{c.sub ? " (sub)" : ""}</div>
            <div>
              <span className="pill">{c.level}</span>
            </div>
            {c.cancelled ? (
              <button type="button" className="btn btn-outline btn-sm class-book is-reserved" disabled>Cancelled</button>
            ) : c.invite && !mine[selected + "_" + c.time] ? (
              <a href="/events" className="btn btn-outline btn-sm class-book is-reserved">🔒 Invitation only</a>
            ) : mine[selected + "_" + c.time] ? (
              <button type="button" className="btn btn-outline btn-sm class-book is-reserved" disabled>
                {mine[selected + "_" + c.time] === "waitlist" ? "Waitlisted" : "Reserved"}
              </button>
            ) : (
              <a href={`/book?class=${encodeURIComponent(selected + "_" + c.time)}`} className="btn btn-primary btn-sm class-book">
                Book
              </a>
            )}
            {c.desc && openClass === selected + "_" + c.time && (
              <div className="class-desc">
                {c.desc}
                <div className="muted small">{c.duration} · {c.level} · with {c.teacher}{c.sub ? " (sub)" : ""}</div>
              </div>
            )}
          </div>
        ))}
        {list.length === 0 && (
          <div className="empty">
            {beforeOpening
              ? "No classes on this day."
              : "No classes match this filter on this day. Try another day or class type."}
          </div>
        )}
      </div>
      </div>
    </div>
  );
}
