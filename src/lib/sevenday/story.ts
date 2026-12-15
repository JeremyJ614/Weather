/**
 * The pure parts of the "Rain and Snow, Last 7 Days" video (Jay's Social Corner, N3): which
 * steps end each day, the running total of a place at any point in the week, the leader at a
 * step and the week's top places. The daily build's `cities` rows are
 * [name, state, x, y, population, running total at each step], biggest week first.
 */
export type CityRow = [string, string, number, number, number, number[]];
export type Place = {
  name: string;
  st: string;
  x: number;
  y: number;
  series: number[];
  total: number;
};

/** The step that ends each day of the week (rain has four six hour steps a day, snow one). */
export function dayPicks(steps: number): number[] {
  if (steps <= 0) return [];
  const days = Math.min(7, steps);
  const out: number[] = [];
  for (let d = 1; d <= days; d++) {
    const k = Math.min(
      steps - 1,
      Math.max(0, Math.round((d * steps) / days) - 1),
    );
    if (!out.includes(k)) out.push(k);
  }
  return out;
}

const place = (c: CityRow): Place => ({
  name: c[0],
  st: c[1],
  x: c[2],
  y: c[3],
  series: c[5],
  total: c[5][c[5].length - 1] ?? 0,
});

/** The week's top places by total, at least `least` inches. */
export function topPlaces(cities: CityRow[], n = 5, least = 0): Place[] {
  return cities
    .map(place)
    .filter((p) => p.total > least)
    .sort((a, b) => b.total - a.total)
    .slice(0, n);
}

/**
 * A place's running total `p` days into the week (0 to the number of picks), eased between the
 * days' ends so numbers count up smoothly.
 */
export function totalAt(series: number[], picks: number[], p: number): number {
  if (!picks.length || p <= 0) return 0;
  const at = (d: number) => (d < 0 ? 0 : (series[picks[d]] ?? 0));
  const n = picks.length;
  if (p >= n) return at(n - 1);
  const d = Math.floor(p);
  const k = p - d;
  return at(d - 1) + (at(d) - at(d - 1)) * k;
}

/** The place with the most at day progress `p`, or null when nothing has fallen yet. */
export function leaderAt(
  cities: CityRow[],
  picks: number[],
  p: number,
): { place: Place; v: number } | null {
  let best: { place: Place; v: number } | null = null;
  for (const c of cities) {
    const pl = place(c);
    const v = totalAt(pl.series, picks, p);
    if (v > 0 && (!best || v > best.v)) best = { place: pl, v };
  }
  return best;
}

/** When a report (hours after the week began) shows, in day progress. */
export const reportDay = (hours: number, weekHours: number, days: number) =>
  Math.min(days, Math.max(0, (hours / Math.max(1, weekHours)) * days));

/** How much of day `d` (0 based) is on the map at day progress `p`: it fades in late in its day. */
export const dayShown = (p: number, d: number) =>
  Math.min(1, Math.max(0, (p - d - 0.2) / 0.8));
