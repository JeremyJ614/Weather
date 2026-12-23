/**
 * What the clear part of a picture shows, as its four corners on the ground, clockwise from the
 * top left (lon, lat). A tilted or turned map shows a leaning shape, not a box: a reading taken
 * from the box around it could name a storm nobody can see.
 */
export type View = [number, number][];

/** Around a view: west, south, east, north. */
export function boxOf(v: View): [number, number, number, number] {
  const x = v.map((p) => p[0]);
  const y = v.map((p) => p[1]);
  return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)];
}

/** Where a level line crosses a closed shape, first to last; null when it misses. */
export function across(shape: View, y: number): [number, number] | null {
  let lo = Infinity;
  let hi = -Infinity;
  shape.forEach(([x1, y1], i) => {
    const [x2, y2] = shape[(i + 1) % shape.length];
    if (y1 === y2 || y < Math.min(y1, y2) || y > Math.max(y1, y2)) return;
    const x = x1 + ((y - y1) / (y2 - y1)) * (x2 - x1);
    lo = Math.min(lo, x);
    hi = Math.max(hi, x);
  });
  return hi >= lo ? [lo, hi] : null;
}

export function inView(v: View, lon: number, lat: number) {
  const r = across(v, lat);
  return !!r && lon >= r[0] && lon <= r[1];
}
