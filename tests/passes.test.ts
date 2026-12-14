import { describe, expect, it } from "vitest";
import { passes, passScore, sunlit } from "@/lib/sky/passes";

const ISS = {
  id: 25544,
  name: "ISS (ZARYA)",
  l1: "1 25544U 98067A   26347.51652240  .00005544  00000+0  10554-3 0  9992",
  l2: "2 25544  51.6312 132.5563 0007130 125.1061 235.0597 15.49861727599556",
};
const OKC = { lat: 35.47, lon: -97.52 };
const T0 = Date.UTC(2026, 11, 13, 12);

describe("satellite passes", () => {
  it("finds the station's passes over a place, rise before peak before set", () => {
    const list = passes(ISS, OKC, T0, T0 + 5 * 86_400_000);
    expect(list.length).toBeGreaterThan(8);
    for (const p of list) {
      expect(p.rise.t).toBeLessThan(p.peak.t);
      expect(p.peak.t).toBeLessThan(p.set.t);
      expect(p.peak.el).toBeGreaterThanOrEqual(10);
      expect(p.peak.el).toBeLessThanOrEqual(90);
      // A pass of the station lasts a few minutes up to about eleven.
      expect(p.set.t - p.rise.t).toBeLessThan(12 * 60_000);
    }
    const seen = list.filter((p) => p.seen);
    for (const p of seen) {
      expect(p.mag).not.toBeNull();
      expect(p.mag!).toBeLessThan(2);
      expect(passScore(p, 0)).toBeGreaterThan(0);
    }
  });
  it("puts a point behind the Earth in its shadow", () => {
    const sun = { x: 1.5e8, y: 0, z: 0 };
    expect(sunlit({ x: -6800, y: 0, z: 0 }, sun)).toBe(false);
    expect(sunlit({ x: -6800, y: 6800, z: 0 }, sun)).toBe(true);
    expect(sunlit({ x: 6800, y: 0, z: 0 }, sun)).toBe(true);
  });
});
