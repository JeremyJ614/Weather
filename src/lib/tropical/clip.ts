/**
 * The Hurricane Track and Cone video's numbers (Jay's Social Corner, upgrade list Z2 14): the
 * National Hurricane Center's forecast cone, built the way NHC builds it, and how the forecast
 * did against the storm's real (best) track. Pure, so the scene, the route and the tests share it.
 */
import { addHours, nm, type Best } from "./atcf";

/** The forecast hours NHC gives a cone radius for (0 is the storm's own position). */
export const CONE_TAUS = [0, 12, 24, 36, 48, 60, 72, 96, 120] as const;
/**
 * The 2/3 probability circle radii in nautical miles, from NHC's "Definition of the NHC Track
 * Forecast Cone" (2026 cone, built from forecast errors in 2021 to 2025): two thirds of the time
 * the storm's center stays inside the circle at that hour. Index matches `CONE_TAUS`.
 */
const ATLANTIC = [0, 25, 39, 49, 62, 77, 95, 134, 200];
const PACIFIC = [0, 25, 37, 48, 56, 66, 78, 106, 138];

export type ConeBasin = "al" | "pac";
export const coneBasin = (id: string): ConeBasin =>
  id.toLowerCase().startsWith("al") ? "al" : "pac";

/** The cone's radius at any forecast hour (straight lines between NHC's published hours). */
export function coneRadius(tau: number, basin: ConeBasin): number {
  const r = basin === "al" ? ATLANTIC : PACIFIC;
  const last = CONE_TAUS.length - 1;
  if (tau <= 0) return r[0];
  if (tau >= CONE_TAUS[last]) return r[last];
  let i = 0;
  while (CONE_TAUS[i + 1] < tau) i++;
  const f = (tau - CONE_TAUS[i]) / (CONE_TAUS[i + 1] - CONE_TAUS[i]);
  return r[i] + (r[i + 1] - r[i]) * f;
}

export type FcPoint = { tau: number; lat: number; lon: number; kt: number };

/** Longitudes made continuous across the date line, starting from the first point's. */
function unwrapped(pts: FcPoint[]): number[] {
  const out: number[] = [];
  pts.forEach((p, i) => {
    if (!i) return void out.push(p.lon);
    let d = p.lon - pts[i - 1].lon;
    while (d > 180) d -= 360;
    while (d < -180) d += 360;
    out.push(out[i - 1] + d);
  });
  return out;
}

/**
 * The forecast track at any hour: a smooth curve through NHC's points (a cubic curve in position
 * and a straight line in wind), so the cone and the storm marker glide instead of kinking at each
 * point. Hours before the first or past the last point stay on the ends.
 */
export function sampleTrack(pts: FcPoint[], tau: number): FcPoint {
  const n = pts.length;
  if (tau <= pts[0].tau) return { ...pts[0], tau };
  if (tau >= pts[n - 1].tau) return { ...pts[n - 1], tau };
  const lon = unwrapped(pts);
  let i = 0;
  while (pts[i + 1].tau < tau) i++;
  const t0 = pts[i].tau;
  const t1 = pts[i + 1].tau;
  const s = (tau - t0) / (t1 - t0);
  const slope = (a: number[], k: number) => {
    const lo = Math.max(0, k - 1);
    const hi = Math.min(n - 1, k + 1);
    return (a[hi] - a[lo]) / (pts[hi].tau - pts[lo].tau);
  };
  const hermite = (a: number[]) => {
    const h = t1 - t0;
    const s2 = s * s;
    const s3 = s2 * s;
    return (
      (2 * s3 - 3 * s2 + 1) * a[i] +
      (s3 - 2 * s2 + s) * h * slope(a, i) +
      (-2 * s3 + 3 * s2) * a[i + 1] +
      (s3 - s2) * h * slope(a, i + 1)
    );
  };
  let lo = hermite(lon);
  while (lo > 180) lo -= 360;
  while (lo < -180) lo += 360;
  return {
    tau,
    lat: hermite(pts.map((p) => p.lat)),
    lon: lo,
    kt: pts[i].kt + (pts[i + 1].kt - pts[i].kt) * s,
  };
}

export type Circle = { tau: number; lat: number; lon: number; nm: number };

