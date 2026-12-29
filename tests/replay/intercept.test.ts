import { describe, expect, it } from "vitest";
import {
  compass,
  nearestOnTrack,
  retimeFrom,
  sightArrow,
  timeAlong,
  type SurveyTrack,
} from "@/features/replay/import/intercept";
import {
  localEpoch,
  timeRoute,
  type RouteStop,
} from "@/features/replay/import/route";
import { straightLeg } from "@/features/replay/import/routing";
import { packChase, unpackChase } from "@/features/replay/chaselog/codec";

const CHI = "America/Chicago";
const DAY = "2026-05-20";
const at = (lat: number, clock = "", day = 0): RouteStop => ({
  lat,
  lon: -97.5,
  clock,
  day,
});
const legsOf = (stops: RouteStop[]) =>
  stops.slice(1).map((b, i) => straightLeg(stops[i]!, b));
const epoch = (c: string, d = DAY) => localEpoch(d, c, CHI)!;
const retime = (stops: RouteStop[], i: number, c: string) =>
  retimeFrom(stops, legsOf(stops), i, epoch(c), DAY, CHI);

describe("the Intercept Point", () => {
  const track: SurveyTrack = {
    ef: "EF2",
    coords: [
      [-97.4, 35],
      [-97.2, 35],
    ],
    start: 1000,
    end: 1600,
  };

  it("finds the spot on a path and when the tornado was there", () => {
    const n = nearestOnTrack(track.coords, [35.05, -97.3]);
    expect(n.along).toBeCloseTo(0.5, 2);
    expect(timeAlong(track, n.along)).toBe(1300);
    expect(compass([35, -97.5], n.point)).toBe("east");
  });

  it("draws an arrow from the car to the tornado", () => {
    const ring = sightArrow([35, -97.5], [35, -97.3]);
    expect(ring[0]).toEqual(ring[ring.length - 1]);
    expect(ring[3]![0]).toBeCloseTo(-97.3, 6);
    expect(ring[3]![1]).toBeCloseTo(35, 6);
  });

  it("times a route with no times at all from the one sight", () => {
    const stops = [at(35), at(35.5), at(36)];
    const r = retime(stops, 1, "17:30");
    expect(r.stops[1]!.clock).toBe("17:30");
    // About 34.5 miles each way at 45 mph.
    expect(r.stops[0]!.clock).toBe("16:43");
    expect(r.stops[2]!.clock).toBe("18:17");
    expect(timeRoute(r.stops, legsOf(r.stops), DAY, CHI).problems).toEqual([]);
  });

  it("keeps times that fit and reworks the ones that cannot be", () => {
    const stops = [at(35, "12:00"), at(35.5, "17:45"), at(36, "19:00")];
    const r = retime(stops, 1, "17:30");
    expect(r.stops.map((s) => s.clock)).toEqual(["12:00", "17:30", "19:00"]);
    const late = retime(
      [at(35, "17:20"), at(35.5), at(36, "17:31")],
      1,
      "17:30",
    );
    expect(late.changed).toEqual([0, 1, 2]);
    expect(
      timeRoute(late.stops, legsOf(late.stops), DAY, CHI).problems,
    ).toEqual([]);
  });

  it("leaves another day's stops alone", () => {
    const stops = [at(35, "20:00", -1), at(35.5, "", -1), at(36)];
    const r = retime(stops, 2, "16:00");
    expect(r.stops[0]).toMatchObject({ clock: "20:00", day: -1 });
    expect(r.stops[1]).toMatchObject({ clock: "", day: -1 });
  });

  it("is saved with the chase, counted from its start", () => {
    const fixes: [number, number, number][] = [
      [5000, 35, -97.5],
      [5600, 35.1, -97.5],
    ];
    const saved = packChase("t", CHI, fixes, [], {
      t: 5300,
      at: [35.05, -97.5],
      seen: [35.05, -97.3],
      ef: "EF2",
    });
    expect(unpackChase(saved).intercept).toMatchObject({ t: 300, ef: "EF2" });
  });
});
