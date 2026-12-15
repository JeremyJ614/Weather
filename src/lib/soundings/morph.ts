/**
 * The Sounding Morph (W4-26), the pure part: which forecast hours make "morning to evening" at a
 * place, and one profile blended between two hours so the Skew-T and hodograph glide instead of
 * jumping. Blending happens on the first hour's pressure levels: the second hour's temperature,
 * dew point, height and wind (as u and v, so a veering wind turns instead of flipping) are read
 * at the same pressure by log pressure interpolation.
 */
import type { Level } from "./thermo";

/** Sun time (hours, 0 to 24) at a longitude for a valid time: close to local clock time. */
export function solarHour(valid: string, lon: number) {
  const d = new Date(valid);
  const h = d.getUTCHours() + d.getUTCMinutes() / 60 + lon / 15;
  return ((h % 24) + 24) % 24;
}

/**
 * The hours from morning (sun time `from`, default 7) to evening (`to`, default 21) around the
 * `pivot` hour (the hour storms should get going), at most `max` of them. When the run starts
 * after morning it starts at the run's first hour.
 */
export function dayWindow(
  hours: { valid: string }[],
  pivot: number,
  lon: number,
  o: { from?: number; to?: number; max?: number } = {},
): [number, number] {
  const from = o.from ?? 7;
  const to = o.to ?? 21;
  const max = o.max ?? 15;
  if (!hours.length) return [0, 0];
  const p = Math.max(0, Math.min(hours.length - 1, pivot));
  const sh = (i: number) => solarHour(hours[i].valid, lon);
  let a = p;
  // Walk back while the earlier hour is the same day (sun time still falling) and after morning.
  while (a > 0 && sh(a) > from && sh(a - 1) < sh(a) && p - a < max - 1) a--;
  let b = p;
  while (
    b < hours.length - 1 &&
    sh(b) < to &&
    sh(b + 1) > sh(b) &&
    b - a < max - 1
  )
    b++;
  // A short day still gets a few hours to morph through.
  while (b - a < 3 && b < hours.length - 1) b++;
  while (b - a < 3 && a > 0) a--;
  return [a, b];
}

const uv = (dir: number, kt: number) => {
  const r = (dir * Math.PI) / 180;
  return [-kt * Math.sin(r), -kt * Math.cos(r)] as const;
};
const dirKt = (u: number, v: number) => {
  const kt = Math.hypot(u, v);
  const dir = ((Math.atan2(-u, -v) * 180) / Math.PI + 360) % 360;
  return [Math.round(dir), Math.round(kt * 10) / 10] as const;
};

type Row = {
  p: number;
  z: number;
  t: number;
  td: number | null;
  u: number | null;
  v: number | null;
};

/** A profile's values at pressure `p` (log pressure interpolation; clamped at the ends). */
export function readAt(L: Level[], p: number): Row {
  const row = (l: Level): Row => {
    const w = l[4] != null && l[5] != null ? uv(l[4], l[5]) : null;
    return {
      p: l[0],
      z: l[1],
      t: l[2],
      td: l[3],
      u: w ? w[0] : null,
      v: w ? w[1] : null,
    };
  };
  if (p >= L[0][0]) return row(L[0]);
  if (p <= L[L.length - 1][0]) return row(L[L.length - 1]);
  let i = 1;
  while (i < L.length - 1 && L[i][0] > p) i++;
  const a = row(L[i - 1]);
  const b = row(L[i]);
  const k = Math.log(a.p / p) / Math.log(a.p / b.p);
  const mix = (x: number | null, y: number | null) =>
    x == null || y == null ? (k < 0.5 ? x : y) : x + (y - x) * k;
  return {
    p,
    z: a.z + (b.z - a.z) * k,
    t: a.t + (b.t - a.t) * k,
    td: mix(a.td, b.td),
    u: mix(a.u, b.u),
    v: mix(a.v, b.v),
  };
}

/** `k` (0 to 1) of the way from profile A to profile B, on A's pressure levels. */
export function blendLevels(A: Level[], B: Level[], k: number): Level[] {
  if (k <= 0 || !B.length) return A;
  if (k >= 1 || !A.length) return B;
  const sameGrid =
    A.length === B.length && A.every((l, i) => Math.abs(l[0] - B[i][0]) < 0.5);
  return A.map((l, i) => {
    const b = sameGrid ? readAt([B[i]], B[i][0]) : readAt(B, l[0]);
    const a = readAt([l], l[0]);
    const lerp = (x: number, y: number) => x + (y - x) * k;
    const td = a.td == null ? b.td : b.td == null ? a.td : lerp(a.td, b.td);
    let dir: number | null = l[4];
    let kt: number | null = l[5];
    if (a.u != null && a.v != null && b.u != null && b.v != null)
      [dir, kt] = dirKt(lerp(a.u, b.u), lerp(a.v, b.v));
    return [
      sameGrid ? lerp(l[0], B[i][0]) : l[0],
      lerp(a.z, b.z),
      lerp(a.t, b.t),
      td,
      dir,
      kt,
    ] as Level;
  });
}

export type MorphHour = {
  cape: number;
  cin: number;
  shear6: number;
  srh1: number;
};
export type MorphMoments = {
  /** Index (within the window) of the hour the cap breaks, if it does. */
  capBreak: number | null;
  /** The hour fuel peaks. */
  peak: number;
  /** The hour low level spin first gets strong, if it does. */
  spin: number | null;
};

/** The moments the morph calls out, from each hour's numbers. */
export function moments(h: MorphHour[]): MorphMoments {
  let peak = 0;
  h.forEach((x, i) => {
    if (x.cape > h[peak].cape) peak = i;
  });
  let capBreak: number | null = null;
  let held = false;
  for (let i = 0; i < h.length; i++) {
    if (h[i].cin <= -50) held = true;
    else if (held && h[i].cin > -25 && h[i].cape >= 250) {
      capBreak = i;
      break;
    }
  }
  let spin: number | null = null;
  if (h.length && h[0].srh1 < 100)
    for (let i = 1; i < h.length; i++)
      if (h[i].srh1 >= 150) {
        spin = i;
        break;
      }
  return { capBreak, peak, spin };
}

/** A plain word for how strong the cap is (CIN in J/kg, negative). */
export function capWord(cin: number) {
  if (cin <= -150) return "Locked";
  if (cin <= -75) return "Strong";
  if (cin <= -25) return "Weakening";
  return "Broken";
}
