import { describe, expect, it } from "vitest";
import {
  decodeSketch,
  encodeSketch,
  sketchPath,
} from "@/app/chasing-log/sketch";
import { summarize } from "@/app/chasing-log/summary";
import type { Fix } from "@/app/chasing-log/stats";

// A 2 hour drive east along 36.5N, one fix a minute.
const drive: Fix[] = Array.from({ length: 121 }, (_, i) => [
  1_700_000_000 + i * 60,
  36.5 + Math.sin(i / 20) * 0.05,
  -98 + i * 0.01,
]);

describe("chase summary", () => {
  it("round trips a sketch to 1e-4 degrees", () => {
    const pts: [number, number][] = [
      [36.5, -98],
      [36.5123, -97.9876],
      [36.4, -97.5],
    ];
    const back = decodeSketch(encodeSketch(pts));
    expect(back).toHaveLength(3);
    back.forEach((p, i) => {
      expect(p[0]).toBeCloseTo(pts[i][0], 4);
      expect(p[1]).toBeCloseTo(pts[i][1], 4);
    });
  });
  it("summarizes drive time, box, a sketch of at most 48 points and the facts", () => {
    const s = summarize(drive, []);
    expect(s.duration_min).toBe(120);
    expect(s.bbox[0]).toBeCloseTo(-98, 3);
    expect(s.bbox[2]).toBeCloseTo(-96.8, 3);
    expect(decodeSketch(s.sketch).length).toBeLessThanOrEqual(48);
    expect(s.facts).toMatchObject({ seen: 0, storms: 0, closest: null });
    expect(s.sketch.length).toBeLessThan(2000);
  });
  it("sees a tornado the route passed", () => {
    const s = summarize(drive, [
      {
        name: "T",
        ef: "EF2",
        start: 3000,
        end: 3600,
        coords: [
          [-97.5, 36.52],
          [-97.45, 36.53],
        ],
      },
    ]);
    expect(s.facts.seen).toBe(1);
    expect(s.facts.seenEf).toEqual(["EF2"]);
  });
  it("fits a sketch in its box", () => {
    const p = sketchPath(decodeSketch(summarize(drive, []).sketch), 76, 46)!;
    expect(p.d.startsWith("M")).toBe(true);
    expect(sketchPath([[1, 1]], 76, 46)).toBeNull();
  });
});
