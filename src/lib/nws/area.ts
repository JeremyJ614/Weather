/**
 * Where a point sits against a warning's polygon (W5-20), shared by the push worker and the pages.
 * Pure geometry, no server-only imports.
 */
export type Geometry =
  | { type: "Polygon"; coordinates: number[][][] }
  | { type: "MultiPolygon"; coordinates: number[][][][] };

/** Odd-even ray test across every ring, so holes count as outside. */
export function inside(g: Geometry, lon: number, lat: number) {
  const polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
  let hit = false;
  for (const rings of polys)
    for (const ring of rings)
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i];
        const [xj, yj] = ring[j];
        if (
          yi > lat !== yj > lat &&
          lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi
        )
          hit = !hit;
      }
  return hit;
}

/**
 * How far outside a warning polygon still counts as in it.
 *
 * A saved place is a point rounded to a block or two and a polygon edge is drawn by a forecaster
 * to a few kilometers, so a place on the edge gets the alert. Anything farther out does not.
 */
export const EDGE_KM = 1.5;

/** Kilometers from a point to the nearest edge of any ring (flat-earth, fine over a few km). */
export function edgeKm(g: Geometry, lon: number, lat: number) {
  const polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
  const kx = 111.32 * Math.cos((lat * Math.PI) / 180);
  const ky = 110.57;
  let best = Infinity;
  for (const rings of polys)
    for (const ring of rings)
      for (let i = 1; i < ring.length; i++) {
        const ax = (ring[i - 1][0] - lon) * kx;
        const ay = (ring[i - 1][1] - lat) * ky;
        const dx = (ring[i][0] - ring[i - 1][0]) * kx;
        const dy = (ring[i][1] - ring[i - 1][1]) * ky;
        const len2 = dx * dx + dy * dy;
        const t = len2
          ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2))
          : 0;
        best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
      }
  return best;
}

/** Whether a place is in the warned area: inside the polygon, or on its edge. */
export function inWarnedArea(g: Geometry, lon: number, lat: number) {
  return inside(g, lon, lat) || edgeKm(g, lon, lat) <= EDGE_KM;
}
