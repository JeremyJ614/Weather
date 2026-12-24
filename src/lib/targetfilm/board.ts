import type { VKind, VPart, VReport } from "@/lib/chase/verify";
import { PARAM_GROUPS } from "@/lib/chase/params";
import { clamp01, lerp } from "@/lib/chasefilm/story";
import { milesBetween } from "@/lib/warnings/reports";
import type { Spot, TFilm, Turn } from "./story";

/**
 * The numbers side of "How Close Was It?" (ZW5): what the model measured at each spot, how far
 * and which way every storm report fell from it, and what staying put would have seen instead.
 * Pure: every picture of the Data film is worked out from here by its second.
 */

/* ---------- What the model weighs */

export type GaugeId = "cape" | "srh" | "shear" | "dew" | "storms" | "stp";
export type Gauge = {
  id: GaugeId;
  name: string;
  unit: string;
  lo: number;
  hi: number;
  /** The app's own word for a value ("Supportive", "Plenty"). */
  read: (v: number) => string;
};
const rowOf = (id: string) =>
  PARAM_GROUPS.flatMap((g) => g.rows).find((r) => r.id === id)!;
const gauge = (
  id: GaugeId,
  row: string,
  name: string,
  unit: string,
  lo = 0,
): Gauge => {
  const r = rowOf(row);
  return { id, name, unit, lo, hi: r.full, read: r.read };
};
/** The six it leans on most, on the same scales and in the same words as the chase pages. */
export const GAUGES: Gauge[] = [
  gauge("cape", "cape", "Instability", "J/kg"),
  gauge("srh", "srh", "Spin", "m²/s²"),
  gauge("shear", "shear", "Wind shear", "kt"),
  gauge("dew", "dew", "Dew point", "°F", 40),
  gauge("storms", "pop", "Storm chance", "%"),
  gauge("stp", "stp", "Tornado index", ""),
];
/** 0 to 1 along its scale. */
export const fillOf = (q: Gauge, v: number) =>
  clamp01((v - q.lo) / (q.hi - q.lo));
/** A value as it is written: thousands with a comma, the tornado index to a tenth. */
export const sayValue = (q: Gauge, v: number) =>
  q.id === "stp" ? v.toFixed(1) : Math.round(v).toLocaleString("en-US");
/** A value between two looks. */
export const between = (q: Gauge, a: Spot | null, b: Spot, k: number) =>
  a ? lerp(a[q.id], b[q.id], k) : b[q.id] * k + q.lo * (1 - k);
/** How much it changed by: "+940", "−16", or nothing worth writing. */
export function deltaOf(q: Gauge, a: Spot, b: Spot): string {
  const d = b[q.id] - a[q.id];
  const n = q.id === "stp" ? Math.round(d * 10) / 10 : Math.round(d);
  if (!n) return "same";
  const s = q.id === "stp" ? Math.abs(n).toFixed(1) : sayValue(q, Math.abs(n));
  return `${n > 0 ? "+" : "−"}${s}`;
}

/* ---------- Around a target */

const RAD = Math.PI / 180;
/** Miles east and north of a spot, along the ground. */
export function offset(
  s: { lat: number; lon: number },
  la: number,
  lo: number,
): { x: number; y: number; mi: number } {
  const mi = milesBetween(s.lat, s.lon, la, lo);
  const dl = (lo - s.lon) * RAD;
  const e = Math.sin(dl) * Math.cos(la * RAD);
  const n =
    Math.cos(s.lat * RAD) * Math.sin(la * RAD) -
    Math.sin(s.lat * RAD) * Math.cos(la * RAD) * Math.cos(dl);
  const q = Math.hypot(e, n) || 1;
  return { x: (mi * e) / q, y: (mi * n) / q, mi };
}

/** How far out a scope looks: far enough for the closest report to be on it. */
export const REACHES = [60, 100, 150, 250, 400];
export function reachOf(spots: Pick<Spot, "to" | "hit">[], fixed = 0): number {
  if (fixed) return fixed;
  const far = Math.max(
    0,
    ...spots.map((s) => (s.to ?? s.hit)?.mi ?? 0).filter((mi) => mi <= 400),
  );
  return REACHES.find((r) => r >= 100 && r >= far * 1.12) ?? 400;
}
/** The rings a scope is marked with. The one a hit is counted inside is always there. */
export const ringsOf = (reach: number) =>
  reach <= 60
    ? [25, 50]
    : reach <= 100
      ? [25, 50, 100]
      : reach <= 150
        ? [50, 100, 150]
        : reach <= 250
          ? [50, 150, 250]
          : [50, 200, 400];

