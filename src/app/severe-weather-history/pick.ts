import { H, W } from "@/features/maps/UsMap";
import { unproject } from "@/lib/map/usAlbers";

/**
 * Picking on the history maps (owner's Fix list #44, item 1): which tornado track or warning a
 * tap landed on, the box that fits everything picked, and where things are in words.
 */
const cache = new Map<string, number[][]>();

/** A path's rings (or lines) as flat [x0, y0, x1, y1, …] lists, one per M. */
export function rings(d: string): number[][] {
  let r = cache.get(d);
  if (r) return r;
  r = d
    .split(/[Mm]/)
    .filter((x) => x.trim())
    .map((x) => (x.match(/-?\d+(\.\d+)?/g) ?? []).map(Number));
  if (cache.size > 4000) cache.clear();
  cache.set(d, r);
  return r;
}

/** Distance from (x, y) to the nearest segment of a line path. */
export function distTo(d: string, x: number, y: number) {
  let best = Infinity;
  for (const p of rings(d)) {
    if (p.length === 2) best = Math.min(best, Math.hypot(p[0] - x, p[1] - y));
    for (let i = 0; i + 3 < p.length; i += 2) {
      const [ax, ay, bx, by] = [p[i], p[i + 1], p[i + 2], p[i + 3]];
      const dx = bx - ax;
      const dy = by - ay;
      const t = Math.max(
        0,
        Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)),
      );
      best = Math.min(best, Math.hypot(ax + t * dx - x, ay + t * dy - y));
    }
  }
  return best;
}

/** Whether (x, y) is inside a filled path (even-odd, so holes stay out). */
export function inside(d: string, x: number, y: number) {
  let hit = false;
  for (const p of rings(d))
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
      const [xi, yi, xj, yj] = [p[i], p[i + 1], p[j], p[j + 1]];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)
        hit = !hit;
    }
  return hit;
}

/** Area of a path's box, to prefer the smallest of overlapping warnings. */
export function boxArea(d: string) {
  const b = box([d]);
  return (b.x1 - b.x0) * (b.y1 - b.y0);
}

function box(ds: string[]) {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const d of ds)
    for (const p of rings(d))
      for (let i = 0; i + 1 < p.length; i += 2) {
        x0 = Math.min(x0, p[i]);
        x1 = Math.max(x1, p[i]);
        y0 = Math.min(y0, p[i + 1]);
        y1 = Math.max(y1, p[i + 1]);
      }
  return { x0, y0, x1, y1 };
}

/** The view that fits every picked path with room around it, in the map's shape. */
export function fitAll(ds: string[], key: string) {
  const { x0, y0, x1, y1 } = box(ds);
  const w = Math.max(10, (x1 - x0) * 1.5, ((y1 - y0) * 1.5 * W) / H);
  return {
    x: (x0 + x1) / 2 - w / 2,
    y: (y0 + y1) / 2 - (w * H) / W / 2,
    w,
    key,
  };
}

/** First and last point of a line path, and a polygon's middle, as map coordinates. */
export function ends(d: string) {
  const all = rings(d).flat();
  return {
    a: [all[0], all[1]] as const,
    b: [all[all.length - 2], all[all.length - 1]] as const,
  };
}
export function middle(d: string) {
  const { x0, y0, x1, y1 } = box([d]);
  return [(x0 + x1) / 2, (y0 + y1) / 2] as const;
}

/** "35.42° N, 97.51° W" for a map point. */
export function latLon(x: number, y: number) {
  const { lat, lon } = unproject(x, y);
  return `${Math.abs(lat).toFixed(2)}° ${lat >= 0 ? "N" : "S"}, ${Math.abs(lon).toFixed(2)}° ${lon >= 0 ? "E" : "W"}`;
}

type City = [string, number, number];
let towns: Promise<City[]> | null = null;
/** The nearest town or city to a map point (the same 12,000 places the map labels). */
export async function nearTown(x: number, y: number) {
  towns ??= fetch("/api/maps/cities?n=12000")
    .then((r) => (r.ok ? r.json() : []))
    .catch(() => []);
  let best: City | null = null;
  let bd = Infinity;
  for (const c of await towns) {
    const d = (c[1] - x) ** 2 + (c[2] - y) ** 2;
    if (d < bd) {
      bd = d;
      best = c;
    }
  }
  return best ? best[0] : null;
}
