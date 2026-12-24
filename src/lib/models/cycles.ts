/**
 * Which model runs to offer, without ever dead-ending (A1, 2026-12-08). Pure, so it is tested
 * alone; lib/models/render.ts does the probing of NOAA.
 *
 * Why this exists: the run list used to be "ask NOAA whether the last forecast hour of each
 * recent cycle exists, and answer 502 if nothing says yes". One slow or refused answer from NOAA
 * (a timeout, a 429, a 5xx) therefore looked like "no run exists", and every model page went
 * blank at once. Now a probe has three answers (yes, no, unknown); only a definite "no" rules a
 * run out, and an unknown run that has had its usual head start is offered anyway (the viewer
 * checks each frame itself and falls back to the previous run if one is really missing).
 */
export type Seen = "yes" | "no" | "unknown";
export type RunStatus = "live" | "estimated" | "saved";

/**
 * Minutes after a cycle starts before its last forecast hour is normally published (HRRR's F18
 * lands about 55 minutes in, GFS's F120 about four and a half hours in, REFS about four and a
 * half, the RRFS's F84 about three hours in, the Euro's day 15 about seven and a half), with slack
 * for the usual lateness.
 */
export const LAG_MIN = {
  hrrr: 80,
  gfs: 330,
  refs: 300,
  rrfs: 210,
  ecmwf: 480,
} as const;

const pad = (n: number) => String(n).padStart(2, "0");
const ymdh = (d: Date) =>
  `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}${pad(d.getUTCHours())}`;

/** The cycle ids within `span` hours before `from`, newest first ("YYYYMMDDHH"). */
export function candidateCycles(cycles: number[], from: number, span = 36) {
  const t = new Date(from);
  t.setUTCMinutes(0, 0, 0);
  const out: string[] = [];
  for (let back = 0; back < span; back++) {
    const c = new Date(t.getTime() - back * 3600_000);
    if (cycles.includes(c.getUTCHours())) out.push(ymdh(c));
  }
  return out;
}

/** When a cycle id started, as epoch milliseconds. */
export const cycleStart = (id: string) =>
  Date.UTC(
    +id.slice(0, 4),
    +id.slice(4, 6) - 1,
    +id.slice(6, 8),
    +id.slice(8, 10),
  );

/** Has the cycle had its usual head start? */
export const readyByClock = (id: string, lagMin: number, now: number) =>
  now - cycleStart(id) >= lagMin * 60_000;

/**
 * The run list: runs NOAA confirmed, plus unconfirmed ones that are due by the clock (when a
 * probe was inconclusive). Newest first, at most `n`. With nothing, the last list that worked.
 */
export function resolveCycles(o: {
  /** Candidate ids, newest first. */
  ids: string[];
  seen: ReadonlyMap<string, Seen>;
  n: number;
  lagMin: number;
  now: number;
  /** The last list that was confirmed, kept in memory. */
  lastGood?: string[];
}): { cycles: string[]; status: RunStatus } {
  const out: string[] = [];
  let guessed = false;
  for (const id of o.ids) {
    if (out.length >= o.n) break;
    const s = o.seen.get(id);
    if (s === "yes") out.push(id);
    else if (s === "unknown" && readyByClock(id, o.lagMin, o.now)) {
      out.push(id);
      guessed = true;
    }
  }
  if (out.length)
    return { cycles: out, status: guessed ? "estimated" : "live" };
  if (o.lastGood?.length)
    return { cycles: o.lastGood.slice(0, o.n), status: "saved" };
  return { cycles: [], status: "estimated" };
}

/** The run to fall back to when the one on screen has no frames: the next older in the list. */
export function olderRun(cycles: string[], current: string) {
  const k = cycles.indexOf(current);
  return k >= 0 && k + 1 < cycles.length ? cycles[k + 1] : null;
}
