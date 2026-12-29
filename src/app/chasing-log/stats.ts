import type { TornadoInput } from "@/features/replay/core/chase";
import { datesBetween } from "@/features/replay/import/drives";
import type { ChaseRow } from "./ChaseLogView";

/**
 * Chase stats and the season summary (Document 4 A11). Pure functions over a saved chase:
 * the thinned GPS track ([seconds from T0, lat, lon]) and the surveyed tornadoes near it.
 *
 * The rules, stated where the reader sees them too:
 *  - A tornado counts as seen when the track was within SEEN_MI of it while it was on the
 *    ground (both positions interpolated to the same moment).
 *  - Tornadoes from one storm are chained: the next one starts within STORM_MI of where the
 *    last one ended, inside STORM_GAP. A storm counts as intercepted when the track came
 *    within NEAR_MI of any of its paths from half an hour before to half an hour after.
 */
export const SEEN_MI = 5;
export const NEAR_MI = 15;
const STORM_MI = 30;
const STORM_GAP = 45 * 60;
const AROUND = 30 * 60;

export type Fix = [number, number, number];

export type ChaseFacts = {
  /** Tornadoes in view (within SEEN_MI while on the ground). */
  seen: number;
  /** Ratings of the tornadoes seen. */
  seenEf: string[];
  /** Storms (chains of tornadoes) the track reached. */
  storms: number;
  /** The closest the track came to a tornado on the ground, in miles. */
  closest: number | null;
};

export const EF_RANK: Record<string, number> = {
  EFU: 0,
  EF0: 1,
  EF1: 2,
  EF2: 3,
  EF3: 4,
  EF4: 5,
  EF5: 6,
};

const R = 3958.8;
const rad = Math.PI / 180;
/** Great circle miles between two [lat, lon] points. */
export function miles(aLat: number, aLon: number, bLat: number, bLon: number) {
  const dLat = (bLat - aLat) * rad;
  const dLon = (bLon - aLon) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Where the car was at time t ([lat, lon]), or null outside the track. */
export function carAt(track: Fix[], t: number): [number, number] | null {
  const n = track.length;
  if (!n || t < track[0][0] || t > track[n - 1][0]) return null;
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (track[mid][0] <= t) lo = mid;
    else hi = mid;
  }
  const a = track[lo];
  const b = track[hi];
  const f = b[0] === a[0] ? 0 : (t - a[0]) / (b[0] - a[0]);
  return [a[1] + f * (b[1] - a[1]), a[2] + f * (b[2] - a[2])];
}

/** Where the tornado was at time t ([lat, lon]), or null when it was not on the ground. */
export function tornadoAt(
  tor: TornadoInput,
  t: number,
): [number, number] | null {
  const c = tor.coords;
  if (!c.length || t < tor.start || t > tor.end) return null;
  if (c.length === 1 || tor.end === tor.start) return [c[0][1], c[0][0]];
  // Survey times per vertex when the survey has them, else an even pace along the path.
  let at: number[];
  if (tor.times && tor.times.length === c.length) at = tor.times;
  else {
    const cum = [0];
    for (let i = 1; i < c.length; i++)
      cum.push(cum[i - 1] + miles(c[i - 1][1], c[i - 1][0], c[i][1], c[i][0]));
    const total = cum[cum.length - 1] || 1;
    at = cum.map((d) => tor.start + (d / total) * (tor.end - tor.start));
  }
  let i = 1;
  while (i < at.length - 1 && at[i] < t) i++;
  const f = at[i] === at[i - 1] ? 0 : (t - at[i - 1]) / (at[i] - at[i - 1]);
  const k = Math.max(0, Math.min(1, f));
  return [
    c[i - 1][1] + k * (c[i][1] - c[i - 1][1]),
    c[i - 1][0] + k * (c[i][0] - c[i - 1][0]),
  ];
}

/** Moments from a to b, every step seconds, always including b. */
function steps(a: number, b: number, step: number) {
  const out: number[] = [];
  for (let t = a; t < b; t += step) out.push(t);
  out.push(b);
  return out;
}

/** The closest the car came to this tornado while it was on the ground (miles), or null. */
function closestOnGround(track: Fix[], tor: TornadoInput) {
  const a = Math.max(tor.start, track[0][0]);
  const b = Math.min(tor.end, track[track.length - 1][0]);
  if (b < a) return null;
  let best = Infinity;
  for (const t of steps(a, b, 20)) {
    const car = carAt(track, t);
    const tp = tornadoAt(tor, t);
    if (car && tp) best = Math.min(best, miles(car[0], car[1], tp[0], tp[1]));
  }
  return Number.isFinite(best) ? best : null;
}

/** Whether the car came within NEAR_MI of the tornado's path around the time it was down. */
function reached(track: Fix[], tor: TornadoInput) {
  const a = Math.max(tor.start - AROUND, track[0][0]);
  const b = Math.min(tor.end + AROUND, track[track.length - 1][0]);
  if (b < a || !tor.coords.length) return false;
  for (const t of steps(a, b, 60)) {
    const car = carAt(track, t);
    if (!car) continue;
    for (const p of tor.coords)
      if (miles(car[0], car[1], p[1], p[0]) <= NEAR_MI) return true;
  }
  return false;
}

