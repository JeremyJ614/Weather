import { gzipSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import {
  NEAR_MI,
  beats,
  lastFinished,
  nearTarget,
  thinLine,
  verdictOf,
  verifyClip,
  type VReport,
  type VWarn,
} from "@/lib/chase/verify";

vi.mock("server-only", () => ({}));

// Target near Turin, IA; one degree of latitude is about 69 miles.
const T = { lat: 42, lon: -96 };
const at = (dLat: number, k: VReport["k"], dLon = 0): VReport => ({
  t: Date.parse("2026-05-17T21:00:00Z") + dLat * 1000,
  la: T.lat + dLat,
  lo: T.lon + dLon,
  k,
  m: null,
  p: "",
});
const target = (lat: number, lon: number) => ({
  place: "near Turin, IA",
  lat,
  lon,
  score: 80,
  peak: "2026-05-17T22:00:00Z",
  mode: { mode: "Discrete supercells", flavor: "Classic", hailIn: 2 },
  bust: { pct: 20, reasons: [] },
  spc: { cat: 4, torn: 10 },
  why: [],
});
const empty = { reports: [], warnings: [], tracks: [] };

describe("chase check scoring", () => {
  it("counts a report 49 miles out and leaves one 51 miles out", () => {
    const n = nearTarget(T, {
      ...empty,
      reports: [at(49 / 69.05, "t"), at(51 / 69.05, "h")],
    });
    expect(n.tor).toBe(1);
    expect(n.hail).toBe(0);
    expect(n.closest).toBe(49);
    expect(n.closestKind).toBe("t");
  });

  it("counts each kind and finds the closest report anywhere", () => {
    const n = nearTarget(T, {
      ...empty,
      reports: [at(0.1, "w"), at(0.2, "h"), at(0.3, "h"), at(5, "t")],
    });
    expect([n.tor, n.wind, n.hail]).toEqual([0, 1, 2]);
    expect(n.closest).toBe(7);
  });

  it("counts a warning whose outline holds the target or reaches the ring", () => {
    const box = (x: number): VWarn => ({
      t: 0,
      k: "TO",
      r: 0,
      ring: [
        [x - 0.2, 41.8],
        [x + 0.2, 41.8],
        [x + 0.2, 42.2],
        [x - 0.2, 42.2],
        [x - 0.2, 41.8],
      ],
    });
    // Around the target, 40 miles east (its west edge is inside the ring), and 3 degrees east.
    const n = nearTarget(T, {
      ...empty,
      warnings: [box(-96), box(-95.0), box(-93)],
    });
    expect(n.warned).toBe(2);
  });

  it("keeps the strongest surveyed rating inside the ring", () => {
    const n = nearTarget(T, {
      ...empty,
      tracks: [
        { ef: "EF1", pts: [[-96.1, 42.1]] },
        { ef: "EF3", pts: [[-96.3, 42.2]] },
        { ef: "EF4", pts: [[-90, 42]] },
      ],
    });
    expect(n.surveyed).toBe("EF3");
  });

  it("says plainly when both targets had a tornado inside the rule", () => {
    const v = verdictOf(
      {
        quiet: false,
        targets: [target(42, -96), target(40, -99)],
        reports: [at(0.1, "t"), { ...at(0, "t"), la: 40.2, lo: -99 }],
        warnings: [],
        tracks: [],
      },
      { grade: 100, letter: "A+", tag: "Tornado on target" },
    );
    expect(v.headline).toBe(
      `Both targets inside ${NEAR_MI} miles of a tornado report`,
    );
    expect(v.letter).toBe("A+");
    expect(v.nation.tor).toBe(2);
  });

  it("names the one target that got severe storms", () => {
    const v = verdictOf({
      quiet: false,
      targets: [target(42, -96), target(35, -99)],
      reports: [at(0.2, "h")],
      warnings: [],
      tracks: [],
    });
    expect(v.headline).toBe("Severe storms reached target 1");
    expect(v.grade).toBeNull();
  });

  it("gives the miss distance when storms fired elsewhere", () => {
    const v = verdictOf({
      quiet: false,
      targets: [target(42, -96)],
      reports: [at(2, "w")],
      warnings: [],
      tracks: [],
    });
    expect(v.headline).toBe(
      "Storms fired elsewhere: the closest report was 138 miles out",
    );
  });

  it("is honest about a quiet outlook either way", () => {
    expect(verdictOf({ quiet: true, targets: [], ...empty }).headline).toBe(
      "The outlook stayed quiet, and so did the country",
    );
    expect(
      verdictOf({
        quiet: true,
        targets: [],
        reports: [at(5, "h"), at(6, "w")],
        warnings: [],
        tracks: [],
      }).headline,
    ).toBe("The outlook stayed quiet, but 2 storm reports came in");
  });
});

describe("chase check timeline", () => {
  it("adds one beat per target and paces with the speed", () => {
    const two = beats(2);
    expect(two.targets).toHaveLength(2);
    expect(two.verdict.at + two.verdict.len).toBeCloseTo(two.total, 1);
    expect(beats(1).total).toBeLessThan(two.total);
    expect(beats(0).lit.len).toBe(0);
    expect(beats(2, "slow").total).toBeGreaterThan(two.total);
    expect(beats(2, "fast").total).toBeLessThan(two.total);
  });

  it("gives the Social Corner the same length from its options", () => {
    expect(verifyClip("2", "normal")).toBe(beats(2).total);
    expect(verifyClip(undefined, undefined)).toBe(beats(2).total);
    // More than two targets: the day retargeted, which adds its own part unless it's switched off.
    expect(verifyClip("9", "fast")).toBe(beats(2, "fast", true).total);
    expect(verifyClip("9", "fast", "off")).toBe(beats(2, "fast").total);
  });

  it("defaults to the latest day whose 12Z to 12Z has ended", () => {
    const now = Date.parse("2026-12-15T09:00:00Z");
    expect(lastFinished(["2026-12-15", "2026-12-14", "2026-12-13"], now)).toBe(
      "2026-12-13",
    );
    expect(
      lastFinished(["2026-12-14"], Date.parse("2026-12-15T12:00:00Z")),
    ).toBe("2026-12-14");
    expect(lastFinished([], now)).toBeNull();
  });
});

describe("chase check payload", () => {
  it("thins a line to its size, keeps both ends and drops repeats", () => {
    const line = Array.from(
      { length: 101 },
      (_, i) => [-96 + i * 0.01, 42] as [number, number],
    );
    const out = thinLine(line, 12);
    expect(out.length).toBeLessThanOrEqual(13);
    expect(out[0]).toEqual([-96, 42]);
    expect(out[out.length - 1]).toEqual([-95, 42]);
    expect(
      thinLine(
        [
          [1, 1],
          [1.001, 1.001],
          [2, 2],
        ],
        10,
      ),
    ).toEqual([
      [1, 1],
      [2, 2],
    ]);
  });

  it("reads one day out of an archived year file", async () => {
    const { dayFromYear } = await import("@/lib/chase/verifyRun");
    const gz = gzipSync(
      JSON.stringify([
        { day: "2024-05-06", data: { day: "2024-05-06", quiet: false } },
        { day: "2024-05-07", data: { day: "2024-05-07", quiet: true } },
      ]),
    );
    expect(dayFromYear(gz, "2024-05-07")).toEqual({
      day: "2024-05-07",
      quiet: true,
    });
    expect(dayFromYear(gz, "2024-05-08")).toBeNull();
  });
});
