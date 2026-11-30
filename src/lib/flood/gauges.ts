import { norm, splitState } from "@/lib/geo/search";

/** An NWS river gauge (River Outlook search). */
export type Gauge = {
  lid: string;
  name: string;
  st: string;
  lat: number;
  lon: number;
  /** Miles from the place asked about (nearest-gauge answers only). */
  mi?: number;
};
type Row = Gauge & { key: string; river: string };

/** "Mississippi River at St. Louis" → "mississippi river": the part before the place. */
const riverOf = (key: string) =>
  key.split(
    / (?:at|near|nr|above|abv|below|blw|bl|ab|downstream|upstream) /,
  )[0];

export function parseGauges(raw: string): Row[] {
  return raw
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      const [lid, name, st, lat, lon] = l.split("|");
      const key = norm(name);
      return { lid, name, st, lat: +lat, lon: +lon, key, river: riverOf(key) };
    });
}

const strip = ({ lid, name, st, lat, lon, mi }: Row): Gauge => ({
  lid,
  name,
  st,
  lat,
  lon,
  ...(mi === undefined ? {} : { mi }),
});

/** Gauges whose name holds every word typed ("ohio river cincinnati", "arkansas river ok"). */
export function searchGauges(rows: Row[], q: string, limit = 8): Gauge[] {
  if (norm(q).length < 2) return [];
  let { city, st } = splitState(q);
  // A river that shares a state's name ("mississippi", "missouri"): the river, not the state.
  if (!city && st) {
    const all = norm(q);
    if (rows.some((r) => r.river.startsWith(all))) [city, st] = [all, null];
  }
  const words = city.split(" ").filter(Boolean);
  if (!words.length && !st) return [];
  const hits: { r: Row; score: number }[] = [];
  for (const r of rows) {
    if (st && r.st !== st) continue;
    if (!words.every((w) => r.key.includes(w))) continue;
    // The river's own name first, then the place, then shorter (main stem) names.
    const score =
      (r.river.startsWith(city) ? 4 : 0) +
      (words.every((w) => r.river.includes(w)) ? 2 : 0) +
      (/\briver\b/.test(r.river) ? 1 : 0);
    hits.push({ r, score });
  }
  return hits
    .sort((a, b) => b.score - a.score || a.r.name.length - b.r.name.length)
    .slice(0, limit)
    .map((h) => strip(h.r));
}

/** The gauges nearest a point, closest first, with the distance in miles. */
export function nearestGauges(
  rows: Row[],
  lat: number,
  lon: number,
  limit = 5,
): Gauge[] {
  const k = Math.cos((lat * Math.PI) / 180);
  return rows
    .map((r) => ({
      r,
      d: Math.hypot(r.lat - lat, (r.lon - lon) * k) * 69.1,
    }))
    .sort((a, b) => a.d - b.d)
    .slice(0, limit)
    .map(({ r, d }) => strip({ ...r, mi: Math.round(d * 10) / 10 }));
}
