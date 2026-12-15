import { describe, expect, it } from "vitest";
import TABLE from "@/data/outbreak-analogs.json";
import { BINS, forecast, type Table } from "@/lib/engines/outbreak";
import { levelOf, pathMiles } from "@/lib/engines/longtrack";
import { parseShips, riLevel } from "@/lib/engines/ri";
import { impactOf, vulnerability } from "@/lib/engines/night";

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

describe("night tornado danger", () => {
  it("weighs sleep and mobile homes", () => {
    const rural = vulnerability(25, 20000, 600);
    const city = vulnerability(2, 20000, 600);
    expect(rural).toBeGreaterThan(city);
    expect(impactOf(2, 2.2, rural)).toBeGreaterThan(impactOf(2, 1, rural));
  });
});

describe("rapid intensification", () => {
  it("reads the SHIPS matrix", () => {
    const text = `                                 * ATLANTIC     2026 SHIPS INTENSITY FORECAST     *
                                 *  TESTER      AL092026  09/01/26  12 UTC        *
TIME (HR)          0     6    12    18    24
V (KT) LAND       60    70    80    90   100
SHEAR (KT)         5     6     6     7     8
  RI (kt / h)  | 20/12 | 25/24 | 30/24 | 35/24 | 40/24 | 45/36 | 55/48  |65/72
   SHIPS-RII:    30.0%   50.0%   45.0%   40.0%   30.0%   20.0%   10.0%   12.5%
    Logistic:    30.0%   50.0%   45.0%   40.0%   30.0%   20.0%   10.0%   12.5%
    Bayesian:    30.0%   50.0%   45.0%   40.0%   30.0%   20.0%   10.0%   12.5%
   Consensus:    30.0%   50.0%   45.0%   40.0%   30.0%   20.0%   10.0%   12.5%
`;
    const s = parseShips(text, "x")!;
    expect(s.id).toBe("al092026");
    expect(s.odds.find((o) => o.kt === 30)?.consensus).toBe(45);
    expect(riLevel(s).level).toBe("Explosive");
  });
});
