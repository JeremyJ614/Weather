/**
 * Snapping a leg of a drawn route to the roads (ported from the Log repo's chase builder).
 *
 * Two public routers answer from the browser (both send CORS headers), and the second is
 * tried when the first does not answer. When neither does, the leg is drawn straight and
 * marked so, never refused: the builder keeps working on bad motel Wi-Fi.
 */
import { haversine } from "@/features/replay/core/geo";

export type RouteLeg = {
  /** [lon, lat] vertices, first stop to second. */
  geometry: [number, number][];
  distanceM: number;
  snapped: "road" | "straight";
};
type At = { lat: number; lon: number };

const OSRM = "https://router.project-osrm.org/route/v1/driving";
const VALHALLA = "https://valhalla1.openstreetmap.de/route";
const round6 = (x: number) => Math.round(x * 1e6) / 1e6;
const cache = new Map<string, RouteLeg>();
/** Roads asked for at once; the rest wait their turn. */
const AT_ONCE = 4;
let busy = 0;
const line: (() => void)[] = [];

/** The same road with the points that change nothing (within `eps` degrees) left out. */
export function thinRoad(
  g: [number, number][],
  eps = 0.00012,
): [number, number][] {
  if (g.length < 3) return g;
  const keep = new Uint8Array(g.length);
  keep[0] = keep[g.length - 1] = 1;
  const stack: [number, number][] = [[0, g.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop()!;
    const [ax, ay] = g[i]!;
    const dx = g[j]![0] - ax;
    const dy = g[j]![1] - ay;
    const len2 = dx * dx + dy * dy;
    let worst = eps;
    let at = -1;
    for (let m = i + 1; m < j; m += 1) {
      const px = g[m]![0] - ax;
      const py = g[m]![1] - ay;
      const f = len2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / len2)) : 0;
      const d = Math.hypot(px - f * dx, py - f * dy);
      if (d > worst) {
        worst = d;
        at = m;
      }
    }
    if (at > 0) {
      keep[at] = 1;
      stack.push([i, at], [at, j]);
    }
  }
  return g.filter((_, i) => keep[i]);
}

async function withTimeout<T>(
  p: (signal: AbortSignal) => Promise<T>,
  ms: number,
): Promise<T> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    return await p(ctl.signal);
  } finally {
    clearTimeout(timer);
  }
}

async function osrm(a: At, b: At): Promise<RouteLeg | null> {
  const url = `${OSRM}/${a.lon},${a.lat};${b.lon},${b.lat}?overview=full&geometries=geojson`;
  return withTimeout(async (signal) => {
    const res = await fetch(url, { signal });
    if (!res.ok) return null;
    const j = (await res.json()) as {
      code: string;
      routes?: {
        geometry: { coordinates: [number, number][] };
        distance: number;
      }[];
    };
    const r = j.routes?.[0];
    if (j.code !== "Ok" || !r || r.geometry.coordinates.length < 2) return null;
    return {
      geometry: r.geometry.coordinates.map(
        ([x, y]) => [round6(x), round6(y)] as [number, number],
      ),
      distanceM: r.distance,
      snapped: "road",
    };
  }, 9000);
}

async function valhalla(a: At, b: At): Promise<RouteLeg | null> {
  const body = {
    locations: [
      { lat: a.lat, lon: a.lon },
      { lat: b.lat, lon: b.lon },
    ],
    costing: "auto",
  };
  const url = `${VALHALLA}?json=${encodeURIComponent(JSON.stringify(body))}`;
  return withTimeout(async (signal) => {
    const res = await fetch(url, { signal });
    if (!res.ok) return null;
    const j = (await res.json()) as {
      trip?: { legs: { shape: string }[]; summary: { length: number } };
    };
    if (!j.trip?.legs?.length) return null;
    const geometry = j.trip.legs.flatMap((l) => decodePolyline(l.shape, 6));
    if (geometry.length < 2) return null;
    return {
      geometry,
      distanceM: j.trip.summary.length * 1000,
      snapped: "road",
    };
  }, 9000);
}

/** A straight leg between two stops. */
export const straightLeg = (a: At, b: At): RouteLeg => ({
  geometry: [
    [a.lon, a.lat],
    [b.lon, b.lat],
  ],
  distanceM: haversine(a.lat, a.lon, b.lat, b.lon),
  snapped: "straight",
});

/** The road between two stops, or a straight line when no router answers. */
export async function routeLeg(a: At, b: At): Promise<RouteLeg> {
  const key = `${a.lon.toFixed(5)},${a.lat.toFixed(5)};${b.lon.toFixed(5)},${b.lat.toFixed(5)}`;
  const hit = cache.get(key);
  if (hit) return hit;
  if (busy >= AT_ONCE) await new Promise<void>((go) => line.push(go));
  busy += 1;
  try {
    for (const router of [osrm, valhalla]) {
      try {
        const leg = await router(a, b);
        if (leg) {
          leg.geometry = thinRoad(leg.geometry);
          cache.set(key, leg);
          return leg;
        }
      } catch {
        // Try the next one.
      }
    }
    return straightLeg(a, b);
  } finally {
    busy -= 1;
    line.shift()?.();
  }
}

/** The other way: [lon, lat] points as an encoded polyline at 1e-5 degrees. */
export function encodePolyline(g: [number, number][]): string {
  let out = "";
  let pa = 0;
  let po = 0;
  const put = (n: number) => {
    let v = n < 0 ? ~(n << 1) : n << 1;
    while (v >= 0x20) {
      out += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
      v >>= 5;
    }
    out += String.fromCharCode(v + 63);
  };
  for (const [lon, lat] of g) {
    const a = Math.round(lat * 1e5);
    const o = Math.round(lon * 1e5);
    put(a - pa);
    put(o - po);
    pa = a;
    po = o;
  }
  return out;
}

/** Google's encoded polyline format, at the given precision (Valhalla uses 6). */
export function decodePolyline(s: string, precision = 5): [number, number][] {
  const f = 10 ** precision;
  const out: [number, number][] = [];
  let i = 0;
  let lat = 0;
  let lon = 0;
  while (i < s.length) {
    for (const which of [0, 1]) {
      let shift = 0;
      let result = 0;
      let byte: number;
      do {
        byte = s.charCodeAt(i++) - 63;
        result |= (byte & 0x1f) << shift;
        shift += 5;
      } while (byte >= 0x20 && i < s.length);
      const delta = result & 1 ? ~(result >> 1) : result >> 1;
      if (which === 0) lat += delta;
      else lon += delta;
    }
    out.push([round6(lon / f), round6(lat / f)]);
  }
  return out;
}