/** Border lines near a spot, in miles east and north of it, cut where they leave. */
export function linesNear(
  lines: [number, number][][],
  s: { lat: number; lon: number },
  reach: number,
): [number, number][][] {
  const out: [number, number][][] = [];
  const most = reach * 1.25;
  const dLat = most / 69 + 0.5;
  const dLon = dLat / Math.cos(s.lat * RAD);
  for (const l of lines) {
    let run: [number, number][] = [];
    let was: { p: [number, number]; ok: boolean } | null = null;
    for (const [lo, la] of l) {
      const close =
        Math.abs(la - s.lat) < dLat * 3 && Math.abs(lo - s.lon) < dLon * 3;
      const q = close ? offset(s, la, lo) : null;
      const ok = !!q && q.mi <= most;
      const p: [number, number] = q ? [q.x, q.y] : [1e6, 1e6];
      if (ok) {
        // One point past the edge on either side, so a long straight border still reaches it.
        if (!run.length && was && was.p[0] < 1e5) run.push(was.p);
        run.push(p);
      } else if (run.length) {
        if (q) run.push(p);
        out.push(run);
        run = [];
      }
      was = { p, ok };
    }
    if (run.length > 1) out.push(run);
  }
  return out.filter((l) => l.length > 1);
}

/** A report as a target saw it. */
export type Blip = {
  i: number;
  k: VKind;
  /** The film's second it comes up at. */
  at: number;
  t: number;
  /** Miles east and north of the spot. */
  x: number;
  y: number;
  mi: number;
};
/** Every report that came while a spot was the target, out to `reach` miles, oldest first. */
export const blipsOf = (
  f: Pick<TFilm, "reports">,
  s: Pick<Spot, "lat" | "lon">,
  from: number,
  until: number,
  reach: number,
): Blip[] =>
  f.reports.flatMap((r) => {
    if (r.t < from || r.t >= until) return [];
    const q = offset(s, r.la, r.lo);
    return q.mi <= reach
      ? [{ i: r.i, k: r.k, at: r.at, t: r.t, x: q.x, y: q.y, mi: q.mi }]
      : [];
  });

export type Count = { t: number; w: number; h: number; near: number | null };
/** What was inside a ring by a moment, and the closest of all of it. */
export function countOf(
  reports: VReport[],
  s: { lat: number; lon: number },
  from: number,
  to: number,
  ring: number,
): Count {
  const out: Count = { t: 0, w: 0, h: 0, near: null };
  for (const r of reports) {
    if (r.t < from || r.t >= to) continue;
    const mi = milesBetween(s.lat, s.lon, r.la, r.lo);
    if (out.near == null || mi < out.near) out.near = mi;
    if (mi <= ring) out[r.k]++;
  }
  return out;
}
export const sumOf = (c: Count) => c.t + c.w + c.h;

/* ---------- Did moving help? */

/**
 * The two places a retarget chose between, from the move until that target moved again: what
 * each would have seen by a moment of the day.
 */
export function rivals(f: TFilm, x: Turn, t: number, ring: number) {
  const { from, until } = x.to;
  const to = Math.min(t, until);
  return {
    was: countOf(f.day.reports, x.from, from, to, ring),
    now: countOf(f.day.reports, x.to, from, to, ring),
  };
}

/* ---------- The day on one line */

