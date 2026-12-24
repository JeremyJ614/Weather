"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, Play, X } from "lucide-react";
import {
  FIRST_YEAR,
  LAST,
  PEAKS,
  SHEET,
  YEARS,
  type Peak,
} from "@/lib/radar/days";
import { dayOf, fromKey, keyOf } from "@/lib/radar/past";
import sheet from "../MapPicker.module.css";
import s from "./past.module.css";

const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const today = () => keyOf(dayOf(Date.now()));
export const longDate = (key: string) =>
  new Date(`${key}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "short",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
const reports = (n: number) =>
  n
    ? `${n.toLocaleString("en-US")} tornado report${n === 1 ? "" : "s"}`
    : "No tornado reports";
const place = (y: number, key: string) =>
  Math.round((Date.parse(`${key}T00:00:00Z`) - Date.UTC(y, 0, 1)) / 864e5);

/** Days since the counts were packed, asked for once a visit. */
let fresh: Promise<Map<string, number>> | null = null;
const since = () =>
  (fresh ??= fetch(
    `https://mesonet.agron.iastate.edu/cgi-bin/request/gis/lsr.py?sts=${keyOf(fromKey(LAST) + 864e5)}T12:00Z&ets=${new Date().toISOString().slice(0, 16)}Z&type=TORNADO&fmt=csv`,
  )
    .then((r) => (r.ok ? r.text() : Promise.reject(new Error("no reports"))))
    .then((text) => {
      const out = new Map<string, number>();
      for (const line of text.split("\n").slice(1)) {
        const m = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d),/.exec(line);
        if (!m) continue;
        const [y, mo, d, h, mi] = m.slice(1).map(Number);
        const key = keyOf(dayOf(Date.UTC(y, mo - 1, d, h, mi)));
        out.set(key, (out.get(key) ?? 0) + 1);
      }
      return out;
    })
    .catch(() => {
      fresh = null;
      return new Map<string, number>();
    }));

/** A storm's own archived radar picture. */
function Pic({ i }: { i: number }) {
  const { cols, rows } = SHEET;
  const x = ((i % cols) / (cols - 1)) * 100;
  const y = (Math.floor(i / cols) / (rows - 1)) * 100;
  return (
    <span
      className={s.pic}
      style={{ backgroundPosition: `${x}% ${y}%` }}
      aria-hidden
    />
  );
}

