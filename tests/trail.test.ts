import { describe, expect, it } from "vitest";
import { drawProgress, toRgb, trailGradient } from "@/lib/map/trail";

const positions = (g: unknown[]) =>
  g.slice(3).filter((_, i) => i % 2 === 0) as number[];

describe("route trail gradient", () => {
  it("reads hex and rgb colours", () => {
    expect(toRgb("#f80")).toEqual([255, 136, 0]);
    expect(toRgb("rgb(1, 2, 3)")).toEqual([1, 2, 3]);
    expect(toRgb("nonsense")).toEqual([255, 210, 63]);
  });
  it("always has strictly ascending stops inside 0 to 1", () => {
    for (const h of [0, 0.01, 0.2, 0.5, 0.99, 1, 1.1, 1.25]) {
      const p = positions(trailGradient(h, [10, 200, 30], 0.35));
      expect(p[0]).toBe(0);
      expect(p[p.length - 1]).toBe(1);
      for (let i = 1; i < p.length; i++) expect(p[i]).toBeGreaterThan(p[i - 1]);
    }
  });
  it("is clear ahead of the head and white-hot at it", () => {
    const g = trailGradient(0.5, [10, 200, 30], 0.35) as unknown[];
    expect(g).toContain("rgba(255,255,255,1.000)");
    expect(g[g.length - 1]).toMatch(/,0\.000\)$/);
  });
  it("draws, then settles", () => {
    expect(drawProgress(0, 5000)).toBe(0);
    expect(drawProgress(5000, 5000)).toBe(1);
    expect(drawProgress(5000 + 900, 5000)).toBeCloseTo(1.25);
    expect(drawProgress(2500, 5000)).toBeCloseTo(0.5);
  });
});
