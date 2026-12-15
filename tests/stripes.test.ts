import { describe, expect, it } from "vitest";
import data from "@/lib/climo/stripes.json";
import {
  baseline,
  decadeMeans,
  extremes,
  findCity,
  gridCities,
  nearestCity,
  runningMean,
  spread,
  STEPS,
  stripeIndex,
  type StripeData,
} from "@/lib/climo/stripes";

const d = data as StripeData;
const okc = d.cities.find((c) => c.id === "OKC")!;

describe("warming stripes", () => {
  it("ships long records for every city", () => {
    expect(d.cities.length).toBeGreaterThanOrEqual(45);
    for (const c of d.cities) {
      expect(c.t).toHaveLength(d.last - d.first + 1);
      expect(c.t.filter((v) => v != null).length).toBeGreaterThan(115);
    }
  });
  it("colors the middle white and the ends deep", () => {
    expect(stripeIndex(0, 3)).toBe(STEPS / 2);
    expect(stripeIndex(-9, 3)).toBe(0);
    expect(stripeIndex(9, 3)).toBe(STEPS - 1);
  });
  it("measures against the city's own average", () => {
    const b = baseline(okc, d.first)!;
    expect(b).toBeGreaterThan(55);
    expect(b).toBeLessThan(64);
    expect(spread(okc, d.first)).toBeGreaterThanOrEqual(1.5);
  });
  it("finds the coolest and warmest years", () => {
    const e = extremes(okc, d.first)!;
    expect(e.warm.f).toBeGreaterThan(e.cool.f);
    expect(e.warm.year).toBeGreaterThan(1990);
  });
  it("finds the nearest city and builds the grid", () => {
    const n = nearestCity(d.cities, 35.5, -97.5);
    expect(n.city.id).toBe("OKC");
    const g = gridCities(d.cities, okc, 24);
    expect(g).toHaveLength(24);
    expect(g.some((c) => c.id === "OKC")).toBe(true);
    expect(g[0].lat).toBeGreaterThanOrEqual(g[23].lat);
  });
  it("finds a city by name, with or without its state", () => {
    expect(findCity(d.cities, "Oklahoma City")?.id).toBe("OKC");
    expect(findCity(d.cities, "oklahoma city, ok")?.id).toBe("OKC");
    expect(findCity(d.cities, "Oklahoma City, TX")).toBeNull();
    expect(findCity(d.cities, "x")).toBeNull();
  });
  it("averages each decade against the city's own baseline", () => {
    const b = baseline(okc, d.first)!;
    const dm = decadeMeans(okc, d.first, b);
    expect(dm[0].start).toBe(Math.floor(d.first / 10) * 10);
    expect(dm.every((x) => x.years >= 5 && x.years <= 10)).toBe(true);
    const seventies = dm.find((x) => x.start === 1980)!;
    expect(Math.abs(seventies.anomaly)).toBeLessThan(2);
  });
  it("runs a ten year average once five good years are in", () => {
    const r = runningMean([1, 2, null, 4, 5, 6, 7], 10);
    expect(r.slice(0, 5)).toEqual([null, null, null, null, null]);
    expect(r[5]).toBeCloseTo(18 / 5);
    expect(r[6]).toBeCloseTo(25 / 6);
  });
});
