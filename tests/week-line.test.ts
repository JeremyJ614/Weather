import { describe, expect, it } from "vitest";
import {
  dayExtremes,
  monotone,
  tempAxis,
  type Pt,
} from "@/lib/weather/weekLine";

const hour = 3_600_000;
const t0 = Date.UTC(2026, 11, 14, 5); // midnight central

describe("monotone", () => {
  it("passes through every point and never overshoots", () => {
    const xs = [0, 1, 2, 3, 4, 5];
    const ys = [40, 52, 71, 70, 55, 41];
    const c = monotone(xs, ys, 8);
    expect(c.x.length).toBe(41);
    xs.forEach((x, i) => {
      const k = c.x.findIndex((v) => Math.abs(v - x) < 1e-9);
      expect(c.y[k]).toBeCloseTo(ys[i], 6);
    });
    expect(Math.max(...c.y)).toBeLessThanOrEqual(71 + 1e-9);
    expect(Math.min(...c.y)).toBeGreaterThanOrEqual(40 - 1e-9);
  });
  it("holds flat across a flat stretch", () => {
    const c = monotone([0, 1, 2, 3], [50, 60, 60, 50], 6);
    expect(Math.max(...c.y)).toBeLessThanOrEqual(60 + 1e-9);
  });
  it("copes with one point", () => {
    expect(monotone([0], [5], 4)).toEqual({ x: [0], y: [5] });
  });
});

describe("tempAxis", () => {
  it("uses 5 degree steps for a mild week and 10 for a wide one", () => {
    expect(tempAxis(48, 66)).toEqual({ lo: 45, hi: 70, step: 5 });
    const w = tempAxis(12, 58);
    expect(w.step).toBe(10);
    expect(w.lo).toBeLessThanOrEqual(10);
    expect(w.hi).toBeGreaterThanOrEqual(60);
  });
  it("never gets squeezed into a flat axis", () => {
    const a = tempAxis(60, 60);
    expect(a.hi - a.lo).toBeGreaterThanOrEqual(4 * a.step);
    expect(a.lo).toBeLessThanOrEqual(57);
    expect(a.hi).toBeGreaterThanOrEqual(63);
  });
});

describe("dayExtremes", () => {
  const pts: Pt[] = [];
  for (let h = 0; h < 24 * 3; h++)
    pts.push({
      ms: t0 + h * hour,
      f: 50 + 15 * Math.sin(((h - 9) / 24) * 2 * Math.PI) + Math.floor(h / 24),
      day: true,
    });
  it("finds each local day's high and low", () => {
    const d = dayExtremes(pts, "America/Chicago");
    expect(d.map((x) => x.date)).toEqual([
      "2026-12-14",
      "2026-12-15",
      "2026-12-16",
    ]);
    expect(d[0].hi.f).toBeGreaterThan(64);
    expect(d[0].lo.f).toBeLessThan(36);
    expect(d[1].hi.f).toBeGreaterThan(d[0].hi.f);
  });
  it("leaves out a day with too few hours", () => {
    const cut = pts.slice(18);
    const d = dayExtremes(cut, "America/Chicago");
    expect(d[0].date).toBe("2026-12-15");
    expect(dayExtremes(cut, "America/Chicago", 5)[0].date).toBe("2026-12-14");
  });
});
