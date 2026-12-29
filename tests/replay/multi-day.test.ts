import { describe, expect, it } from "vitest";
import {
  drawnTrack,
  localEpoch,
  timeRoute,
  withStopDay,
  type RouteStop,
} from "@/features/replay/import/route";
import {
  datesBetween,
  driveSeconds,
  parkedTimes,
  shiftDate,
  splitDrives,
} from "@/features/replay/import/drives";
import { summarise } from "@/features/replay/import/build";
import {
  decodePolyline,
  encodePolyline,
  straightLeg,
  thinRoad,
} from "@/features/replay/import/routing";
import { discoverForRoute } from "@/features/replay/import/sources";
import { packChase, unpackChase } from "@/features/replay/chaselog/codec";

const CHI = "America/Chicago";
const at = (lat: number, clock = "", day = 0): RouteStop => ({
  lat,
  lon: -97.5,
  clock,
  day,
});
const legsOf = (stops: RouteStop[]) =>
  stops.slice(1).map((b, i) => straightLeg(stops[i]!, b));
const run = (stops: RouteStop[]) =>
  timeRoute(stops, legsOf(stops), "2026-05-20", CHI);
const epoch = (d: string, c: string) => localEpoch(d, c, CHI)!;

// Out the evening before, a night 35 miles up the road, the chase the next afternoon.
const trip = [
  at(35, "17:00", -1),
  at(35.5, "18:00", -1),
  at(35.5, "13:00"),
  at(36, "14:00"),
];

describe("a chase over several days", () => {
  it("moves a stop's day and keeps the days in order", () => {
    const stops = [at(35), at(35.1), at(35.2), at(35.3)];
    expect(withStopDay(stops, 0, -1).map((s) => s.day)).toEqual([-1, 0, 0, 0]);
    expect(withStopDay(stops, 2, 1).map((s) => s.day)).toEqual([0, 0, 1, 1]);
    expect(withStopDay(stops, 2, -1).map((s) => s.day)).toEqual([
      -1, -1, -1, 0,
    ]);
  });

  it("times each stop on its own day and waits the night out", () => {
    const r = run(trip);
    expect(r.problems).toEqual([]);
    expect(r.times[0]).toBe(epoch("2026-05-19", "17:00"));
    expect(r.times[2]).toBe(epoch("2026-05-20", "13:00"));
    expect(parkedTimes(r.fixes)).toEqual([
      [epoch("2026-05-19", "18:00"), epoch("2026-05-20", "13:00")],
    ]);
    expect(driveSeconds(r.fixes)).toBe(2 * 3600);
    expect(splitDrives(r.fixes)).toHaveLength(2);
  });

  it("leaves the night stop in time to make the next morning's first time", () => {
    // The first stop of day two is 35 miles from where the night was spent.
    const r = run([
      at(35, "17:00", -1),
      at(35.5, "18:00", -1),
      at(36, "12:00"),
    ]);
    expect(r.problems).toEqual([]);
    const [[from, to]] = parkedTimes(r.fixes) as [[number, number]];
    expect(from).toBe(epoch("2026-05-19", "18:00"));
    // About 34.5 miles at 45 mph is 46 minutes.
    expect(epoch("2026-05-20", "12:00") - to).toBeGreaterThan(2600);
    expect(epoch("2026-05-20", "12:00") - to).toBeLessThan(2900);
  });

  it("asks for a time on a day that has none", () => {
    const r = run([at(35, "17:00", -1), at(35.5), at(36, "12:00", 1)]);
    expect(r.problems).toEqual(["Give one stop on May 20 a time."]);
  });

  it("files the chase under the picked date and keeps the whole span", () => {
    const r = run(trip);
    const sum = summarise(drawnTrack(r, legsOf(trip), "2026-05-20"));
    expect(sum.day).toBe("2026-05-20");
    expect([sum.firstDay, sum.lastDay]).toEqual(["2026-05-19", "2026-05-20"]);
    const saved = unpackChase(packChase("t", CHI, r.fixes, []));
    expect(
      parkedTimes(saved.track.map(([t, a, o]) => [t, a, o] as const)),
    ).toHaveLength(1);
  });

  it("a drive past midnight stays one day", () => {
    const late = [at(35, "22:00"), at(35.5, "01:00")];
    const sum = summarise(drawnTrack(run(late), legsOf(late), "2026-05-20"));
    expect([sum.firstDay, sum.lastDay]).toEqual(["2026-05-20", "2026-05-20"]);
  });

  it("counts dates", () => {
    expect(shiftDate("2026-03-01", -1)).toBe("2026-02-28");
    expect(datesBetween("2026-12-31", "2027-01-02")).toEqual([
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
    ]);
  });

  it("counts every day's tornadoes from the start of the chase", async () => {
    const r = run(trip);
    const T0 = r.fixes[0]![0];
    const down = epoch("2026-05-20", "13:30");
    const answer = (async (url: string) => {
      const u = decodeURIComponent(String(url));
      const lines = u.includes("starttime");
      return new Response(
        JSON.stringify({
          features: lines
            ? [
                {
                  attributes: {
                    objectid: 1,
                    efscale: "EF2",
                    starttime: down * 1000,
                    endtime: (down + 600) * 1000,
                    length: 5,
                    width: 200,
                  },
                  geometry: {
                    paths: [
                      [
                        [-97.4, 35.7],
                        [-97.3, 35.75],
                      ],
                    ],
                  },
                },
              ]
            : [],
        }),
      );
    }) as never;
    const b = await discoverForRoute(r.fixes, CHI, { fetchImpl: answer });
    expect(b.tornadoes.map((t) => t.start)).toEqual([down - T0]);
  });

  it("carries a route of hundreds of stops", () => {
    const stops = Array.from({ length: 400 }, (_, i) =>
      at(30 + i * 0.04, i === 0 ? "06:00" : i === 399 ? "23:00" : ""),
    );
    expect(run(stops).problems).toEqual([]);
    const g: [number, number][] = [
      [-97.5, 35],
      [-97.45, 35.00001],
      [-97.4, 35],
      [-97.4, 35.2],
    ];
    expect(thinRoad(g)).toEqual([g[0], g[2], g[3]]);
    expect(decodePolyline(encodePolyline(g), 5)).toEqual(g);
  });
});
