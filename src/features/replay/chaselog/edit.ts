/**
 * Changing a saved chase (owner, 2026-12-29): its name, and the times along its route. A route
 * keeps its shape; a few points on it carry a time, and everything between two of them is
 * stretched or squeezed to fit, the way the drive itself would have been.
 */
import { haversine } from "@/features/replay/core/geo";
import type { TornadoInput } from "@/features/replay/core/chase";
import { parkedRuns } from "@/features/replay/import/drives";
import { clockAt, dateAt, daysApart } from "@/features/replay/import/intercept";
import { MAX_MPH, type DrawnRoute } from "@/features/replay/import/route";
import type { Fix } from "@/features/replay/import/types";

export type TimePoint = {
  lat: number;
  lon: number;
  /** The time it had when the chase was opened, epoch seconds. */
  was: number;
  /** The time it has now. */
  t: number;
  kind: "start" | "end" | "night" | "morning" | "stop" | "added";
  /** Which stop of a drawn route it is. */
  stop?: number;
};

/** The times worth showing first: the ends, the nights, and every stop a time was given for. */
export function timePoints(
  fixes: readonly Fix[],
  drawn?: DrawnRoute | null,
): TimePoint[] {
  const at = (i: number, kind: TimePoint["kind"]): TimePoint => {
    const [t, lat, lon] = fixes[i]!;
    return { lat, lon, was: t, t, kind };
  };
  const end = fixes.length - 1;
  const out = [at(0, "start")];
  if (drawn) {
    drawn.stops.forEach((p, i) => {
      const t = drawn.times[i]!;
      if (i === 0) out[0]!.stop = 0;
      else if (i < drawn.stops.length - 1 && (p.clock || p.intercept))
        out.push({
          lat: p.lat,
          lon: p.lon,
          was: t,
          t,
          kind: "stop",
          stop: i,
        });
    });
  } else {
    for (const [a, b] of parkedRuns(fixes)) {
      if (a > 0) out.push(at(a, "night"));
      if (b < end) out.push(at(b, "morning"));
    }
  }
  out.push({
    ...at(end, "end"),
    ...(drawn ? { stop: drawn.stops.length - 1 } : {}),
  });
  return out;
}

/** The place on a route nearest [lat, lon], with when the car was there. */
export function placeOnRoute(
  fixes: readonly Fix[],
  [lat, lon]: [number, number],
): { lat: number; lon: number; t: number; meters: number } {
  const k = Math.cos((lat * Math.PI) / 180);
  let best = { lat, lon, t: fixes[0]![0], d2: Infinity };
  for (let i = 1; i < fixes.length; i += 1) {
    const [at, ay, ax] = fixes[i - 1]!;
    const [bt, by, bx] = fixes[i]!;
    const dx = (bx - ax) * k;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const f = len2
      ? Math.max(0, Math.min(1, ((lon - ax) * k * dx + (lat - ay) * dy) / len2))
      : 0;
    const y = ay + dy * f;
    const x = ax + (bx - ax) * f;
    const d2 = ((x - lon) * k) ** 2 + (y - lat) ** 2;
    if (d2 < best.d2)
      best = { lat: y, lon: x, t: Math.round(at + (bt - at) * f), d2 };
  }
  return {
    lat: best.lat,
    lon: best.lon,
    t: best.t,
    meters: haversine(lat, lon, best.lat, best.lon),
  };
}

/** Old time to new time, straight between the points and shifted beyond them. */
export function remap(points: readonly TimePoint[]): (t: number) => number {
  const p = [...points].sort((a, b) => a.was - b.was);
  return (t) => {
    const first = p[0]!;
    const last = p[p.length - 1]!;
    if (t <= first.was) return t + (first.t - first.was);
    if (t >= last.was) return t + (last.t - last.was);
    let i = 1;
    while (p[i]!.was < t) i += 1;
    const a = p[i - 1]!;
    const b = p[i]!;
    const span = b.was - a.was;
    return span > 0 ? a.t + ((t - a.was) / span) * (b.t - a.t) : b.t;
  };
}

