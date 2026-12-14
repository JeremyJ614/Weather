import { describe, expect, it } from "vitest";
import type { TornadoInput } from "@/features/replay/core/chase";
import type { ChaseRow } from "@/app/chasing-log/ChaseLogView";
import {
  chaseFacts,
  season,
  stormsOf,
  type Fix,
} from "@/app/chasing-log/stats";

// A car driving east along 35°N for an hour, and tornadoes placed around it.
const track: Fix[] = Array.from({ length: 61 }, (_, i) => [
  i * 60,
  35,
  -98 + i * 0.01,
]);
const tor = (o: Partial<TornadoInput>): TornadoInput => ({
  name: "t",
  ef: "EF2",
  start: 600,
  end: 1800,
  coords: [
    [-97.95, 35.02],
    [-97.75, 35.02],
  ],
  ...o,
});

describe("chase stats", () => {
  it("counts a tornado seen within five miles while on the ground", () => {
    const f = chaseFacts(track, [tor({})]);
    expect(f.seen).toBe(1);
    expect(f.seenEf).toEqual(["EF2"]);
    expect(f.closest).toBeCloseTo(3.1, 0);
    expect(f.storms).toBe(1);
  });
  it("does not count one far away, or one down after the chase ended", () => {
    const far = tor({
      coords: [
        [-97.9, 35.5],
        [-97.7, 35.5],
      ],
    });
    const late = tor({ start: 9000, end: 9600 });
    const f = chaseFacts(track, [far, late]);
    expect(f.seen).toBe(0);
    expect(f.storms).toBe(0);
  });
  it("chains tornadoes from one storm", () => {
    const a = tor({
      start: 0,
      end: 600,
      coords: [
        [-98, 35],
        [-97.9, 35],
      ],
    });
    const b = tor({
      start: 900,
      end: 1500,
      coords: [
        [-97.85, 35.01],
        [-97.8, 35],
      ],
    });
    const c = tor({
      start: 1000,
      end: 1600,
      coords: [
        [-95, 37],
        [-94.9, 37],
      ],
    });
    expect(stormsOf([a, b, c])).toEqual([[0, 1], [2]]);
  });
  it("sums a season and picks the best chase", () => {
    const rows: ChaseRow[] = [
      {
        id: "a",
        title: "Quiet day",
        day: "2026-05-02",
        miles: 300,
        tornadoes: 0,
        strongest: null,
      },
      {
        id: "b",
        title: "Big day",
        day: "2026-05-20",
        miles: 410,
        tornadoes: 3,
        strongest: "EF3",
      },
      {
        id: "c",
        title: "Old",
        day: "2025-06-01",
        miles: 90,
        tornadoes: 1,
        strongest: "EF1",
      },
    ];
    const s = season(
      rows,
      {
        a: { seen: 0, seenEf: [], storms: 0, closest: null },
        b: { seen: 2, seenEf: ["EF1", "EF3"], storms: 1, closest: 0.8 },
      },
      "2026",
    );
    expect(s.chases).toBe(2);
    expect(s.miles).toBe(710);
    expect(s.seen).toBe(2);
    expect(s.strongest).toBe("EF3");
    expect(s.best?.id).toBe("b");
    expect(s.month).toBe("May");
    expect(s.partial).toBe(false);
  });
});