/** Chains a day's tornadoes into storms (indexes into torn). */
export function stormsOf(torn: TornadoInput[]): number[][] {
  const order = torn
    .map((t, i) => i)
    .filter((i) => torn[i].coords.length)
    .sort((a, b) => torn[a].start - torn[b].start);
  const storms: number[][] = [];
  for (const i of order) {
    const t = torn[i];
    const home = storms.find((s) => {
      const last = torn[s[s.length - 1]];
      const end = last.coords[last.coords.length - 1];
      return (
        t.start - last.end <= STORM_GAP &&
        t.start >= last.start &&
        miles(end[1], end[0], t.coords[0][1], t.coords[0][0]) <= STORM_MI
      );
    });
    if (home) home.push(i);
    else storms.push([i]);
  }
  return storms;
}

/** Everything the stats need from one saved chase. */
export function chaseFacts(track: Fix[], torn: TornadoInput[]): ChaseFacts {
  if (track.length < 2)
    return { seen: 0, seenEf: [], storms: 0, closest: null };
  let closest: number | null = null;
  const seenEf: string[] = [];
  for (const tor of torn) {
    const d = closestOnGround(track, tor);
    if (d === null) continue;
    closest = closest === null ? d : Math.min(closest, d);
    if (d <= SEEN_MI) seenEf.push(tor.ef in EF_RANK ? tor.ef : "EFU");
  }
  const storms = stormsOf(torn).filter((s) =>
    s.some((i) => reached(track, torn[i])),
  ).length;
  return {
    seen: seenEf.length,
    seenEf,
    storms,
    closest: closest === null ? null : Math.round(closest * 10) / 10,
  };
}

const strongestOf = (efs: string[]) =>
  efs.reduce<string | null>(
    (a, b) => (a === null || EF_RANK[b] > EF_RANK[a] ? b : a),
    null,
  );

/** How good a chase day was: what you saw, weighted by strength, then storms, then reports. */
export function score(row: ChaseRow, f: ChaseFacts | undefined) {
  const seen = (f?.seenEf ?? []).reduce(
    (s, ef) => s + (EF_RANK[ef] + 1) ** 2,
    0,
  );
  return (
    seen * 1000 + (f?.storms ?? 0) * 100 + row.tornadoes * 10 + row.miles / 1000
  );
}

export type Season = {
  year: string;
  chases: number;
  days: number;
  miles: number;
  storms: number;
  seen: number;
  /** Tornadoes seen by rating, weakest first. */
  byEf: [string, number][];
  strongest: string | null;
  closest: number | null;
  best: ChaseRow | null;
  bestFacts: ChaseFacts | null;
  longest: ChaseRow | null;
  /** The month with the most chases ("May"), when there is more than one chase. */
  month: string | null;
  /** True while some chases have not been measured yet. */
  partial: boolean;
};

/** The years that have chases, newest first. */
export const seasonsOf = (rows: ChaseRow[]) =>
  [...new Set(rows.map((r) => r.day.slice(0, 4)))].sort().reverse();

/** One season's summary from the log rows and whatever facts have been measured. */
export function season(
  rows: ChaseRow[],
  facts: Record<string, ChaseFacts>,
  year: string,
): Season {
  const mine = rows.filter((r) => r.day.startsWith(year));
  const seenEf = mine.flatMap((r) => facts[r.id]?.seenEf ?? []);
  const counts = new Map<string, number>();
  for (const ef of seenEf) counts.set(ef, (counts.get(ef) ?? 0) + 1);
  const months = new Map<string, number>();
  for (const r of mine)
    months.set(r.day.slice(5, 7), (months.get(r.day.slice(5, 7)) ?? 0) + 1);
  const top = [...months].sort((a, b) => b[1] - a[1])[0];
  const best =
    [...mine].sort(
      (a, b) => score(b, facts[b.id]) - score(a, facts[a.id]),
    )[0] ?? null;
  const closest = mine
    .map((r) => facts[r.id]?.closest)
    .filter((d): d is number => typeof d === "number")
    .reduce<number | null>((a, b) => (a === null ? b : Math.min(a, b)), null);
  return {
    year,
    chases: mine.length,
    days: new Set(
      mine.flatMap((r) => datesBetween(r.day_from ?? r.day, r.day_to ?? r.day)),
    ).size,
    miles: Math.round(mine.reduce((s, r) => s + r.miles, 0)),
    storms: mine.reduce((s, r) => s + (facts[r.id]?.storms ?? 0), 0),
    seen: seenEf.length,
    byEf: Object.keys(EF_RANK)
      .filter((ef) => counts.has(ef))
      .map((ef) => [ef, counts.get(ef)!]),
    strongest: strongestOf(seenEf),
    closest,
    best,
    bestFacts: best ? (facts[best.id] ?? null) : null,
    longest: [...mine].sort((a, b) => b.miles - a.miles)[0] ?? null,
    month:
      mine.length > 1 && top
        ? new Date(Date.UTC(2000, Number(top[0]) - 1, 15)).toLocaleDateString(
            "en-US",
            {
              month: "long",
              timeZone: "UTC",
            },
          )
        : null,
    partial: mine.some((r) => !facts[r.id]),
  };
}
