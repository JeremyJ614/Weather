import { useMemo } from "react";
import { useFeed } from "../../core";

/**
 * A year of tornadoes for the Social Corner season videos (upgrade list Z2 01 and 25): every
 * track put in order, counted by day, by state and by strength, with the clock that runs a
 * year as a clip (quiet weeks pass quickly, an outbreak slows the picture down).
 */
export type Track = {
  d: string;
  ef: string;
  date: string;
  st: string;
  miles: number;
  yards: number;
  deaths: number;
  hurt: number;
  wfo: string;
};

/** One track with its place in the year. */
export type Trk = Track & {
  /** Day of the year, 0 for January 1. */
  day: number;
  /** The EF number, 0 for EF0 and unrated. */
  lvl: number;
  /** Where the track starts, in the map's own units. */
  x: number;
  y: number;
};

/** EF0 (and unrated), EF1, EF2, EF3, EF4 and EF5 share the last color. */
export const BUCKETS = 5;
export const MONTHS = [
  "JAN",
  "FEB",
  "MAR",
  "APR",
  "MAY",
  "JUN",
  "JUL",
  "AUG",
  "SEP",
  "OCT",
  "NOV",
  "DEC",
];

export type StateRun = {
  st: string;
  total: number;
  /** Tornadoes before each day (index 0..days), all strengths and then by color bucket. */
  all: Float32Array;
  by: Float32Array[];
};

export type Season = {
  year: number;
  /** "spc": SPC's finished database. "prelim": the year in progress (reports, not final). */
  src: "spc" | "prelim";
  year2?: never;
  days: number;
  /** The last day with a full set of data: today for the year in progress. */
  last: number;
  tracks: Trk[];
  total: number;
  states: StateRun[];
  daily: Uint16Array;
  cumAll: Float32Array;
  byLvl: number[];
  strong: number;
  deaths: number;
  hurt: number;
  longest: Trk | null;
  strongest: Trk | null;
  deadliest: Trk | null;
  busiest: { day: number; n: number };
  monthly: number[];
};

