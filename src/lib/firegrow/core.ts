/**
 * Wildfire Growth Map (W4-24), the pure parts: the satellite fire detections that belong to one
 * fire, grouped by day, and the acres shown each day (the official total shared out by how much
 * of the fire's detected area had burned by then).
 */
/** [lat, lon, ms, fire radiative power (MW)]. */
export type Hot = [number, number, number, number];

/** The box around a fire's perimeter rings (or around its origin when there is none). */
export function boxOf(
  rings: [number, number][][],
  lat: number,
  lon: number,
  acres: number,
): [number, number, number, number] {
  const pts = rings.flat();
  if (!pts.length) {
    const r =
      Math.max(0.05, Math.sqrt((acres * 4047) / Math.PI) / 111_000) * 1.4;
    return [
      lon - r / Math.cos((lat * Math.PI) / 180),
      lat - r,
      lon + r / Math.cos((lat * Math.PI) / 180),
      lat + r,
    ];
  }
  let w = 180,
    s = 90,
    e = -180,
    n = -90;
  for (const [x, y] of pts) {
    w = Math.min(w, x);
    e = Math.max(e, x);
    s = Math.min(s, y);
    n = Math.max(n, y);
  }
  return [w, s, e, n];
}

/** Detections inside the box (padded by `pad` degrees), oldest first. */
export function within(
  hot: Hot[],
  box: [number, number, number, number],
  pad = 0.03,
): Hot[] {
  return hot
    .filter(
      (h) =>
        h[1] >= box[0] - pad &&
        h[1] <= box[2] + pad &&
        h[0] >= box[1] - pad &&
        h[0] <= box[3] + pad,
    )
    .sort((a, b) => a[2] - b[2]);
}

/** UTC day keys from the first detection to the last. */
export function daysOf(hot: Hot[]): string[] {
  if (!hot.length) return [];
  const a = Date.parse(new Date(hot[0][2]).toISOString().slice(0, 10));
  const z = Date.parse(
    new Date(hot[hot.length - 1][2]).toISOString().slice(0, 10),
  );
  const out: string[] = [];
  for (let t = a; t <= z; t += 864e5)
    out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

/**
 * Acres to show at the end of each day: new ground (0.004 degree cells seen burning for the first
 * time) shared out of the official total, so the count ends on the official number.
 */
export function acresByDay(
  hot: Hot[],
  days: string[],
  total: number,
): number[] {
  const seen = new Set<string>();
  const fresh = days.map(() => 0);
  for (const h of hot) {
    const k = `${Math.round(h[0] / 0.004)}:${Math.round(h[1] / 0.004)}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const d = days.indexOf(new Date(h[2]).toISOString().slice(0, 10));
    if (d >= 0) fresh[d]++;
  }
  const all = fresh.reduce((a, b) => a + b, 0) || 1;
  let run = 0;
  return fresh.map((f) => {
    run += f;
    return Math.round((run / all) * total);
  });
}

/** Compass words for a wind direction (where it blows from). */
export function compass(deg: number) {
  return [
    "north",
    "northeast",
    "east",
    "southeast",
    "south",
    "southwest",
    "west",
    "northwest",
  ][Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}
