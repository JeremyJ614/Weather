import { describe, expect, it } from "vitest";
import {
  drawnOf,
  packChase,
  unpackChase,
} from "@/features/replay/chaselog/codec";
import {
  placeOnRoute,
  redrawn,
  remap,
  retimed,
  stillKept,
  timePoints,
  timeProblem,
} from "@/features/replay/chaselog/edit";
import {
  drawnTrack,
  localEpoch,
  timeRoute,
  type RouteStop,
} from "@/features/replay/import/route";
import { straightLeg } from "@/features/replay/import/routing";
import type { TornadoInput } from "@/features/replay/core/chase";

const CHI = "America/Chicago";
const DAY = "2026-05-20";
const at = (lat: number, clock = "", day = 0): RouteStop => ({
  lat,
  lon: -97.5,
  clock,
  day,
});
const epoch = (c: string, d = DAY) => localEpoch(d, c, CHI)!;
const draw = (stops: RouteStop[]) => {
  const legs = stops.slice(1).map((b, i) => straightLeg(stops[i]!, b));
  const r = timeRoute(stops, legs, DAY, CHI);
  expect(r.problems).toEqual([]);
  return drawnTrack(r, legs, DAY, undefined, {
    date: DAY,
    roads: true,
    stops,
    times: r.times.map((t) => t!),
  });
};
const torn = (start: number, lat = 35.5): TornadoInput => ({
  name: "x",
  ef: "EF1",
  start,
  end: start + 300,
  coords: [
    [-97.4, lat],
    [-97.3, lat],
  ],
});

describe("changing a saved chase", () => {
  const stops = [at(35, "12:00"), at(35.5), at(36, "15:00"), at(36.5, "17:00")];
  const track = draw(stops);

  it("keeps the stops a route was drawn from", () => {
    const saved = packChase("t", CHI, track.fixes, [], undefined, track.drawn);
    expect(drawnOf(saved)).toEqual(track.drawn);
    expect(unpackChase(saved).track.length).toBeGreaterThan(1);
    expect(drawnOf(packChase("t", CHI, track.fixes, []))).toBeNull();
  });

  it("lists the ends and the stops that were given a time", () => {
    expect(
      timePoints(track.fixes, track.drawn).map((p) => [p.kind, p.stop]),
    ).toEqual([
      ["start", 0],
      ["stop", 2],
      ["end", 3],
    ]);
  });

  it("stretches the drive between the times that were changed", () => {
    const points = timePoints(track.fixes, track.drawn);
    points[1]!.t = epoch("14:00");
    const fixes = retimed(track.fixes, points);
    expect(fixes[0]![0]).toBe(epoch("12:00"));
    expect(fixes[fixes.length - 1]![0]).toBe(epoch("17:00"));
    expect(remap(points)(epoch("13:30"))).toBe(epoch("13:00"));
    expect(fixes.every((f, i) => !i || f[0] > fixes[i - 1]![0])).toBe(true);
    const d = redrawn(track.drawn!, points, CHI);
    expect(d.stops.map((p) => p.clock)).toEqual([
      "12:00",
      "",
      "14:00",
      "17:00",
    ]);
    // Halfway along the first part, now two hours long.
    expect(Math.abs(d.times[1]! - epoch("13:00"))).toBeLessThan(60);
  });

  it("makes a stop of a time given anywhere on the route", () => {
    const points = timePoints(track.fixes, track.drawn);
    const spot = placeOnRoute(track.fixes, [35.25, -97.48]);
    expect(spot.meters).toBeLessThan(2000);
    points.splice(1, 0, {
      lat: spot.lat,
      lon: spot.lon,
      was: spot.t,
      t: epoch("12:30"),
      kind: "added",
    });
    const d = redrawn(track.drawn!, points, CHI);
    expect(d.stops[1]).toMatchObject({ clock: "12:30", day: 0 });
    expect(d.stops).toHaveLength(5);
  });

  it("says when a time can't be", () => {
    const points = timePoints(track.fixes, track.drawn);
    expect(timeProblem(track.fixes, points)).toBeNull();
    points[1]!.t = epoch("12:10");
    expect(timeProblem(track.fixes, points)?.text).toContain("mph");
    points[1]!.t = epoch("11:00");
    expect(timeProblem(track.fixes, points)).toMatchObject({ at: 1 });
  });

  it("keeps a tornado that was taken off taken off, and finds the ones newly in reach", () => {
    const old = { from: epoch("12:00"), to: epoch("17:00") };
    const kept = torn(epoch("15:00"));
    const off = torn(epoch("16:00"), 36);
    const later = torn(epoch("21:00"), 36.4);
    expect([...stillKept([kept, off, later], [kept], old)]).toEqual([0, 2]);
  });
});
