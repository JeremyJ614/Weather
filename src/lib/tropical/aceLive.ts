import "server-only";
import history from "./ace-history.json";
import {
  at,
  averageDaily,
  buildSeason,
  dayOf,
  DAYS,
  rankOf,
  rivalsFor,
  type AceSeason,
  type AceVs,
} from "./aceRace";
import { deckIds } from "./season";

/** The race: this season read live, the three biggest finished seasons, and the average. */
export type AceRace = {
  now: AceSeason;
  /** True when the season is over (every day through November 30 is in). */
  final: boolean;
  rivals: AceSeason[];
  average: number[];
  /** Seasons in the average and the ranking, and the year they start. */
  since: number;
  /** This season's place among the finished seasons and itself (1 is the biggest). */
  rank: number;
  seasons: number;
  asOf: string;
  /** How the rivals were picked. */
  vs: AceVs;
  /** The season raced is the one going on (false: a finished season picked from the history). */
  live: boolean;
};

const past = Object.values(
  (history as { years: Record<string, AceSeason> }).years,
);

export function raceFrom(
  now: AceSeason,
  today: number,
  asOf: string,
  vs: AceVs = "biggest",
  live = true,
): AceRace {
  // A season picked from the history is not also its own rival or counted twice.
  const others = past.filter((s) => s.year !== now.year);
  return {
    now,
    final: today >= 182,
    rivals: rivalsFor(now, others, vs),
    average: averageDaily(others),
    since: Math.min(...past.map((s) => s.year)),
    rank: rankOf(
      now.total,
      others.map((s) => s.total),
    ),
    seasons: others.length + 1,
    asOf,
    vs,
    live,
  };
}

/** The finished seasons a race can be run for, newest first. */
export const PAST_YEARS = past.map((s) => s.year).sort((a, b) => b - a);

/** A finished season from the history, raced against the others. */
export function pastRace(year: number, vs: AceVs = "biggest"): AceRace | null {
  const s = past.find((p) => p.year === year);
  return s ? raceFrom(s, DAYS - 1, new Date().toISOString(), vs, false) : null;
}

/** This season from NHC's live best tracks (re-read every 3 hours). */
export async function liveRace(
  date = new Date(),
  vs: AceVs = "biggest",
): Promise<AceRace | null> {
  const year = date.getUTCFullYear();
  // Before June the season has not started: the race is last year's.
  if (date.getUTCMonth() < 5) return null;
  const dir = "https://ftp.nhc.noaa.gov/atcf/btk/";
  const list = await fetch(dir, { next: { revalidate: 3 * 3600 } }).catch(
    () => null,
  );
  if (!list?.ok) return null;
  const ids = deckIds(await list.text(), "al", year);
  const decks = (
    await Promise.all(
      ids.map(async (id) => {
        const r = await fetch(`${dir}b${id}.dat`, {
          next: { revalidate: 3 * 3600 },
        }).catch(() => null);
        return r?.ok ? { id, text: await r.text() } : null;
      }),
    )
  ).filter((d) => d !== null);
  const iso = date.toISOString();
  const today = dayOf(iso.replace(/[-T:]/g, "").slice(0, 10), year);
  const now = buildSeason(year, decks, today);
  return raceFrom(now, today, iso, vs);
}

export { at };