/** What stops the new times being saved, by the point it is about; null when all is well. */
export function timeProblem(
  fixes: readonly Fix[],
  points: readonly TimePoint[],
): { at: number; text: string } | null {
  const meters = [0];
  for (let i = 1; i < fixes.length; i += 1)
    meters.push(
      meters[i - 1]! +
        haversine(
          fixes[i - 1]![1],
          fixes[i - 1]![2],
          fixes[i]![1],
          fixes[i]![2],
        ),
    );
  let j = 0;
  const along = (t: number) => {
    while (j < fixes.length - 1 && fixes[j]![0] < t) j += 1;
    return meters[j]!;
  };
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1]!;
    const b = points[i]!;
    if (b.t <= a.t)
      return { at: i, text: "This time isn't after the one before it." };
    const from = along(a.was);
    const miles = (along(b.was) - from) / 1609.344;
    // Only a time that was changed can be a typo; a recorded track keeps its own.
    const moved = a.t !== a.was || b.t !== b.was;
    const mph = miles / ((b.t - a.t) / 3600);
    if (moved && miles > 1 && mph > MAX_MPH)
      return {
        at: i,
        text: `That's ${Math.round(miles)} miles at ${Math.round(mph)} mph from the time before it. Check both times.`,
      };
  }
  return null;
}

/** The route with its new times, and the drawn stops with theirs. */
export function retimed(
  fixes: readonly Fix[],
  points: readonly TimePoint[],
): Fix[] {
  const to = remap(points);
  let last = -Infinity;
  return fixes.map(([t, lat, lon]) => {
    // Whole seconds, always moving forward.
    last = Math.max(last + 1, Math.round(to(t)));
    return [last, lat, lon];
  });
}

const same = (a: TornadoInput, b: TornadoInput) =>
  Math.abs(a.start - b.start) < 300 &&
  haversine(
    a.coords[0]![1],
    a.coords[0]![0],
    b.coords[0]![1],
    b.coords[0]![0],
  ) < 8000;

/**
 * Which of a day's tornadoes a chase keeps after its times or route changed: the ones already
 * kept, and any the old drive was too early or late to be looked up with. One taken off before
 * stays off. Every time here is in epoch seconds.
 */
export function stillKept(
  found: readonly TornadoInput[],
  before: readonly TornadoInput[],
  old: { from: number; to: number },
): Set<number> {
  const out = new Set<number>();
  found.forEach((t, i) => {
    const known = before.some((b) => same(t, b));
    const inReach =
      t.start >= old.from - 2 * 3600 && t.start <= old.to + 2 * 3600;
    if (known || !inReach) out.add(i);
  });
  return out;
}

/** A tornado with its times moved by `by` seconds. */
export const movedBy = (t: TornadoInput, by: number): TornadoInput => ({
  ...t,
  start: t.start + by,
  end: t.end + by,
  ...(t.times ? { times: t.times.map((x) => x + by) } : {}),
});

/** A drawn route's own stops with the new times, so opening it again shows them. */
export function redrawn(
  drawn: DrawnRoute,
  points: readonly TimePoint[],
  zone: string,
): DrawnRoute {
  const to = remap(points);
  const stops = drawn.stops.map((p, i) => ({
    p: { ...p },
    t: Math.round(to(drawn.times[i]!)),
  }));
  const put = (q: { p: (typeof stops)[number]["p"]; t: number }, t: number) => {
    q.t = t;
    q.p.clock = clockAt(t, zone);
    q.p.day = daysApart(drawn.date, dateAt(t, zone));
  };
  for (const x of points)
    if (x.stop !== undefined && x.t !== x.was) put(stops[x.stop]!, x.t);
  // A time given to a place between two stops becomes a stop of its own.
  for (const x of points)
    if (x.kind === "added") {
      const q = { p: { lat: x.lat, lon: x.lon, clock: "" }, t: x.t };
      put(q, x.t);
      stops.push(q);
    }
  stops.sort((a, b) => a.t - b.t);
  return {
    ...drawn,
    stops: stops.map((q) => q.p),
    times: stops.map((q) => q.t),
  };
}
