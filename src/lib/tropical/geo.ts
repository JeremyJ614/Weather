/**
 * Track geometry for every tropical map (A2, 2026-12-08). Pure, so it is tested alone.
 *
 * Two things used to send a model's track flying round the world or dropping a mark at the
 * equator: a fix with no real position (a model that has nothing to say writes 0N 0W, "Null
 * Island"), and a track crossing the date line (179E then 179W is 358 degrees apart on paper,
 * so a straight line between them, or an animation along it, sweeps across the whole map).
 */
export type Fix = { lat: number; lon: number };

/** Is this a real position? Rejects NaN, off-the-globe values and the 0N 0E placeholder. */
export function validFix(lat: number, lon: number): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 360) return false;
  return !(Math.abs(lat) < 0.05 && Math.abs(lon) < 0.05);
}

/** A longitude brought back into -180..180. */
export function wrapLon(lon: number): number {
  return ((((lon + 180) % 360) + 360) % 360) - 180;
}

/**
 * Longitudes made continuous along a track, so one crossing the date line is drawn across it
 * rather than all the way round the world. With `near`, the first one is also moved to the
 * same side of the globe as that longitude, so tracks that start either side of the line
 * share one frame.
 */
export function unwrap(lons: number[], near?: number): number[] {
  const out: number[] = [];
  for (const x of lons) {
    let v = x;
    const prev = out.length ? out[out.length - 1] : near;
    if (prev !== undefined) {
      while (v - prev > 180) v -= 360;
      while (prev - v > 180) v += 360;
    }
    out.push(v);
  }
  return out;
}

const R = Math.PI / 180;
/** Great-circle distance in nautical miles (date-line safe: it works on angles). */
export function nmBetween(a: Fix, b: Fix): number {
  const h =
    Math.sin(((b.lat - a.lat) * R) / 2) ** 2 +
    Math.cos(a.lat * R) *
      Math.cos(b.lat * R) *
      Math.sin(((b.lon - a.lon) * R) / 2) ** 2;
  return 2 * 3440.065 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The fastest a storm's centre may move between two fixes (knots); anything faster is a bad fix. */
export const MAX_MOTION_KT = 110;

/**
 * Drops fixes that cannot be real: a jump no storm could make between two forecast hours.
 * Points are in time order with `tau` hours. A bad fix is skipped and the next is judged
 * against the last good one.
 */
export function dropJumps<T extends Fix & { tau: number }>(points: T[]): T[] {
  const out: T[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (last) {
      const hours = Math.max(1, Math.abs(p.tau - last.tau));
      if (nmBetween(last, p) / hours > MAX_MOTION_KT) continue;
    }
    out.push(p);
  }
  return out;
}

/**
 * Makes every track and the best track share one longitude frame (continuous along each,
 * all on the side of the globe the storm is on). Returns new arrays.
 */
export function alignTracks<
  P extends Fix,
  T extends { points: P[] },
  B extends Fix,
>(tracks: T[], best: B[]): { tracks: T[]; best: B[] } {
  const ref = best.length
    ? best[best.length - 1].lon
    : (tracks[0]?.points[0]?.lon ?? 0);
  const fixed = <X extends Fix>(list: X[]): X[] => {
    const lons = unwrap(
      list.map((p) => p.lon),
      ref,
    );
    return list.map((p, i) => ({ ...p, lon: lons[i] }));
  };
  return {
    tracks: tracks.map((t) => ({ ...t, points: fixed(t.points) })),
    best: fixed(best),
  };
}
