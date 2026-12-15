import "server-only";
import history from "./ace-history.json";
import {
  at,
  averageDaily,
  buildSeason,
  dayOf,
  rankOf,
  type AceSeason,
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
};

const past = Object.values(
  (history as { years: Record<string, AceSeason> }).years,
);

export function raceFrom(now: AceSeason, today: number, asOf: string): AceRace {
  const rivals = [...past].sort((a, b) => b.total - a.total).slice(0, 3);
  return {
    now,
    final: today >= 182,
    rivals,
    average: averageDaily(past),
    since: Math.min(...past.map((s) => s.year)),
    rank: rankOf(
      now.total,
      past.map((s) => s.total),
    ),
    seasons: past.length + 1,
    asOf,
  };
}

/** This season from NHC's live best tracks (re-read every 3 hours). */
export async function liveRace(date = new Date()): Promise<AceRace | null> {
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
  return raceFrom(now, today, iso);
}

export { at };
