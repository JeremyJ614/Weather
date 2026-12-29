/**
 * The nights of a chase that ran over several days: which of its parked hours playback can
 * leap. Ten minutes either side of the stop still play, and nothing with a tornado on the
 * ground is ever leapt.
 */
import { parkedTimes } from "./import/drives";
import type { Replayable } from "./map/replayable";

const EDGE = 600;
const AROUND = 300;

export function nightsOf(r: Replayable): [number, number][] {
  const t = r.track;
  if (!t) return [];
  const fixes = Array.from(
    { length: t.n },
    (_, i) => [t.t[i]!, t.lat[i]!, t.lon[i]!] as const,
  );
  const out: [number, number][] = [];
  for (const [from, to] of parkedTimes(fixes)) {
    let a = from + EDGE;
    const b = to - EDGE;
    const busy = r.tornadoes
      .map((x) => [x.start - AROUND, x.end + AROUND] as const)
      .filter(([s, e]) => s < b && e > a)
      .sort((x, y) => x[0] - y[0]);
    for (const [s, e] of busy) {
      if (s > a) out.push([a, s]);
      a = Math.max(a, e);
    }
    if (b > a) out.push([a, b]);
  }
  return out;
}

/** Whether the replay touches more than one date (a drive home past midnight doesn't count). */
export function runsOverDays(r: Replayable): boolean {
  const date = (at: number) =>
    new Date(at * 1000).toLocaleDateString("en-CA", { timeZone: r.tz });
  const first = date(r.T0 + r.window[0]);
  return date(r.T0 + r.window[1] - 5 * 3600) > first;
}
