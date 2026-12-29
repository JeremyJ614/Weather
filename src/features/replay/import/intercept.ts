/**
 * The Intercept Point (owner, 2026-12-29): the pin where the chaser first saw the tornado,
 * and the spot on its surveyed path where it was at that moment. The survey says when the
 * tornado was there, so one tap gives the pin its time, and the rest of the route is timed
 * from it.
 */
import { haversine } from "@/features/replay/core/geo";
import { localEpoch, MAX_MPH, ROAD_MPH, type RouteStop } from "./route";
import { shiftDate } from "./drives";
import type { RouteLeg } from "./routing";

export type Intercept = {
  /** When: epoch seconds on a track being saved, seconds from T0 once stored. */
  t: number;
  /** Where the car was, [lat, lon]. */
  at: [number, number];
  /** Where the tornado was, [lat, lon], when it was picked on a surveyed path. */
  seen: [number, number] | null;
  ef: string;
};

export type SurveyTrack = {
  ef: string;
  /** [lon, lat] along the path. */
  coords: [number, number][];
  /** Epoch seconds it touched down and lifted. */
  start: number;
  end: number;
};

const MILE = 1609.344;

/** The point of a path nearest [lat, lon], with how far along the path (0–1) and how far away. */
export function nearestOnTrack(
  coords: [number, number][],
  [lat, lon]: [number, number],
) {
  const k = Math.cos((lat * Math.PI) / 180);
  let total = 0;
  let best = {
    along: 0,
    meters: Infinity,
    point: [lat, lon] as [number, number],
  };
  for (let i = 1; i < coords.length; i += 1) {
    const [ax, ay] = coords[i - 1]!;
    const [bx, by] = coords[i]!;
    const dx = (bx - ax) * k;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const f = len2
      ? Math.max(0, Math.min(1, ((lon - ax) * k * dx + (lat - ay) * dy) / len2))
      : 0;
    const point: [number, number] = [ay + (by - ay) * f, ax + (bx - ax) * f];
    const seg = haversine(ay, ax, by, bx);
    const meters = haversine(lat, lon, point[0], point[1]);
    if (meters < best.meters) best = { along: total + seg * f, meters, point };
    total += seg;
  }
  return { ...best, along: total ? best.along / total : 0 };
}

/** When the tornado was that far along its path. */
export const timeAlong = (t: SurveyTrack, along: number) =>
  Math.round(t.start + (t.end - t.start) * along);

/** "northwest" from one [lat, lon] to another. */
export function compass(from: [number, number], to: [number, number]) {
  const k = Math.cos((from[0] * Math.PI) / 180);
  const deg =
    (Math.atan2((to[1] - from[1]) * k, to[0] - from[0]) * 180) / Math.PI;
  return [
    "north",
    "northeast",
    "east",
    "southeast",
    "south",
    "southwest",
    "west",
    "northwest",
  ][Math.round(((deg + 360) % 360) / 45) % 8]!;
}

/**
 * The shaded arrow from the car to where the tornado was, as a closed [lon, lat] ring: narrow
 * at the car, widening to a head at the tornado.
 */
export function sightArrow(
  from: [number, number],
  to: [number, number],
): [number, number][] {
  const k = Math.cos((from[0] * Math.PI) / 180) || 1;
  const dx = (to[1] - from[1]) * k;
  const dy = to[0] - from[0];
  const d = Math.hypot(dx, dy);
  if (!d) return [];
  // Along the arrow (0 car, 1 tornado) and across it, back to degrees.
  const at = (along: number, across: number): [number, number] => [
    from[1] + (dx * along - dy * across) / k,
    from[0] + dy * along + dx * across,
  ];
  return [
    at(0.04, 0.015),
    at(0.74, 0.07),
    at(0.72, 0.16),
    at(1, 0),
    at(0.72, -0.16),
    at(0.74, -0.07),
    at(0.04, -0.015),
    at(0.04, 0.015),
  ];
}

export const dateAt = (t: number, zone: string) =>
  new Date(t * 1000).toLocaleDateString("en-CA", { timeZone: zone });
export const clockAt = (t: number, zone: string) =>
  new Date(t * 1000).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: zone,
  });
export const daysApart = (a: string, b: string) =>
  Math.round(
    (Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000,
  );

/**
 * The route timed from the moment the chaser first saw the tornado: stop `i` gets that time,
 * a time the drive can't agree with is worked out again, and the first and last stops get one
 * if they had none. Returns the stops and which ones changed.
 */
export function retimeFrom(
  stops: RouteStop[],
  legs: RouteLeg[],
  i: number,
  epoch: number,
  date: string,
  zone: string,
): { stops: RouteStop[]; changed: number[] } {
  const along = [0];
  legs.forEach((l, n) => {
    let m = 0;
    for (let j = 1; j < l.geometry.length; j += 1)
      m += haversine(
        l.geometry[j - 1]![1],
        l.geometry[j - 1]![0],
        l.geometry[j]![1],
        l.geometry[j]![0],
      );
    along.push(along[n]! + m);
  });
  const day = (n: number) => stops[n]!.day ?? 0;
  const had = stops.map((s, n) =>
    s.clock ? localEpoch(shiftDate(date, day(n)), s.clock, zone) : null,
  );
  const out = stops.map((s) => ({ ...s }));
  const changed: number[] = [];
  const set = (n: number, t: number) => {
    const next = {
      clock: clockAt(t, zone),
      day: daysApart(date, dateAt(t, zone)),
    };
    if (next.clock !== stops[n]!.clock || next.day !== day(n)) changed.push(n);
    Object.assign(out[n]!, next);
  };
  const seen = Math.round(epoch / 60) * 60;
  set(i, seen);

  const fast = (MAX_MPH * MILE) / 3600;
  const road = (ROAD_MPH * MILE) / 3600;
  for (const way of [-1, 1]) {
    let k = i;
    let tk = seen;
    for (let j = i + way; j >= 0 && j < stops.length; j += way) {
      const meters = Math.abs(along[k]! - along[j]!);
      const t = had[j] ?? null;
      const agrees = t !== null && (t - tk) * way >= meters / fast;
      const end = way < 0 ? j === 0 : j === stops.length - 1;
      if (agrees) {
        [k, tk] = [j, t!];
      } else if (t !== null || (end && day(j) === day(k))) {
        const gap = Math.ceil(Math.max(60, meters / road) / 60) * 60;
        set(j, tk + way * gap);
        [k, tk] = [j, tk + way * gap];
      }
    }
  }
  // The route's days never run backwards.
  out.forEach((s, n) => {
    const d = out[i]!.day ?? 0;
    if (n < i && (s.day ?? 0) > d) s.day = d;
    if (n > i && (s.day ?? 0) < d) s.day = d;
  });
  return { stops: out, changed: changed.sort((a, b) => a - b) };
}
