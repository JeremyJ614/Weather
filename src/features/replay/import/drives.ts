/**
 * A chase that runs over several days is driving with nights between. These find the nights:
 * a wait of hours while hardly moving, whether it was drawn (two fixes at the motel) or
 * recorded (thousands of them, or none while the logger was off).
 */
import { haversine } from "@/features/replay/core/geo";

/** This long within a few hundred meters is a night's stop, not driving. */
export const PARK_S = 4 * 3600;
const PARK_M = 600;

type At = readonly [number, number, number];

/** The overnight stops as [first, last] fix indexes. */
export function parkedRuns(fixes: readonly At[]): [number, number][] {
  const out: [number, number][] = [];
  const near = (a: At, b: At) => haversine(a[1], a[2], b[1], b[2]) < PARK_M;
  let i = 0;
  while (i < fixes.length - 1) {
    let j = i;
    while (j + 1 < fixes.length && near(fixes[i]!, fixes[j + 1]!)) j += 1;
    if (fixes[j]![0] - fixes[i]![0] >= PARK_S) {
      // Cut the approach and the pull-out off the ends, so the stop starts when the car did.
      const apart = (a: number, b: number) =>
        haversine(fixes[a]![1], fixes[a]![2], fixes[b]![1], fixes[b]![2]) > 60;
      let a = i;
      let b = j;
      while (apart(a, b) && fixes[b]![0] - fixes[a + 1]![0] >= PARK_S) a += 1;
      while (apart(a, b) && fixes[b - 1]![0] - fixes[a]![0] >= PARK_S) b -= 1;
      out.push([a, b]);
      i = j;
    } else i = Math.max(i + 1, j - 1);
  }
  return out;
}

/** The overnight stops as [from, to] in the fixes' own seconds. */
export const parkedTimes = (fixes: readonly At[]): [number, number][] =>
  parkedRuns(fixes).map(([i, j]) => [fixes[i]![0], fixes[j]![0]]);

/** The drive cut at its overnight stops: one track per day on the road. */
export function splitDrives<T extends At>(fixes: readonly T[]): T[][] {
  const out: T[][] = [];
  let from = 0;
  for (const [i, j] of parkedRuns(fixes)) {
    if (i > from) out.push(fixes.slice(from, i + 1));
    from = j;
  }
  if (fixes.length - from > 1 || !out.length) out.push(fixes.slice(from));
  return out;
}

/** Seconds on the road: the whole span, less the overnight stops. */
export function driveSeconds(fixes: readonly At[]): number {
  if (fixes.length < 2) return 0;
  const parked = parkedTimes(fixes).reduce((n, [a, b]) => n + (b - a), 0);
  return fixes[fixes.length - 1]![0] - fixes[0]![0] - parked;
}

/** A calendar date (YYYY-MM-DD) moved by whole days. */
export function shiftDate(date: string, by: number): string {
  const t = Date.parse(`${date}T12:00:00Z`);
  return Number.isNaN(t)
    ? date
    : new Date(t + by * 86_400_000).toISOString().slice(0, 10);
}

/** Every date from `from` to `to`, at most a month of them. */
export function datesBetween(from: string, to: string): string[] {
  const out = [from];
  while (out.length < 31 && out[out.length - 1]! < to)
    out.push(shiftDate(out[out.length - 1]!, 1));
  return out;
}

/** "May 4, 2026", or "May 3 – 5, 2026" when the chase ran over more than one day. */
export function dateRange(
  from: string,
  to: string = from,
  month: "short" | "long" = "short",
): string {
  const at = (d: string) => new Date(`${d}T12:00:00Z`);
  const f = new Intl.DateTimeFormat("en-US", {
    month,
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
  // The server and the phone put different thin spaces around the dash; plain ones match.
  return from === to
    ? f.format(at(from))
    : f.formatRange(at(from), at(to)).replace(/[\u2009\u202f]/g, " ");
}