/** The cone as circles along the track every `step` hours; their union is the cone. */
export function coneCircles(
  pts: FcPoint[],
  basin: ConeBasin,
  step = 3,
): Circle[] {
  const end = pts[pts.length - 1].tau;
  const out: Circle[] = [];
  for (let t = 0; t <= end + 1e-6; t += step) {
    const p = sampleTrack(pts, Math.min(t, end));
    out.push({
      tau: p.tau,
      lat: p.lat,
      lon: p.lon,
      nm: coneRadius(p.tau, basin),
    });
  }
  return out;
}

export type Check = {
  tau: number;
  /** The best-track fix at that hour, or null if the storm had ended by then. */
  actual: { lat: number; lon: number; kt: number } | null;
  /** How far the forecast point was from where the storm's center really was. */
  errNm: number | null;
  radiusNm: number;
  inside: boolean | null;
  fcKt: number;
};

/** Each forecast hour against the storm's best-track position at that hour. */
export function verify(
  pts: FcPoint[],
  cycle: string,
  best: Map<string, Best>,
  basin: ConeBasin,
): Check[] {
  return pts
    .filter((p) => p.tau > 0)
    .map((p) => {
      const a = best.get(addHours(cycle, p.tau)) ?? null;
      const err = a ? nm(p, a) : null;
      const radiusNm = coneRadius(p.tau, basin);
      return {
        tau: p.tau,
        actual: a ? { lat: a.lat, lon: a.lon, kt: a.kt } : null,
        errNm: err == null ? null : Math.round(err),
        radiusNm,
        inside: err == null ? null : err <= radiusNm,
        fcKt: p.kt,
      };
    });
}

/** Whole miles from nautical miles. */
export const miles = (n: number) => Math.round(n * 1.15078);

/** Wind in mph, rounded to the nearest 5 as NHC's advisories do. */
export const windMph = (kt: number) => Math.round((kt * 1.15078) / 5) * 5;

/** The forecast cycles on file for OFCL (NHC's own forecast), newest last. */
export function ofclCycles(
  rows: {
    tech: string;
    dtg: string;
    tau: number;
    lat: number;
    lon: number;
    kt: number;
  }[],
): { dtg: string; points: FcPoint[] }[] {
  const by = new Map<string, FcPoint[]>();
  for (const r of rows) {
    // NHC's own forecast, at the hours its cone is drawn for (the interim 3-hour fix is left out).
    if (r.tech !== "OFCL" || !(CONE_TAUS as readonly number[]).includes(r.tau))
      continue;
    by.set(r.dtg, [
      ...(by.get(r.dtg) ?? []),
      { tau: r.tau, lat: r.lat, lon: r.lon, kt: r.kt },
    ]);
  }
  return [...by]
    .map(([dtg, points]) => ({
      dtg,
      points: points.sort((a, b) => a.tau - b.tau),
    }))
    .filter((c) => c.points.length > 2 && c.points[0].tau === 0)
    .sort((a, b) => a.dtg.localeCompare(b.dtg));
}

/**
 * Which forecast to show for a storm that is over: the one whose five days end about a day and a
 * half after the storm's peak, so the video catches the forecast's big calls (where it would go,
 * how strong it would get) and then shows what really happened. Only forecasts that ran at least
 * four days and have real positions to compare against qualify.
 */
export function pickCycle(
  cycles: { dtg: string; points: FcPoint[] }[],
  best: Map<string, Best>,
  peakDtg: string,
): { dtg: string; points: FcPoint[] } | null {
  const hrs = (dtg: string) =>
    Date.UTC(
      +dtg.slice(0, 4),
      +dtg.slice(4, 6) - 1,
      +dtg.slice(6, 8),
      +dtg.slice(8, 10),
    ) / 3_600_000;
  let top: { dtg: string; points: FcPoint[] } | null = null;
  let gap = Infinity;
  for (const c of cycles) {
    const last = c.points[c.points.length - 1].tau;
    if (last < 96) continue;
    const seen = c.points.filter(
      (p) => p.tau > 0 && best.has(addHours(c.dtg, p.tau)),
    ).length;
    if (seen < 4) continue;
    const g = Math.abs(hrs(c.dtg) + 84 - hrs(peakDtg));
    if (g < gap) {
      gap = g;
      top = c;
    }
  }
  return top;
}
