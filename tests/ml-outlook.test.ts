import { describe, expect, it } from "vitest";
import {
  areasOf,
  scoreboard,
  stepOf,
  upsample,
  type MlOutlook,
} from "@/lib/ml/outlook";
import { mlBeats, mlClip, mlViews } from "@/lib/tv/beats";

const grid: MlOutlook["grid"] = { lat0: 24, lon0: -125, w: 60, h: 27, step: 1 };

describe("SSWX AI Outlook", () => {
  it("maps probabilities onto SPC's five likelihood steps", () => {
    expect(stepOf("torn", 1)).toBe(0);
    expect(stepOf("torn", 2)).toBe(1);
    expect(stepOf("torn", 10)).toBe(3);
    expect(stepOf("torn", 45)).toBe(5);
    expect(stepOf("hail", 4)).toBe(0);
    expect(stepOf("hail", 15)).toBe(2);
    expect(stepOf("wind", 60)).toBe(5);
  });

  it("upsamples a grid without moving its corners", () => {
    const u = upsample([0, 1, 2, 3], 2, 2, 3);
    expect(u.w).toBe(4);
    expect(u.v[0]).toBe(0);
    expect(u.v[u.v.length - 1]).toBe(3);
  });

  it("draws an area where the odds reach a level, at the right place", () => {
    const v = new Array(grid.w * grid.h).fill(0);
    // A 15% blob over Oklahoma (35 N, 97 W).
    for (let j = 9; j <= 13; j++)
      for (let i = 26; i <= 30; i++) v[j * grid.w + i] = 15;
    const a = areasOf(v, grid, [5, 15, 30]);
    expect(a.map((x) => x.level)).toEqual([1, 2]);
    const ring = a[1].geometry.coordinates[0][0];
    const lon = ring.reduce((s, p) => s + p[0], 0) / ring.length;
    const lat = ring.reduce((s, p) => s + p[1], 0) / ring.length;
    expect(lon).toBeGreaterThan(-99);
    expect(lon).toBeLessThan(-95);
    expect(lat).toBeGreaterThan(33);
    expect(lat).toBeLessThan(37);
  });

  it("totals the scoreboard over days SPC was scored too", () => {
    const s = { reports: 10, boxes: 4, hit_sswx: 2, hit_spc: 2 };
    const b = scoreboard({
      built: "",
      days: [
        { day: "2026-12-01", torn: { ...s, sswx: 1, spc: 2 } },
        { day: "2026-12-02", torn: { ...s, sswx: 3, spc: 2 } },
        { day: "2026-12-03", torn: { ...s, sswx: 1, spc: null } },
      ],
    });
    const t = b.find((x) => x.hz === "torn")!;
    expect(t.n).toBe(2);
    expect(t.wins).toBe(1);
    expect(t.sswx).toBe(2);
  });

  it("times the video from its options", () => {
    expect(mlViews("all", "1")).toHaveLength(4);
    expect(mlViews("all", "3")).toHaveLength(1);
    expect(mlViews("all", 1)).toBe(mlViews("all", 2));
    const full = mlBeats("normal", 4, true);
    expect(full.score).not.toBeNull();
    expect(mlClip({ maps: "cat", score: "off" })).toBeLessThan(
      mlClip({ maps: "all", score: "on" }),
    );
  });
});
