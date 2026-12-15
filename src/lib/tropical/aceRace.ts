/**
 * The Hurricane Season ACE Race (Jay's Social Corner, list W4): each Atlantic season's
 * accumulated cyclone energy (ACE) day by day from June 1 to November 30, built from NHC's best
 * tracks (6-hourly fixes at 35 knots or more, wind squared over 10,000). Past seasons are final
 * and live in `ace-history.json` (rebuilt by `scripts/build-ace-history.ts`); this season is read
 * live. Pure, so it is tested.
 */
import { ACE_TYPES, parseBest, stormName } from "./season";

/** June 1 to November 30. */
export const DAYS = 183;

export type AceStorm = { name: string; day: number; ace: number };
export type AceSeason = {
  year: number;
  /** The season's energy so far (a finished season: all of it). */
  total: number;
  /** Cumulative ACE at the end of each day from June 1 (a season in progress stops at today). */
  daily: number[];
  /** Each storm that added energy: the day it started adding, and its season total. */
  storms: AceStorm[];
};

const r1 = (v: number) => Math.round(v * 10) / 10;

/** Days from June 1 of `year` to a best-track time (YYYYMMDDHH), held inside the season. */
export function dayOf(dtg: string, year: number) {
  const d = Date.UTC(+dtg.slice(0, 4), +dtg.slice(4, 6) - 1, +dtg.slice(6, 8));
  const k = Math.round((d - Date.UTC(year, 5, 1)) / 86_400_000);
  return Math.min(DAYS - 1, Math.max(0, k));
}

/**
 * One season from its storms' best-track decks (id and text). `upTo` (a day number) stops a
 * season in progress at today; energy after it has not happened yet.
 */
export function buildSeason(
  year: number,
  decks: { id: string; text: string }[],
  upTo = DAYS - 1,
): AceSeason {
  const perDay = new Array<number>(DAYS).fill(0);
  const storms: AceSeason["storms"] = [];
  for (const { id, text } of decks) {
    const { name, points } = parseBest(text);
    const fixes = points.filter(
      (p) =>
        ACE_TYPES.has(p.type) && p.kt >= 35 && /(00|06|12|18)$/.test(p.dtg),
    );
    let ace = 0;
    let first = -1;
    for (const p of fixes) {
      const day = dayOf(p.dtg, year);
      if (day > upTo) continue;
      const v = (p.kt * p.kt) / 1e4;
      perDay[day] += v;
      ace += v;
      if (first < 0) first = day;
    }
    if (first >= 0)
      storms.push({ name: stormName(id, name), day: first, ace: r1(ace) });
  }
  const daily: number[] = [];
  let sum = 0;
  for (let d = 0; d <= Math.min(upTo, DAYS - 1); d++) {
    sum += perDay[d];
    daily.push(r1(sum));
  }
  storms.sort((a, b) => a.day - b.day);
  return { year, total: r1(sum), daily, storms };
}

/** The average season: each day's mean of the finished seasons' cumulative energy. */
export function averageDaily(seasons: AceSeason[]): number[] {
  if (!seasons.length) return [];
  return Array.from({ length: DAYS }, (_, d) =>
    r1(
      seasons.reduce((a, s) => a + (s.daily[d] ?? s.total), 0) / seasons.length,
    ),
  );
}

/** Where `value` ranks among `totals` (1 is the biggest), counting itself. */
export function rankOf(value: number, totals: number[]) {
  return 1 + totals.filter((t) => t > value).length;
}

/** A season's curve on a day (fractions between days are interpolated; past its end it stays flat). */
export function at(daily: number[], day: number) {
  if (!daily.length) return 0;
  const d = Math.min(Math.max(0, day), daily.length - 1);
  const i = Math.floor(d);
  const next = daily[Math.min(i + 1, daily.length - 1)];
  return daily[i] + (next - daily[i]) * (d - i);
}

/** Which seasons this season races: the biggest, the latest, or the closest in size. */
export type AceVs = "biggest" | "recent" | "near";
export const asVs = (v: unknown): AceVs =>
  v === "recent" || v === "near" ? v : "biggest";

/** Three rivals for `now` from `others` (never `now`'s own year), biggest total first. */
export function rivalsFor(now: AceSeason, others: AceSeason[], vs: AceVs) {
  const pool = others.filter((s) => s.year !== now.year);
  const three =
    vs === "recent"
      ? [...pool].sort((a, b) => b.year - a.year).slice(0, 3)
      : vs === "near"
        ? [...pool]
            .sort(
              (a, b) =>
                Math.abs(a.total - now.total) - Math.abs(b.total - now.total) ||
                b.year - a.year,
            )
            .slice(0, 3)
        : [...pool].sort((a, b) => b.total - a.total).slice(0, 3);
  return three.sort((a, b) => b.total - a.total);
}
