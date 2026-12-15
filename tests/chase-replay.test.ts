import { describe, expect, it } from "vitest";
import {
  meets,
  pathMiles,
  thin,
  trimEnds,
  type Fix,
} from "@/lib/chasereplay/core";

// A straight drive north, about 0.69 miles per fix, 40 fixes (about 27 miles).
const track: Fix[] = Array.from({ length: 40 }, (_, i) => [
  i * 60,
  35 + i * 0.01,
  -97,
]);

describe("chase day replay", () => {
  it("cuts the first and last five miles so home never shows", () => {
    const t = trimEnds(track);
    expect(pathMiles(track)).toBeCloseTo(26.9, 0);
    expect(t[0][1]).toBeGreaterThan(35 + 5 / 69.1 - 0.011);
    expect(t.at(-1)![1]).toBeLessThan(35.39 - 5 / 69.1 + 0.011);
    expect(trimEnds(track.slice(0, 10))).toEqual([]);
  });
  it("thins long tracks and keeps both ends", () => {
    const t = thin(track, 5);
    expect(t).toHaveLength(5);
    expect(t[0]).toEqual(track[0]);
    expect(t[4]).toEqual(track[39]);
  });
  it("finds the moment the chaser was closest to a tornado on the ground", () => {
    const m = meets(track, [
      {
        name: "Test",
        ef: "EF2",
        start: 900,
        end: 1500,
        coords: [
          [-96.98, 35.2],
          [-96.97, 35.21],
        ],
      },
      { name: "Far", ef: "EF1", start: 900, end: 1500, coords: [[-90, 35.2]] },
    ]);
    expect(m).toHaveLength(1);
    expect(m[0].name).toBe("Test");
    expect(m[0].at).toBe(1200);
    expect(m[0].mi).toBeLessThan(1.5);
  });
});
