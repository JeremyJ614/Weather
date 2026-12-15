import { describe, expect, it } from "vitest";
import TABLE from "@/data/outbreak-analogs.json";
import { BINS, forecast, type Table } from "@/lib/engines/outbreak";
import { levelOf, pathMiles } from "@/lib/engines/longtrack";

const t = (TABLE as unknown as { d1: Table }).d1;

describe("outbreak size forecast", () => {
  it("spreads chance over 13 outcomes that add to one", () => {
    const o = forecast(t, {
      a: [1085, 625, 342, 142, 53, 0, 0],
      sig: 256,
      month: 5,
    })!;
    expect(o.bins).toHaveLength(BINS.length);
    expect(o.bins.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 5);
    expect(o.likely[1]).toBeGreaterThanOrEqual(10);
    expect(o.analogs).toHaveLength(3);
  });
  it("keeps a small marginal day small", () => {
    const o = forecast(t, { a: [60, 0, 0, 0, 0, 0, 0], sig: 0, month: 8 })!;
    expect(o.median).toBeLessThan(5);
    expect(o.chance["50"]).toBeLessThan(0.02);
  });
  it("needs a tornado area", () => {
    expect(
      forecast(t, { a: [0, 0, 0, 0, 0, 0, 0], sig: 0, month: 4 }),
    ).toBeNull();
  });
});

describe("long track potential", () => {
  it("rates a classic long track setup above a weak one", () => {
    const big = pathMiles({
      shear: 60,
      speed: 50,
      lcl: 700,
      srh1: 350,
      along: 0.8,
    });
    const small = pathMiles({
      shear: 35,
      speed: 25,
      lcl: 1500,
      srh1: 100,
      along: 0,
    });
    expect(levelOf(big)).toMatch(/Long Track|Extreme Track/);
    expect(small).toBeLessThan(10);
  });
});
