import type { Town } from "@/lib/radar/storms";

/**
 * Every US town in a box, on the visitor's device: small squares of the Census list from
 * /api/maps/cities, each fetched once (kept a day by the browser and a week at the edge).
 */
const SIDE = 2;
const got = new Map<string, Promise<Town[]>>();

function square(lat: number, lon: number) {
  const k = `${lat},${lon}`;
  const have = got.get(k);
  if (have) return have;
  const p = fetch(`/api/maps/cities?sq=${k}`)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error("towns"))))
    .then((rows: [string, string, number, number, number][]) =>
      rows.map(([name, st, la, lo, pop]) => ({
        name,
        st,
        lat: la,
        lon: lo,
        pop,
      })),
    );
  got.set(k, p);
  p.catch(() => got.delete(k));
  return p;
}

export async function townsIn([w, s, e, n]: [
  number,
  number,
  number,
  number,
]): Promise<Town[]> {
  const all: Promise<Town[]>[] = [];
  for (let a = Math.floor(s / SIDE) * SIDE; a <= n; a += SIDE)
    for (let o = Math.floor(w / SIDE) * SIDE; o <= e; o += SIDE)
      if (a >= 16 && a <= 72 && o >= -180 && o <= -60) all.push(square(a, o));
  return (await Promise.all(all))
    .flat()
    .filter((t) => t.lat >= s && t.lat <= n && t.lon >= w && t.lon <= e);
}
