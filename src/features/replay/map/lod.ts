/**
 * Levels of detail for the shapes an archive day draws (W4B-5).
 *
 * A surveyed contour or a warning polygon carries a vertex every few hundred
 * metres, which is right at street level and wasted when the whole state is on
 * screen: at that scale many vertices land on one pixel. Three versions of each
 * ring are made once, when the day is prepared, and the map draws the one that
 * matches its zoom. They are the same polygons in the same order, so feature
 * ids, feature state and click targets mean the same thing at every level.
 */
import type { Replayable } from "./replayable";

type Ring = [number, number][];

/** Zoom at which each coarser level stops being used. */
export const LOD_BREAKS = [7, 10] as const;

/** Tolerance in degrees of latitude for the two simplified levels. */
const TOLERANCE = [0.01, 0.0012] as const;

export type LodBand = 0 | 1 | 2;

export interface ReplayLod {
  /** Rings per band 0 and 1, parallel to `contours` and `warnings`. */
  contours: [Ring[], Ring[]];
  warnings: [Ring[], Ring[]];
}

/** Which level a zoom wants; `from` adds hysteresis so a boundary does not flicker. */
export function lodBand(zoom: number, from: LodBand | null = null): LodBand {
  const slack = 0.3;
  const [a, b] = LOD_BREAKS;
  const up = (edge: number, band: LodBand) =>
    from !== null && from > band ? zoom >= edge - slack : zoom >= edge;
  if (!up(a, 0)) return 0;
  if (!up(b, 1)) return 1;
  return 2;
}

/** Douglas-Peucker on a closed ring; never returns fewer than four points. */
export function simplifyRing(ring: Ring, tol: number): Ring {
  const n = ring.length;
  if (n <= 5) return ring;
  const open =
    ring[0]![0] === ring[n - 1]![0] && ring[0]![1] === ring[n - 1]![1];
  const pts = open ? ring.slice(0, -1) : ring;
  const m = pts.length;
  const lat0 = pts[0]![1];
  const kx = Math.cos((lat0 * Math.PI) / 180);
  const x = (i: number) => pts[i]![0] * kx;
  const y = (i: number) => pts[i]![1];

  // Split at the vertex farthest from the first so both halves have a real chord.
  let far = 1;
  let best = -1;
  for (let i = 1; i < m; i += 1) {
    const d = (x(i) - x(0)) ** 2 + (y(i) - y(0)) ** 2;
    if (d > best) {
      best = d;
      far = i;
    }
  }

  const keep = new Uint8Array(m);
  keep[0] = 1;
  keep[far] = 1;
  const t2 = tol * tol;
  const stack: [number, number][] = [
    [0, far],
    [far, m],
  ];
  while (stack.length) {
    const [lo, hi] = stack.pop()!;
    const end = hi === m ? 0 : hi;
    const ax = x(lo);
    const ay = y(lo);
    const dx = x(end) - ax;
    const dy = y(end) - ay;
    const len2 = dx * dx + dy * dy;
    let idx = -1;
    let max = t2;
    for (let i = lo + 1; i < hi; i += 1) {
      let d: number;
      if (len2 === 0) d = (x(i) - ax) ** 2 + (y(i) - ay) ** 2;
      else {
        const g = Math.max(
          0,
          Math.min(1, ((x(i) - ax) * dx + (y(i) - ay) * dy) / len2),
        );
        d = (x(i) - ax - g * dx) ** 2 + (y(i) - ay - g * dy) ** 2;
      }
      if (d > max) {
        max = d;
        idx = i;
      }
    }
    if (idx > 0) {
      keep[idx] = 1;
      stack.push([lo, idx], [idx, hi]);
    }
  }

  const out: Ring = [];
  for (let i = 0; i < m; i += 1) if (keep[i]) out.push(pts[i]!);
  if (out.length < 3) return ring;
  out.push(out[0]!);
  return out;
}

/** The two simplified versions of every contour and warning ring of a replay. */
export function buildLod(
  r: Pick<Replayable, "contours" | "warnings">,
): ReplayLod {
  const make = (rings: Ring[]): [Ring[], Ring[]] => [
    rings.map((g) => simplifyRing(g, TOLERANCE[0])),
    rings.map((g) => simplifyRing(g, TOLERANCE[1])),
  ];
  return {
    contours: make(r.contours.map((c) => c.ring)),
    warnings: make(r.warnings.map((w) => w.ring)),
  };
}