export type Bin = {
  t: number;
  /** Everything reported in it, and the part of it that fell beside a target. */
  n: Record<VKind, number>;
  near: Record<VKind, number>;
};
export type DayLine = {
  from: number;
  to: number;
  step: number;
  bins: Bin[];
  most: number;
  looks: { t: number; turns: number }[];
  /** When the model thought each target would be at its best (the last look's word). */
  peaks: (number | null)[];
};
const STEPS = [10, 15, 20, 30, 60].map((m) => m * 60_000);
/** The day cut in even slices, about `want` of them. */
export function dayLine(f: TFilm, want = 48): DayLine {
  const looks = f.lanes[0].at.map((s) => ({
    t: f.day.looks.filter((l) => l.spots.length).slice(-f.lanes[0].at.length)[
      s.look
    ].t,
    turns: f.turns.filter((x) => x.look === s.look).length,
  }));
  const a = looks[0].t;
  // One past the last of them, so a report on the very last minute has its bar too.
  const b = Math.max(f.storm[1], looks[looks.length - 1].t) + 1;
  const step =
    STEPS.find((s) => (b - a) / s <= want * 1.25) ?? STEPS[STEPS.length - 1];
  const from = Math.floor(a / step) * step;
  const n = Math.max(1, Math.ceil((b - from) / step));
  const bins: Bin[] = Array.from({ length: n }, (_, i) => ({
    t: from + i * step,
    n: { t: 0, w: 0, h: 0 },
    near: { t: 0, w: 0, h: 0 },
  }));
  for (const r of f.reports) {
    const q = bins[Math.floor((r.t - from) / step)];
    if (!q) continue;
    q.n[r.k]++;
    if (r.near.length) q.near[r.k]++;
  }
  const peak = (s: string) => {
    const t = Date.parse(s);
    return t >= from && t <= from + n * step ? t : null;
  };
  return {
    from,
    to: from + n * step,
    step,
    bins,
    most: Math.max(4, ...bins.map((x) => x.n.t + x.n.w + x.n.h)),
    looks,
    peaks: f.lanes.map((l) => peak(l.end.peak)),
  };
}

/* ---------- The grade, piece by piece */

export type Slice = Omit<VPart, "score"> & {
  score: number;
  /** Its arc of the ring, 0 to 1 around it. */
  a: number;
  b: number;
  /** The points it gave of the hundred, and the most it could have. */
  points: number;
  of: number;
};
/**
 * Each part of the grade as its own arc: as long as it weighs, filled as far as it scored. A part
 * the day gave no chance to score (nobody moved) takes no room.
 */
export function slicesOf(parts: VPart[]): Slice[] {
  const on = parts.flatMap((p) =>
    p.weight > 0 && p.score != null ? [{ ...p, score: p.score }] : [],
  );
  const all = on.reduce((s, p) => s + p.weight, 0) || 1;
  let at = 0;
  return on.map((p) => {
    const a = at;
    at += p.weight / all;
    const of = (100 * p.weight) / all;
    return { ...p, a, b: at, of, points: (of * p.score) / 100 };
  });
}

/* ---------- The departure board */

const DRUM = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
/** The same number every time for the same input, 0 to 1. */
export const chance = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
/** One flap of the board: what shows above and below its hinge, and how far it has fallen. */
export type Flap = { was: string; now: string; k: number };
/** Seconds one flap takes to fall, and how much later each letter starts than the one before. */
const FALL = 0.058;
const WAVE = 0.03;
/** The longest it ever takes, for a name of `n` letters. */
export const flapTime = (n: number) => (n - 1) * WAVE + 9 * FALL;
/**
 * A name turning into another, letter by letter, `sec` seconds after it began. `speed` 2 takes
 * half as long.
 */
export function flaps(a: string, b: string, sec: number, speed = 1): Flap[] {
  const n = Math.max(a.length, b.length);
  return Array.from({ length: n }, (_, i) => {
    const x = a[i] ?? " ";
    const y = b[i] ?? " ";
    if (x === y) return { was: x, now: x, k: 1 };
    // Between four and nine letters go by before the right one comes up.
    const turns = 4 + Math.floor(chance(i * 7 + b.length) * 6);
    const p = (sec * speed - i * WAVE) / FALL;
    if (p <= 0) return { was: x, now: x, k: 1 };
    if (p >= turns) return { was: y, now: y, k: 1 };
    const j = Math.floor(p);
    const at = (m: number) =>
      m <= 0
        ? x
        : m >= turns
          ? y
          : DRUM[Math.floor(chance(i * 31 + m * 17) * DRUM.length)];
    return { was: at(j), now: at(j + 1), k: p - j };
  });
}

/** Where a compass word points, degrees clockwise from north. */
export const turnOf = (dir: string) =>
  Math.max(0, ["N", "NE", "E", "SE", "S", "SW", "W", "NW"].indexOf(dir)) * 45;