const DAY = 86_400_000;
export const lvlOf = (ef: string) => {
  const m = /EF(\d)/.exec(ef);
  return m ? Math.min(5, +m[1]) : 0;
};
export const bucketOf = (lvl: number) => Math.min(BUCKETS - 1, lvl);
export const daysIn = (year: number) =>
  Math.round((Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / DAY);

/** The season to show: the latest finished one by default, the current one from July on. */
export function seasonYear(opt: string, now = new Date()): number {
  const y = now.getUTCFullYear();
  if (opt === "this") return y;
  if (opt === "last") return y - 1;
  const ago = /^y(\d)$/.exec(opt);
  if (ago) return y - +ago[1];
  return now.getUTCMonth() >= 6 ? y : y - 1;
}

/** The line a season video opens with: where its numbers come from. */
export function sourceKick(s: Season, lead: string) {
  return s.src === "spc"
    ? `${lead} · SPC tornado database`
    : `${lead} · SPC preliminary`;
}

/** "APR 27" for a day of the year. */
export function labelOf(year: number, day: number) {
  const d = new Date(Date.UTC(year, 0, 1) + Math.max(0, day) * DAY);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

/** A value read between two days of a running total. */
export function valueAt(a: Float32Array, day: number) {
  const i = Math.min(a.length - 2, Math.max(0, Math.floor(day)));
  return a[i] + (a[i + 1] - a[i]) * Math.min(1, Math.max(0, day - i));
}

const run = (n: number, mk: () => Float32Array) =>
  Array.from({ length: n }, mk);

export function buildSeason(
  year: number,
  raw: Track[],
  now = Date.now(),
  src: Season["src"] = "spc",
) {
  const days = daysIn(year);
  const t0 = Date.UTC(year, 0, 1);
  const today = Math.floor((now - t0) / DAY);
  const last = Math.max(0, Math.min(days - 1, today));
  const tracks: Trk[] = [];
  for (const t of raw) {
    const m = /^M(-?[\d.]+) (-?[\d.]+)/.exec(t.d);
    const day = Math.floor((Date.parse(`${t.date}T00:00:00Z`) - t0) / DAY);
    if (!m || !(day >= 0 && day < days)) continue;
    tracks.push({ ...t, day, lvl: lvlOf(t.ef), x: +m[1], y: +m[2] });
  }
  tracks.sort((a, b) => a.day - b.day || a.lvl - b.lvl);
  const mk = () => new Float32Array(days + 1);
  const by = new Map<string, StateRun>();
  const daily = new Uint16Array(days);
  const cumAll = mk();
  const byLvl = [0, 0, 0, 0, 0, 0];
  const monthly = Array.from({ length: 12 }, () => 0);
  let deaths = 0;
  let hurt = 0;
  let longest: Trk | null = null;
  let strongest: Trk | null = null;
  let deadliest: Trk | null = null;
  for (const t of tracks) {
    let s = by.get(t.st);
    if (!s) {
      s = { st: t.st, total: 0, all: mk(), by: run(BUCKETS, mk) };
      by.set(t.st, s);
    }
    s.total += 1;
    s.all[t.day + 1] += 1;
    s.by[bucketOf(t.lvl)][t.day + 1] += 1;
    daily[t.day] += 1;
    cumAll[t.day + 1] += 1;
    byLvl[t.lvl] += 1;
    monthly[new Date(t0 + t.day * DAY).getUTCMonth()] += 1;
    deaths += t.deaths;
    hurt += t.hurt;
    if (!longest || t.miles > longest.miles) longest = t;
    if (
      !strongest ||
      t.lvl > strongest.lvl ||
      (t.lvl === strongest.lvl &&
        (t.deaths > strongest.deaths ||
          (t.deaths === strongest.deaths && t.miles > strongest.miles)))
    )
      strongest = t;
    if (t.deaths > 0 && (!deadliest || t.deaths > deadliest.deaths))
      deadliest = t;
  }
  // The arrays above hold each day's own count; a running total is what the race reads.
  const roll = (a: Float32Array) => {
    for (let i = 1; i < a.length; i++) a[i] += a[i - 1];
  };
  roll(cumAll);
  for (const s of by.values()) {
    roll(s.all);
    s.by.forEach(roll);
  }
  let busiest = { day: 0, n: 0 };
  daily.forEach((n, day) => {
    if (n > busiest.n) busiest = { day, n };
  });
  const states = [...by.values()].sort((a, b) => b.total - a.total);
  const out: Season = {
    year,
    src,
    days,
    last,
    tracks,
    total: tracks.length,
    states,
    daily,
    cumAll,
    byLvl,
    strong: byLvl[3] + byLvl[4] + byLvl[5],
    deaths,
    hurt,
    longest,
    strongest,
    deadliest,
    busiest,
    monthly,
  };
  return out;
}

/** The year's tornadoes (a finished year never changes, so it is cached for good). */
export function useSeason(year: number, win?: { from: string; to: string }) {
  const { data, failed } = useFeed<{
    tracks: Track[];
    source: Season["src"];
  }>(
    `/api/history/season?year=${year}${win ? `&from=${win.from}&to=${win.to}` : ""}`,
    3_600_000,
  );
  const season = useMemo(
    () =>
      data?.tracks
        ? buildSeason(year, data.tracks, undefined, data.source)
        : null,
    [data, year],
  );
  return { season, failed };
}

/**
 * Runs a year as a clip: `k` (0 to 1 of the run) to a day and back. Mostly the count of
 * tornadoes sets the pace, so a quiet January flies by and an outbreak day takes its time;
 * a third of the pace is steady so no stretch stops dead.
 */
export function seasonClock(s: Season) {
  const L = s.last + 1;
  const tot = Math.max(1, s.cumAll[L]);
  const F = new Float32Array(L + 1);
  for (let d = 0; d <= L; d++)
    F[d] = 0.35 * (d / L) + 0.65 * (s.cumAll[d] / tot);
  const kAt = (day: number) => {
    const d = Math.min(L, Math.max(0, day));
    const i = Math.min(L - 1, Math.floor(d));
    return F[i] + (F[i + 1] - F[i]) * (d - i);
  };
  const dayAt = (k: number) => {
    const q = Math.min(1, Math.max(0, k));
    let lo = 0;
    let hi = L;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (F[mid] <= q) lo = mid;
      else hi = mid;
    }
    const sp = F[hi] - F[lo];
    return lo + (sp > 1e-9 ? (q - F[lo]) / sp : 0);
  };
  return { L, kAt, dayAt };
}
