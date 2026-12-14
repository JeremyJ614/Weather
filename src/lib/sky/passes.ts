import {
  degreesLat,
  degreesLong,
  ecfToLookAngles,
  eciToEcf,
  eciToGeodetic,
  gstime,
  propagate,
  twoline2satrec,
  type SatRec,
} from "satellite.js";
import { sunPosition } from "./astro";

/**
 * Satellite passes over a place (Space Station & Satellite Passes page): an orbit from its two line
 * elements (SGP4, satellite.js), looked at from the ground every step, each pass refined to the
 * second. A pass is visible to the eye when the satellite is in sunlight, the sky is dark (sun
 * 6 degrees down or more) and it climbs 10 degrees or more.
 */
export type Tle = { id: number; name: string; l1: string; l2: string };
export type Here = { lat: number; lon: number; km?: number };
export type PathPoint = { t: number; az: number; el: number; lit: boolean };
export type Pass = {
  id: number;
  name: string;
  rise: { t: number; az: number };
  peak: { t: number; az: number; el: number };
  set: { t: number; az: number };
  /** The part seen by eye (sunlit, dark sky, 10 degrees up), or null when none. */
  seen: {
    from: number;
    to: number;
    az0: number;
    az1: number;
    el0: number;
    el1: number;
  } | null;
  /** Estimated magnitude at the peak (smaller is brighter), where the satellite's size is known. */
  mag: number | null;
  path: PathPoint[];
};

/** How bright a satellite is at 1,000 km, half lit (Heavens-Above's intrinsic magnitudes). */
export const STD_MAG: Record<number, number> = {
  25544: -1.8, // ISS
  48274: -1.1, // Tiangong (Tianhe and its modules)
  20580: 2.2, // Hubble
};

export const NAMES: Record<number, string> = {
  25544: "International Space Station",
  48274: "Tiangong Space Station",
  20580: "Hubble Space Telescope",
};

const RAD = Math.PI / 180;
const RE = 6371;

