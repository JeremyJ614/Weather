import { mercX, mercY } from "@/lib/chasefilm/camera";
import { mercKm } from "./camera";
import { HZ, partAt, partOf, timeAt, type TFilm } from "./story";

/**
 * Which pieces of the archived national radar the Map film needs (ZW5): the ground it covers,
 * the moments it stops at, and the sharper picture of each storm at the moment it came closest.
 */

/** A block of map tiles: zoom, first column and row, and how many each way. */
export type Region = {
  z: number;
  x: number;
  y: number;
  nx: number;
  ny: number;
};
export const TILE = 256;

/** The tiles that cover a box of the web map (0 to 1 each way) at a zoom. */
export function cover(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  z: number,
): Region {
  const n = 2 ** z;
  const a = Math.max(0, Math.floor(x0 * n));
  const b = Math.max(0, Math.floor(y0 * n));
  return {
    z,
    x: a,
    y: b,
    nx: Math.min(n, Math.ceil(x1 * n)) - a,
    ny: Math.min(n, Math.ceil(y1 * n)) - b,
  };
}

/** The ground the storms' part of the film shows: every spot with room around it. */
export function regionOf(f: TFilm, tier: "low" | "mid" | "high"): Region {
  const s = f.lanes.flatMap((l) => l.at);
  const km = 420;
  const xs = s.flatMap((p) => {
    const r = mercKm(km, p.lat);
    return [mercX(p.lon) - r, mercX(p.lon) + r];
  });
  const ys = s.flatMap((p) => {
    const r = mercKm(km, p.lat);
    return [mercY(p.lat) - r, mercY(p.lat) + r];
  });
  const box = [
    Math.min(...xs),
    Math.min(...ys),
    Math.max(...xs),
    Math.max(...ys),
  ] as const;
  const most = tier === "low" ? 6 : 12;
  for (let z = tier === "low" ? 5 : 6; z > 3; z--) {
    const r = cover(...box, z);
    if (r.nx * r.ny <= most) return r;
  }
  return cover(...box, 3);
}

const MIN = 60_000;
const STEP = 5 * MIN;
const snap = (t: number) => Math.floor(t / STEP) * STEP;

/**
 * The radar times the film stops at, oldest first: close together where the clock is slow, far
 * apart where hours go by in a second. Never more than the device can hold.
 */
export function scanTimes(f: TFilm, tier: "low" | "mid" | "high"): number[] {
  const most = tier === "low" ? 32 : tier === "mid" ? 52 : 72;
  const now = snap(Date.now() - 10 * MIN);
  /** `gap`: seconds of film between two pictures. */
  const list = (gap: number) => {
    const out = new Set<number>([snap(f.peak)]);
    for (const p of f.parts) {
      if (p.id === "look") out.add(snap(timeAt(f, p.a + 0.01)));
      if (p.id !== "run") continue;
      let t = p.from;
      out.add(snap(t));
      while (t < p.to) {
        const sec = p.a + ((t - p.from) / (p.to - p.from)) * (p.b - p.a);
        const s = nearest(f, t, sec);
        const rate = Math.abs(timeAt(f, s + 0.05) - timeAt(f, s - 0.05)) / 0.1;
        t += Math.max(STEP, Math.min(120 * MIN, rate * gap));
        out.add(snap(Math.min(t, p.to)));
      }
    }
    for (const c of partOf(f, "close")) {
      const h = f.lanes[c.lane].best.to;
      if (h) out.add(snap(h.r.t));
    }
    return [...out].filter((t) => t <= now).sort((a, b) => a - b);
  };
  let gap = 0.12;
  let out = list(gap);
  while (out.length > most && gap < 2) out = list((gap *= 1.25));
  return out;
}
/** Rain over this many pixels doesn't go and come back between two pictures. */
const RAIN = 2_000;
const HOLE = 75 * MIN;
/**
 * The pictures the film can stand on. `wet`: how many pixels of each hold rain, undefined where
 * it never came. The archive answers for a scan it never got with an empty picture: one of those
 * in the middle of a storm is left out, and the pictures around it bridge it.
 */
export function standing(
  times: number[],
  wet: (number | undefined)[],
): number[] {
  return times.filter((_, i) => {
    if (wet[i] === undefined) return false;
    if (wet[i]) return true;
    let a = i;
    while (a >= 0 && !wet[a]) a--;
    let b = i;
    while (b < times.length && !wet[b]) b++;
    return !(
      a >= 0 &&
      b < times.length &&
      times[b] - times[a] <= HOLE &&
      Math.min(wet[a]!, wet[b]!) > RAIN
    );
  });
}
/** The second of film near `sec` whose clock reads `t`. */
function nearest(f: TFilm, t: number, sec: number) {
  const p = partAt(f.parts, sec);
  let a = Math.ceil(p.a * HZ);
  let b = Math.min(f.n - 1, Math.floor(p.b * HZ));
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (f.time[m] <= t) a = m;
    else b = m;
  }
  return Math.min(p.b - 0.06, Math.max(p.a + 0.06, a / HZ));
}

/** The storm at the moment it came closest to a target, up close: nine sharp tiles around the two. */
export function closeUp(
  f: TFilm,
  lane: number,
): { t: number; region: Region } | null {
  const s = f.lanes[lane].best;
  const h = s.to;
  if (!h || h.mi > 260) return null;
  const x = (mercX(s.lon) + mercX(h.r.lo)) / 2;
  const y = (mercY(s.lat) + mercY(h.r.la)) / 2;
  const z = h.mi < 90 ? 8 : 7;
  const w = 1.5 / 2 ** z;
  const q = cover(x - w, y - w, x + w - 1e-9, y + w - 1e-9, z);
  return { t: snap(h.r.t), region: q };
}

/** The two pictures a moment lies between and how far it is from one to the other. */
export function between(times: number[], t: number) {
  if (!times.length) return null;
  let i = 0;
  while (i < times.length - 1 && times[i + 1] <= t) i++;
  const j = Math.min(times.length - 1, i + 1);
  const k = j === i ? 0 : (t - times[i]) / (times[j] - times[i]);
  return { i, j, k: Math.max(0, Math.min(1, k)) };
}
