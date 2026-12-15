import { describe, expect, it } from "vitest";
import data from "@/lib/climo/stripes.json";
import {
  baseline,
  extremes,
  gridCities,
  nearestCity,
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
});
