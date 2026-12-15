import ROWS from "./cities.json";
import { STATES } from "./search";

/** The 1,000 most populous US places with a forecast page each (W10-8, scripts/build-cities.mjs). */
export type City = {
  slug: string;
  name: string;
  st: string;
  lat: number;
  lon: number;
  pop: number;
};

export const CITIES: City[] = (
  ROWS as [string, string, string, number, number, number][]
).map(([slug, name, st, lat, lon, pop]) => ({ slug, name, st, lat, lon, pop }));

const BY = new Map(CITIES.map((c) => [c.slug, c]));
export const cityBySlug = (s: string) => BY.get(s) ?? null;

export const stateSlug = (st: string) =>
  (STATES[st] ?? st).toLowerCase().replace(/[^a-z]+/g, "-");
export const stateBySlug = (s: string) =>
  Object.keys(STATES).find((st) => stateSlug(st) === s) ?? null;

/** Miles between two points (haversine). */
export function miles(a: [number, number], b: [number, number]) {
  const r = Math.PI / 180;
  const dLat = (b[0] - a[0]) * r;
  const dLon = (b[1] - a[1]) * r;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLon / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.sqrt(h));
}

/** The closest other forecast cities. */
export function nearbyCities(c: City, n = 6) {
  return CITIES.filter((x) => x.slug !== c.slug)
    .map((x) => ({ x, d: miles([c.lat, c.lon], [x.lat, x.lon]) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, n);
}

/**
 * Miles from a point to a tornado's straight track (start a, end b as [lon, lat]), on a flat
 * local projection (fine at county scale).
 */
export function milesToTrack(
  lat: number,
  lon: number,
  a: [number, number],
  b: [number, number],
) {
  const k = Math.cos((lat * Math.PI) / 180) * 69.17;
  const P = [0, 0];
  const A = [(a[0] - lon) * k, (a[1] - lat) * 69.17];
  const B = [(b[0] - lon) * k, (b[1] - lat) * 69.17];
  const dx = B[0] - A[0];
  const dy = B[1] - A[1];
  const len = dx * dx + dy * dy;
  const t = len
    ? Math.max(0, Math.min(1, ((P[0] - A[0]) * dx + (P[1] - A[1]) * dy) / len))
    : 0;
  return Math.hypot(A[0] + t * dx, A[1] + t * dy);
}
