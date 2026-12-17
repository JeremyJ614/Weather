"use client";

import { useCallback, useEffect, useEffectEvent, useRef } from "react";
import { useScene } from "../../core";

/**
 * The parts every social video is made of (Jay's Social Corner): a playhead that restarts when a
 * recording starts, a full-picture canvas for everything that changes with time (the timeline
 * chip, counters, city call-outs), and the drawing helpers for them. The canvas is marked
 * `data-live`, so a GIF or video of the screen lays it fresh on every frame (features/tv/capture.ts).
 */

/** Seconds since the clip began; set back to zero when a recording starts, so its first frame is second zero. */
export function useClipLoop(tick: (sec: number) => void, on = true) {
  const run = useEffectEvent(tick);
  useEffect(() => {
    if (!on) return;
    let raf = 0;
    let t0 = performance.now();
    const restart = () => {
      t0 = performance.now();
    };
    window.addEventListener("sswx:clip", restart);
    const step = () => {
      run((performance.now() - t0) / 1000);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("sswx:clip", restart);
    };
  }, [on]);
}

/** 0 to 1 over `len` seconds, held on the last picture for `hold` seconds, then around again. */
export function playhead(sec: number, len: number, hold = 0) {
  const t = sec % (len + hold);
  return Math.min(1, Math.max(0, t / len));
}

/** Eases a 0 to 1 value (slow in, slow out). */
export const ease = (k: number) =>
  k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;

export type HudCtx = {
  g: CanvasRenderingContext2D;
  /** Size in CSS pixels. */
  w: number;
  h: number;
  /** CSS pixels in one design unit (the frame's shorter side is 1080 of them, like the page's `--u`). */
  u: number;
  portrait: boolean;
  sec: number;
  font: { display: string; mono: string; body: string };
  ink: string;
};

/** The canvas over the whole picture. `draw` runs every frame and every time the map redraws. */
export function Hud({ draw }: { draw: (c: HudCtx) => void }) {
  const ctx = useScene();
  const ref = useRef<HTMLCanvasElement>(null);
  const at = useRef(0);
  // The latest `draw` and layout, read when a frame paints (updated after each render).
  const latest = useRef({ draw, portrait: ctx.portrait, tier: ctx.tier });
  const fonts = useRef<{
    font: { display: string; mono: string; body: string };
    ink: string;
  } | null>(null);
  useEffect(() => {
    latest.current = { draw, portrait: ctx.portrait, tier: ctx.tier };
  });
  const paint = useCallback((sec: number) => {
    const c = ref.current;
    if (!c) return;
    const W = c.clientWidth;
    const H = c.clientHeight;
    if (!W || !H) return;
    // Past 2× a phone gains nothing visible but pays for every pixel each frame.
    const dpr = Math.min(
      window.devicePixelRatio || 1,
      latest.current.tier === "low" ? 1.5 : 2,
    );
    const pw = Math.round(W * dpr);
    const ph = Math.round(H * dpr);
    if (c.width !== pw || c.height !== ph) {
      c.width = pw;
      c.height = ph;
      fonts.current = null;
    }
    const g = c.getContext("2d");
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    // Reading computed style forces a style pass: do it once per size, not every frame.
    if (!fonts.current) {
      const cs = getComputedStyle(c);
      const fam = (n: string, d: string) => cs.getPropertyValue(n).trim() || d;
      fonts.current = {
        font: {
          display: fam("--ff-barlowc", "sans-serif"),
          mono: fam("--ff-jetbrains", "monospace"),
          body: fam("--ff-dmsans", "system-ui, sans-serif"),
        },
        ink: fam("--tv-text", "#f4efe2"),
      };
    }
    const fam = fonts.current;
    latest.current.draw({
      g,
      w: W,
      h: H,
      u: Math.min(W, H) / 1080,
      portrait: latest.current.portrait,
      sec,
      font: fam.font,
      ink: fam.ink,
    });
  }, []);
  useClipLoop((sec) => {
    at.current = sec;
    paint(sec);
  });
  // The map moves under the call-outs: redraw whenever it has drawn.
  useEffect(() => {
    const m = ctx.map;
    if (!m) return;
    const again = () => paint(at.current);
    m.on("render", again);
    window.addEventListener("resize", again);
    void document.fonts?.ready.then(() => {
      fonts.current = null;
      again();
    });
    return () => {
      m.off("render", again);
      window.removeEventListener("resize", again);
    };
  }, [ctx.map, paint]);
  return (
    <canvas
      ref={ref}
      data-live
      aria-hidden
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        pointerEvents: "none",
      }}
    />
  );
}

