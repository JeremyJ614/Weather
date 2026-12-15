import { PLACES } from "@/lib/geo/places.data";
import { norm, parsePlaces, searchPlaces } from "@/lib/geo/search";
import { buddyOk, LOWER48, type Row } from "./data";

/**
 * Tale of Two Cities (Jay's Social Corner, list W3): the current temperature in the country's
 * biggest cities, read from the nearest airport weather station, and the two cities furthest
 * apart. Pure, so it is tested.
 */
export type CityTemp = {
  name: string;
  st: string;
  pop: number;
  f: number;
  station: string;
  /** Miles from the city's center to the station. */
  miles: number;
  at: string;
};

const PLACE_ROWS = parsePlaces(PLACES);
/** A station farther than this is not "the city's" temperature. */
const MAX_MILES = 25;

/** The readings worth trusting: fresh, possible, and agreeing with their neighbors. */
export function liveTemps(rows: Row[], now = Date.now()): Row[] {
  const fresh = rows.filter(
    (r) =>
      r.utc_valid &&
      now - Date.parse(r.utc_valid) < 90 * 60_000 &&
      r.tmpf != null &&
      r.tmpf >= -60 &&
      r.tmpf <= 130,
  );
  const ok = buddyOk(fresh, (r) => r.tmpf, 18);
  return fresh.filter((r) => ok.has(r));
}

function nearest(rows: Row[], lat: number, lon: number) {
  const k = Math.cos((lat * Math.PI) / 180);
  let best: Row | null = null;
  let bd = Infinity;
  for (const r of rows) {
    const d = (r.lat - lat) ** 2 + ((r.lon - lon) * k) ** 2;
    if (d < bd) {
      bd = d;
      best = r;
    }
  }
  return best && Math.sqrt(bd) * 69.1 <= MAX_MILES
    ? { row: best, miles: Math.sqrt(bd) * 69.1 }
    : null;
}

function reading(
  rows: Row[],
  c: { name: string; st: string; pop: number; lat: number; lon: number },
): CityTemp | null {
  const n = nearest(rows, c.lat, c.lon);
  if (!n) return null;
  return {
    name: c.name,
    st: c.st,
    pop: c.pop,
    f: Math.round(n.row.tmpf!),
    station: n.row.station,
    miles: Math.round(n.miles),
    at: n.row.utc_valid!,
  };
}

/** The `count` most populous lower 48 cities with a reading. */
export function cityTemps(rows: Row[], count = 200, now = Date.now()) {
  const live = liveTemps(rows, now);
  return PLACE_ROWS.filter((p) => LOWER48.has(p.st))
    .slice(0, count)
    .flatMap((p) => reading(live, p) ?? []);
}

/** The hottest and coldest of the big cities (a tie goes to the bigger city, listed first). */
export function extremePair(list: CityTemp[]) {
  if (list.length < 2) return null;
  const hot = list.reduce((a, c) => (c.f > a.f ? c : a));
  const cold = list.reduce((a, c) => (c.f < a.f ? c : a));
  return hot === cold ? null : { hot, cold };
}

/** One city by what a visitor typed ("Miami, FL", "fargo nd"), with its reading. */
export function oneCity(rows: Row[], q: string, now = Date.now()) {
  const hit = searchPlaces(PLACE_ROWS, q, 1)[0];
  if (!hit || norm(q).length < 2) return null;
  return reading(liveTemps(rows, now), hit);
}