/** The sun's direction in the same frame as the orbit (km, low precision is plenty for shadows). */
export function sunEci(ms: number) {
  const n = ms / 86_400_000 + 2440587.5 - 2451545;
  const L = (280.46 + 0.9856474 * n) * RAD;
  const g = (357.528 + 0.9856003 * n) * RAD;
  const lam = L + (1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const eps = (23.439 - 0.0000004 * n) * RAD;
  const r =
    (1.00014 - 0.01671 * Math.cos(g) - 0.00014 * Math.cos(2 * g)) *
    149_597_870.7;
  return {
    x: r * Math.cos(lam),
    y: r * Math.cos(eps) * Math.sin(lam),
    z: r * Math.sin(eps) * Math.sin(lam),
  };
}

type V = { x: number; y: number; z: number };
const dot = (a: V, b: V) => a.x * b.x + a.y * b.y + a.z * b.z;
const len = (a: V) => Math.sqrt(dot(a, a));

/** Is a satellite at `p` (km) in sunlight? Earth's shadow as a cylinder. */
export function sunlit(p: V, sun: V) {
  const s = len(sun);
  const k = dot(p, sun) / s;
  if (k > 0) return true;
  const perp = Math.sqrt(Math.max(0, dot(p, p) - k * k));
  return perp > RE;
}

export const satrec = (t: Tle) => twoline2satrec(t.l1, t.l2);

/** Where the satellite is and how it looks from `here` at `ms`; null when the orbit can't be worked out. */
export function look(rec: SatRec, here: Here, ms: number) {
  const d = new Date(ms);
  const pv = propagate(rec, d);
  const p = pv?.position;
  if (!p || typeof p === "boolean") return null;
  const gmst = gstime(d);
  const la = ecfToLookAngles(
    {
      latitude: here.lat * RAD,
      longitude: here.lon * RAD,
      height: here.km ?? 0.2,
    },
    eciToEcf(p, gmst),
  );
  return {
    az: (la.azimuth / RAD + 360) % 360,
    el: la.elevation / RAD,
    km: la.rangeSat,
    p,
  };
}

/** The point on the ground under the satellite. */
export function under(rec: SatRec, ms: number) {
  const d = new Date(ms);
  const pv = propagate(rec, d);
  const p = pv?.position;
  if (!p || typeof p === "boolean") return null;
  const g = eciToGeodetic(p, gstime(d));
  return {
    lat: degreesLat(g.latitude),
    lon: degreesLong(g.longitude),
    km: g.height,
  };
}

/** Magnitude from the standard magnitude, range and the angle between the sun and the observer. */
function magnitude(std: number, sat: V, obsToSat: V, sun: V, km: number) {
  const toSun = { x: sun.x - sat.x, y: sun.y - sat.y, z: sun.z - sat.z };
  const toObs = { x: -obsToSat.x, y: -obsToSat.y, z: -obsToSat.z };
  const c = dot(toSun, toObs) / (len(toSun) * len(toObs));
  const phi = Math.acos(Math.max(-1, Math.min(1, c)));
  const f = (Math.sin(phi) + (Math.PI - phi) * Math.cos(phi)) / Math.PI;
  return std + 5 * Math.log10(km / 1000) - 2.5 * Math.log10(Math.max(1e-4, f));
}

/** The observer's position in the orbit's frame (spherical Earth, enough for the phase angle). */
function observerEci(here: Here, ms: number): V {
  const th = gstime(new Date(ms)) + here.lon * RAD;
  const r = RE + (here.km ?? 0.2);
  return {
    x: r * Math.cos(here.lat * RAD) * Math.cos(th),
    y: r * Math.cos(here.lat * RAD) * Math.sin(th),
    z: r * Math.sin(here.lat * RAD),
  };
}

/** Bisect a crossing of the horizon between two times (to about a second). */
function cross(rec: SatRec, here: Here, a: number, b: number, up: boolean) {
  for (let i = 0; i < 14 && b - a > 1000; i++) {
    const m = (a + b) / 2;
    const el = look(rec, here, m)?.el ?? -90;
    if (el >= 0 === up) b = m;
    else a = m;
  }
  return up ? b : a;
}

/**
 * Every pass of one satellite over `here` between `from` and `to` that climbs at least `min`
 * degrees. `step` is the search step (a pass above the horizon lasts several of them).
 */
export function passes(
  t: Tle,
  here: Here,
  from: number,
  to: number,
  o: { min?: number; step?: number; detail?: number } = {},
): Pass[] {
  const rec = satrec(t);
  const min = o.min ?? 10;
  const step = o.step ?? 60_000;
  const out: Pass[] = [];
  let prev = look(rec, here, from)?.el ?? -90;
  let start = prev >= 0 ? from : 0;
  for (let ms = from + step; ms <= to; ms += step) {
    const el = look(rec, here, ms)?.el;
    if (el == null) break;
    if (prev < 0 && el >= 0) start = cross(rec, here, ms - step, ms, true);
    if (prev >= 0 && el < 0 && start) {
      const end = cross(rec, here, ms - step, ms, false);
      const p = build(rec, t, here, start, end, o.detail ?? 10_000);
      if (p && p.peak.el >= min) out.push(p);
      start = 0;
    }
    prev = el;
  }
  return out;
}

function build(
  rec: SatRec,
  t: Tle,
  here: Here,
  a: number,
  b: number,
  dt: number,
): Pass | null {
  const path: PathPoint[] = [];
  let peak = { t: a, az: 0, el: -90 };
  let seen: Pass["seen"] = null;
  let magAt: { p: V; km: number; t: number } | null = null;
  for (
    let ms = a;
    ms <= b + 1;
    ms += Math.max(1000, Math.min(dt, (b - a) / 6))
  ) {
    const l = look(rec, here, ms);
    if (!l) return null;
    const lit = sunlit(l.p, sunEci(ms));
    const dark = sunPosition(new Date(ms), here.lat, here.lon).altitude <= -6;
    path.push({ t: ms, az: l.az, el: l.el, lit });
    if (l.el > peak.el) peak = { t: ms, az: l.az, el: l.el };
    if (lit && dark && l.el >= 10) {
      if (!seen)
        seen = { from: ms, to: ms, az0: l.az, az1: l.az, el0: l.el, el1: l.el };
      else Object.assign(seen, { to: ms, az1: l.az, el1: l.el });
      if (!magAt || l.el >= peak.el) magAt = { p: l.p, km: l.km, t: ms };
    }
  }
  // The peak to the second.
  for (const d of [-8000, -4000, -2000, -1000, 1000, 2000, 4000, 8000]) {
    const l = look(rec, here, peak.t + d);
    if (l && l.el > peak.el) peak = { t: peak.t + d, az: l.az, el: l.el };
  }
  const std = STD_MAG[t.id];
  let mag: number | null = null;
  if (std != null && magAt) {
    const obs = observerEci(here, magAt.t);
    const rel = {
      x: magAt.p.x - obs.x,
      y: magAt.p.y - obs.y,
      z: magAt.p.z - obs.z,
    };
    mag =
      Math.round(magnitude(std, magAt.p, rel, sunEci(magAt.t), magAt.km) * 10) /
      10;
  }
  const r0 = path[0];
  const r1 = path[path.length - 1];
  return {
    id: t.id,
    name: NAMES[t.id] ?? t.name,
    rise: { t: a, az: r0.az },
    peak,
    set: { t: b, az: r1.az },
    seen,
    mag,
    path,
  };
}

/** Plain words for how bright: "Very bright" down to "Faint". */
export function brightWord(mag: number | null) {
  if (mag == null) return null;
  return mag <= -2.5
    ? "Brilliant"
    : mag <= -1
      ? "Very bright"
      : mag <= 1
        ? "Bright"
        : mag <= 3
          ? "Easy to see"
          : "Faint";
}

/** A score for a visible pass from 0 to 100: height, brightness, length and clouds. */
export function passScore(p: Pass, cloud: number | null) {
  if (!p.seen) return 0;
  const high = Math.min(1, p.peak.el / 70);
  const long = Math.min(1, (p.seen.to - p.seen.from) / 300_000);
  const bright =
    p.mag == null ? 0.55 : Math.min(1, Math.max(0, (3 - p.mag) / 5));
  const sky = cloud == null ? 0.8 : 1 - Math.min(1, cloud / 100);
  return Math.round(
    (0.35 * high + 0.25 * long + 0.4 * bright) * (0.25 + 0.75 * sky) * 100,
  );
}