/** One year: a row a month, a cell a day, glowing by its tornado reports. */
function Year({
  year,
  count,
  color,
  day,
  onPick,
}: {
  year: number;
  count: (key: string) => number;
  color: string;
  day: string;
  onPick: (key: string) => void;
}) {
  const el = useRef<HTMLCanvasElement>(null);
  const last = today();
  useEffect(() => {
    const c = el.current;
    const g = c?.getContext("2d");
    if (!c || !g) return;
    const draw = () => {
      const W = c.clientWidth;
      const H = c.clientHeight;
      const dpr = Math.min(3, devicePixelRatio || 1);
      c.width = W * dpr;
      c.height = H * dpr;
      const css = getComputedStyle(c);
      const [cw, ch] = [(W - 30) / 31, H / 12];
      g.scale(dpr, dpr);
      g.font = `600 11px ${css.fontFamily}`;
      g.textBaseline = "middle";
      for (let m = 0; m < 12; m++) {
        g.fillStyle = css.getPropertyValue("--muted");
        g.fillText(MONTHS[m], 0, (m + 0.5) * ch);
        const n = new Date(Date.UTC(year, m + 1, 0)).getUTCDate();
        for (let d = 1; d <= n; d++) {
          const key = `${year}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
          if (key > last) break;
          const v = count(key);
          const [x, y] = [30 + (d - 1) * cw, m * ch];
          g.fillStyle = v ? color : "rgba(255,255,255,.07)";
          g.globalAlpha = v ? Math.min(1, 0.26 + 0.74 * Math.sqrt(v / 90)) : 1;
          g.shadowColor = color;
          g.shadowBlur = v >= 25 ? Math.min(14, 4 + v / 14) * dpr : 0;
          g.beginPath();
          g.roundRect(x + 0.8, y + 2.5, cw - 1.6, ch - 5, 3);
          g.fill();
          g.shadowBlur = 0;
          g.globalAlpha = 1;
          if (v >= 60) {
            g.fillStyle = "rgba(255,255,255,.72)";
            g.beginPath();
            g.arc(x + cw / 2, y + ch / 2, 1.9, 0, 7);
            g.fill();
          }
          if (key === day) {
            g.strokeStyle = "#fff";
            g.lineWidth = 2;
            g.beginPath();
            g.roundRect(x - 0.6, y + 1, cw + 1.2, ch - 2, 4);
            g.stroke();
          }
        }
      }
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(c);
    return () => ro.disconnect();
  }, [year, count, color, day, last]);
  const pick = (e: PointerEvent<HTMLCanvasElement>) => {
    if (e.type === "pointermove" && !e.buttons) return;
    const b = e.currentTarget.getBoundingClientRect();
    const m = Math.floor(((e.clientY - b.top) / b.height) * 12);
    if (m < 0 || m > 11) return;
    const n = new Date(Date.UTC(year, m + 1, 0)).getUTCDate();
    const d = Math.floor(((e.clientX - b.left - 30) / (b.width - 30)) * 31) + 1;
    const key = `${year}-${String(m + 1).padStart(2, "0")}-${String(Math.max(1, Math.min(n, d))).padStart(2, "0")}`;
    onPick(key > last ? last : key);
  };
  return (
    <canvas
      ref={el}
      className={s.year}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        pick(e);
      }}
      onPointerMove={pick}
      aria-hidden
    />
  );
}

/**
 * Where to go (upgrade 7.3): the storms people come back to, each with its own radar picture, and
 * every day since 2011 lit by how many tornado reports it had.
 */
export function Calendar({
  day,
  color,
  onDay,
  onPeak,
  onGone,
}: {
  day: string;
  color: string;
  onDay: (key: string) => void;
  onPeak: (p: Peak) => void;
  onGone: () => void;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const [sel, setSel] = useState(day);
  const year = +sel.slice(0, 4);
  const [more, setMore] = useState<Map<string, number> | null>(null);
  useEffect(() => {
    const d = box.current;
    if (d && !d.open) d.showModal();
    let on = true;
    void since().then((m) => on && setMore(m));
    return () => {
      on = false;
    };
  }, []);
  const count = useMemo(
    () => (key: string) => {
      if (key > LAST) return more?.get(key) ?? 0;
      const y = +key.slice(0, 4);
      const i = place(y, key) * 2;
      return parseInt(YEARS[y - FIRST_YEAR]?.slice(i, i + 2) || "0", 36);
    },
    [more],
  );
  // The year's own biggest days.
  const top = useMemo(() => {
    const out: { key: string; n: number }[] = [];
    const end = today();
    for (let t = Date.UTC(year, 0, 1); new Date(t).getUTCFullYear() === year;) {
      const key = new Date(t).toISOString().slice(0, 10);
      if (key > end) break;
      const n = count(key);
      if (n >= 5) out.push({ key, n });
      t += 864e5;
    }
    return out.sort((a, b) => b.n - a.n).slice(0, 6);
  }, [year, count]);
  const years = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = years.current;
    const on = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (row && on)
      row.scrollLeft = on.offsetLeft - row.clientWidth / 2 + on.clientWidth / 2;
  }, [year]);
  const close = (then?: () => void) => {
    box.current?.close();
    then?.();
    // The sheet slides away before it is taken off the page.
    setTimeout(onGone, 420);
  };
  const thisYear = +today().slice(0, 4);
  return createPortal(
    <dialog
      ref={box}
      className={sheet.sheet}
      aria-label="Time machine: choose a day"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => e.target === e.currentTarget && close()}
    >
      <div className={s.sheet}>
        <header className={sheet.head}>
          <span className={sheet.grip} aria-hidden />
          <div className={s.title}>
            <b>Time machine</b>
            <span>Real archived radar for any day since 2011</span>
          </div>
          <button
            type="button"
            className={s.round}
            aria-label="Close"
            onClick={() => close()}
          >
            <X aria-hidden />
          </button>
        </header>
        <div className={s.scroll}>
          <h3 className={s.shelf}>Storms people come back to</h3>
          <div className={s.peaks}>
            {[...PEAKS.entries()].reverse().map(([i, p]) => (
              <button
                key={p.t}
                type="button"
                className={s.peak}
                onClick={() => close(() => onPeak(p))}
              >
                <Pic i={i} />
                <b>{p.name}</b>
                <span>
                  {new Date(
                    `${keyOf(dayOf(p.t))}T12:00:00Z`,
                  ).toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                    timeZone: "UTC",
                  })}
                </span>
                <em>
                  {p.tornado >= 20
                    ? reports(p.tornado)
                    : `${p.wind.toLocaleString("en-US")} wind reports`}
                </em>
              </button>
            ))}
          </div>
          <h3 className={s.shelf}>Any day</h3>
          <div ref={years} className={s.years} role="group" aria-label="Year">
            {Array.from({ length: thisYear - FIRST_YEAR + 1 }, (_, i) => {
              const y = thisYear - i;
              return (
                <button
                  key={y}
                  type="button"
                  aria-pressed={y === year}
                  onClick={() => {
                    const key = `${y}${sel.slice(4)}`.replace(
                      "-02-29",
                      "-02-28",
                    );
                    setSel(key > today() ? today() : key);
                  }}
                >
                  {y}
                </button>
              );
            })}
          </div>
          <Year
            year={year}
            count={count}
            color={color}
            day={sel}
            onPick={setSel}
          />
          <p className={s.how}>
            Each square is a storm day (7 AM to 7 AM Central); the brighter, the
            more tornado reports. Press and slide to read them.
          </p>
          {top.length > 0 && (
            <div
              className={s.tops}
              role="group"
              aria-label={`Biggest in ${year}`}
            >
              {top.map((d) => (
                <button
                  key={d.key}
                  type="button"
                  aria-pressed={d.key === sel}
                  onClick={() => setSel(d.key)}
                >
                  {MONTHS[+d.key.slice(5, 7) - 1]} {+d.key.slice(8)}
                  <i>{d.n}</i>
                </button>
              ))}
            </div>
          )}
        </div>
        <footer className={s.foot}>
          <label className={s.date}>
            <CalendarDays aria-hidden />
            <span>
              <b>{longDate(sel)}</b>
              <em>
                {reports(count(sel))}
                {sel > LAST && !more ? " (counting…)" : ""}
              </em>
            </span>
            <input
              type="date"
              aria-label="Go to a date"
              min={`${FIRST_YEAR}-01-01`}
              max={today()}
              value={sel}
              onChange={(e) =>
                /^20\d\d-/.test(e.target.value) &&
                e.target.value >= `${FIRST_YEAR}-01-01` &&
                e.target.value <= today() &&
                setSel(e.target.value)
              }
            />
          </label>
          <button
            type="button"
            className={s.go}
            onClick={() => close(() => onDay(sel))}
          >
            <Play aria-hidden />
            Replay this day
          </button>
        </footer>
      </div>
    </dialog>,
    document.body,
  );
}