/* ---------- drawing helpers */

export function rr(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

/** "#rrggbb" and a 0 to 1 alpha as an rgba() string. */
export function alpha(hex: string, a: number) {
  const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(hex.trim());
  return m ? `rgba(${+`0x${m[1]}`},${+`0x${m[2]}`},${+`0x${m[3]}`},${a})` : hex;
}

/** A color that reads on the dark panels: dark ones (a maroon flood warning) are mixed toward white until they do. */
export function lift(hex: string, min = 0.3) {
  const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(hex.trim());
  if (!m) return hex;
  const c = [m[1], m[2], m[3]].map((x) => parseInt(x, 16));
  const lum = (v: number[]) =>
    (0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]) / 255;
  let k = 0;
  while (k < 1 && lum(c.map((v) => v + (255 - v) * k)) < min) k += 0.05;
  return `#${c
    .map((v) =>
      Math.round(v + (255 - v) * k)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

/* ---------- Time in the area's own zone */

export type Stamp = { day: string; time: string; date: string; zone: string };

/** "THU", "8 PM", "DEC 11" and the zone's short name, for an instant, in `tz`. */
export function stamp(ms: number, tz: string): Stamp {
  const d = new Date(ms);
  const f = (o: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-US", { timeZone: tz, ...o }).format(d);
  const mins = Number(f({ minute: "numeric" }));
  return {
    day: f({ weekday: "short" }).toUpperCase(),
    time:
      mins === 0
        ? f({ hour: "numeric" })
        : f({ hour: "numeric", minute: "2-digit" }),
    date: f({ month: "short", day: "numeric" }).toUpperCase(),
    zone: new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      timeZoneName: "short",
    })
      .formatToParts(d)
      .find((p) => p.type === "timeZoneName")!.value,
  };
}

/** Midnight at the start of the local date "YYYY-MM-DD" in `tz`, as ms; null when the text isn't a date. */
export function zonedMidnight(date: string, tz: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
  if (!m) return null;
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  if (!Number.isFinite(guess)) return null;
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
  });
  const wall = (ms: number) => {
    const p = f.formatToParts(ms);
    const g = (t: string) => +p.find((x) => x.type === t)!.value;
    return Date.UTC(
      g("year"),
      g("month") - 1,
      g("day"),
      g("hour"),
      g("minute"),
    );
  };
  // The zone's offset, then once more (it can differ at the far end of a clock change).
  const t = guess - (wall(guess) - guess);
  return guess - (wall(t) - t);
}

/** Where each new local day starts between two instants, as 0 to 1 along them, with its weekday letter. */
export function dayTicks(from: number, to: number, tz: string) {
  const out: { p: number; label: string }[] = [];
  const key = (ms: number) =>
    new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      year: "numeric",
      month: "numeric",
      day: "numeric",
    }).format(ms);
  let last = key(from);
  for (let t = from + 3_600_000; t <= to; t += 3_600_000) {
    const k = key(t);
    if (k !== last) {
      last = k;
      out.push({
        p: (t - from) / (to - from),
        label: new Intl.DateTimeFormat("en-US", {
          timeZone: tz,
          weekday: "short",
        })
          .format(t)
          .slice(0, 2)
          .toUpperCase(),
      });
    }
  }
  return out;
}

/** The local calendar date (YYYY-MM-DD) of a moment in `tz`. */
export const localDate = (ms: number, tz: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(ms);

/** A calendar date (YYYY-MM-DD) `n` days after another. */
export function addDays(date: string, n: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const MONTHS = [
  "JAN",
  "FEB",
  "MAR",
  "APR",
  "MAY",
  "JUN",
  "JUL",
  "AUG",
  "SEP",
  "OCT",
  "NOV",
  "DEC",
];
export const monthName = (date: string) => MONTHS[+date.slice(5, 7) - 1];

/**
 * Notches for a timeline of any length: a weekday letter pair for each day up to ten days, a
 * date each week up to about ten weeks, a month (the year at January) past that. The weekday
 * ones are `dayTicks`.
 */
export function spanTicks(from: number, to: number, tz: string) {
  const days = (to - from) / 86_400_000;
  if (days <= 10.5) return dayTicks(from, to, tz);
  const monthly = days > 75;
  const first = localDate(from, tz);
  const t0 = Date.parse(`${first}T00:00:00Z`);
  const out: { p: number; label: string }[] = [];
  for (
    let d = addDays(first, 1);
    d <= localDate(to - 1, tz);
    d = addDays(d, 1)
  ) {
    const n = Math.round((Date.parse(`${d}T00:00:00Z`) - t0) / 86_400_000);
    if (monthly ? d.slice(8) !== "01" : n % 7 !== 0) continue;
    const at = zonedMidnight(d, tz);
    if (at == null || at <= from || at >= to) continue;
    const m = monthName(d);
    out.push({
      p: (at - from) / (to - from),
      label: !monthly
        ? `${+d.slice(5, 7)}/${+d.slice(8)}`
        : m === "JAN"
          ? `'${d.slice(2, 4)}`
          : days > 150
            ? m.slice(0, 1)
            : m,
    });
  }
  return out;
}

