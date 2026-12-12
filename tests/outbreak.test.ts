import { describe, expect, it } from "vitest";
import {
  dayOfYear,
  outbreakOf,
  partOf,
  polyLen,
  polysOf,
  scaleOf,
  schedule,
  spanLabel,
  superOf,
} from "@/features/tv/scenes/video/outbreak";
import { buildSeason, type Track } from "@/features/tv/scenes/video/season";

const trk = (
  date: string,
  ef: string,
  d: string,
  o: Partial<Track> = {},
): Track => ({
  d,
  ef,
  date,
  st: "MS",
  miles: 10,
  yards: 100,
  deaths: 0,
  hurt: 0,
  wfo: "JAN",
  ...o,
});

describe("outbreak draw-on helpers", () => {
  it("reads a path into polylines", () => {
    expect(polysOf("M1 2L3 4L5.5 6")).toEqual([
      [
        [1, 2],
        [3, 4],
        [5.5, 6],
      ],
    ]);
    expect(polysOf("M1 2L3 4M10 10L20 10").length).toBe(2);
    expect(polysOf("M1 2")).toEqual([]);
  });
  it("cuts a polyline to a share of its length", () => {
    const p: [number, number][] = [
      [0, 0],
      [10, 0],
      [10, 10],
    ];
    expect(polyLen(p)).toBe(20);
    expect(partOf(p, 0.25)).toEqual([
      [0, 0],
      [5, 0],
    ]);
    expect(partOf(p, 0.75)).toEqual([
      [0, 0],
      [10, 0],
      [10, 5],
    ]);
    expect(partOf(p, 1)).toBe(p);
  });
  it("finds the busiest day and tallies it", () => {
    const raw = [
      trk("2024-04-26", "EF1", "M1 1L2 2"),
      trk("2024-04-27", "EF4", "M10 10L12 12", {
        deaths: 3,
        hurt: 9,
        miles: 40,
      }),
      trk("2024-04-27", "EF0", "M5 5L6 6", { st: "AL" }),
      trk("2024-04-27", "EFU", "M7 7L8 8", { st: "AL" }),
    ];
    const season = buildSeason(2024, raw, Date.UTC(2025, 0, 2));
    const o = outbreakOf(season)!;
    expect(o.total).toBe(3);
    expect(o.byLvl).toEqual([2, 0, 0, 0, 1, 0]);
    expect(o.deaths).toBe(3);
    expect(o.strongest.ef).toBe("EF4");
    expect(o.longest.miles).toBe(40);
    expect(o.states).toEqual([
      { st: "AL", n: 2 },
      { st: "MS", n: 1 },
    ]);
  });
  it("has nothing for a quiet year", () => {
    expect(outbreakOf(buildSeason(2024, [], Date.UTC(2025, 0, 2)))).toBeNull();
  });
  it("lands tracks west to east across the window", () => {
    const season = buildSeason(
      2024,
      [
        trk("2024-04-27", "EF1", "M50 1L51 2"),
        trk("2024-04-27", "EF1", "M10 1L11 2", { miles: 100 }),
        trk("2024-04-27", "EF1", "M30 1L31 2"),
      ],
      Date.UTC(2025, 0, 2),
    );
    const o = outbreakOf(season)!;
    const s = schedule(o.tracks, 2, 10);
    const byX = o.tracks
      .map((t, i) => [t.a[0], s.at[i]])
      .sort((a, b) => a[0] - b[0]);
    expect(byX.map((r) => r[1])).toEqual([2, 6, 10]);
    expect(Math.max(...s.dur)).toBe(2.4);
  });
});

describe("Super Outbreaks", () => {
  it("knows the two outbreaks and nothing else", () => {
    expect(superOf("super74")?.year).toBe(1974);
    expect(superOf("super11")?.from).toBe("04-25");
    expect(superOf("day")).toBeNull();
    expect(superOf(undefined)).toBeNull();
    expect(superOf("toString")).toBeNull();
  });

  it("labels one day or a run of days", () => {
    expect(
      spanLabel(2011, dayOfYear(2011, "04-27"), dayOfYear(2011, "04-27")),
    ).toBe("APR 27");
    expect(
      spanLabel(2011, dayOfYear(2011, "04-25"), dayOfYear(2011, "04-28")),
    ).toBe("APR 25 TO 28");
    expect(
      spanLabel(2011, dayOfYear(2011, "03-31"), dayOfYear(2011, "04-02")),
    ).toBe("MAR 31 TO APR 2");
  });

  it("counts days from January 1, leap years included", () => {
    expect(dayOfYear(2011, "01-01")).toBe(0);
    expect(dayOfYear(2011, "04-25")).toBe(114);
    expect(dayOfYear(1976, "03-01")).toBe(60);
  });

  it("rates old tornadoes on the Fujita scale and new ones on the Enhanced scale", () => {
    expect(scaleOf(1974)).toBe("F");
    expect(scaleOf(2006)).toBe("F");
    expect(scaleOf(2007)).toBe("EF");
  });
});

describe("a run of days", () => {
  const raw = [
    trk("2011-04-25", "EF1", "M10 10 L20 20"),
    trk("2011-04-27", "EF4", "M30 30 L50 50", { deaths: 5 }),
    trk("2011-04-27", "EF2", "M5 5 L9 9"),
    trk("2011-04-29", "EF0", "M1 1 L2 2"),
  ];
  const season = buildSeason(2011, raw, Date.UTC(2012, 0, 1));

  it("takes every track of the run and none outside it", () => {
    const ob = outbreakOf(season, {
      from: dayOfYear(2011, "04-25"),
      to: dayOfYear(2011, "04-28"),
    });
    expect(ob?.total).toBe(3);
    expect(ob?.deaths).toBe(5);
    expect(ob?.last).toBeGreaterThan(ob?.day ?? 0);
  });

  it("draws day by day, and west to east within a day", () => {
    const ob = outbreakOf(season, {
      from: dayOfYear(2011, "04-25"),
      to: dayOfYear(2011, "04-28"),
    });
    const { at } = schedule(ob?.tracks ?? [], 0, 10);
    const order = (ob?.tracks ?? [])
      .map((t, i) => ({ date: t.date, x: t.a[0], at: at[i] }))
      .sort((p, q) => p.at - q.at);
    expect(order.map((o) => o.date)).toEqual([
      "2011-04-25",
      "2011-04-27",
      "2011-04-27",
    ]);
    expect(order[1].x).toBeLessThan(order[2].x);
  });
});