/**
 * The timeline chip (U3): the weekday and time the picture shows, the date and zone, and a bar
 * of how far through the forecast we are, with a notch at each new day.
 */
export function drawTimeChip(
  c: HudCtx,
  o: {
    x: number;
    y: number;
    /** Width in design units. */
    w?: number;
    stamp: Stamp;
    p: number;
    ticks: { p: number; label: string }[];
    accent: string;
    panel: string;
    /** A short word above the clock ("FORECAST"). */
    tag?: string;
  },
) {
  const { g, u } = c;
  const W = (o.w ?? 360) * u;
  const H = 142 * u;
  const { x, y } = o;
  g.save();
  rr(g, x, y, W, H, 22 * u);
  g.fillStyle = alpha(o.panel, 0.84);
  g.fill();
  g.lineWidth = 1.5 * u;
  g.strokeStyle = alpha(o.accent, 0.55);
  g.stroke();
  g.textBaseline = "alphabetic";
  g.textAlign = "left";
  // Day and time
  g.font = `800 ${52 * u}px ${c.font.display}`;
  g.fillStyle = o.accent;
  g.fillText(o.stamp.day, x + 22 * u, y + 62 * u);
  const dw = g.measureText(o.stamp.day).width;
  g.fillStyle = c.ink;
  g.fillText(o.stamp.time, x + 22 * u + dw + 14 * u, y + 62 * u);
  // Date, zone and tag
  g.font = `700 ${15 * u}px ${c.font.mono}`;
  g.letterSpacing = `${2.4 * u}px`;
  g.fillStyle = alpha(c.ink, 0.62);
  g.fillText(`${o.stamp.date} · ${o.stamp.zone}`, x + 24 * u, y + 90 * u);
  if (o.tag) {
    g.textAlign = "right";
    g.fillStyle = o.accent;
    g.fillText(o.tag, x + W - 22 * u, y + 90 * u);
    g.textAlign = "left";
  }
  g.letterSpacing = "0px";
  // Progress
  const bx = x + 24 * u;
  const bw = W - 48 * u;
  const by = y + 114 * u;
  rr(g, bx, by - 3 * u, bw, 6 * u, 3 * u);
  g.fillStyle = alpha(c.ink, 0.2);
  g.fill();
  const px = bx + bw * Math.min(1, Math.max(0, o.p));
  rr(g, bx, by - 3 * u, Math.max(6 * u, px - bx), 6 * u, 3 * u);
  g.fillStyle = o.accent;
  g.fill();
  g.font = `700 ${11 * u}px ${c.font.mono}`;
  g.textAlign = "center";
  for (const t of o.ticks) {
    const tx = bx + bw * t.p;
    g.fillStyle = alpha(c.ink, 0.5);
    g.fillRect(tx - 1 * u, by - 8 * u, 2 * u, 16 * u);
    g.fillText(t.label, tx, by + 24 * u);
  }
  g.beginPath();
  g.arc(px, by, 9 * u, 0, Math.PI * 2);
  g.fillStyle = "#fff";
  g.shadowColor = o.accent;
  g.shadowBlur = 14 * u;
  g.fill();
  g.restore();
}

/** Text with a dark outline, for numbers over a map. */
export function haloText(
  c: HudCtx,
  txt: string,
  x: number,
  y: number,
  o: {
    size: number;
    color: string;
    align?: CanvasTextAlign;
    weight?: number;
    family?: string;
  },
) {
  const { g, u } = c;
  g.save();
  g.textAlign = o.align ?? "left";
  g.font = `${o.weight ?? 800} ${o.size * u}px ${o.family ?? c.font.display}`;
  g.lineJoin = "round";
  g.lineWidth = Math.max(2, o.size * 0.28 * u);
  g.strokeStyle = "rgba(2,4,10,0.9)";
  g.strokeText(txt, x, y);
  g.fillStyle = o.color;
  g.fillText(txt, x, y);
  g.restore();
}
