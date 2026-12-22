import { describe, expect, it } from "vitest";
import {
  bombMeter,
  codedPoint,
  findLows,
  parseBulletin,
  trackLows,
  type Grid,
} from "@/lib/systems/core";

describe("storm systems", () => {
  it("reads WPC coded points and the bulletin", () => {
    expect(codedPoint("40100")).toEqual([-100, 40]);
    expect(codedPoint("4799")).toEqual([-99, 47]);
    expect(codedPoint("4450955")).toEqual([-95.5, 44.5]);
    expect(codedPoint("2811400")).toEqual([-140, 28.1]);
    const b = parseBulletin(
      "VALID 121506Z\nHIGHS 1030 40100 1025 4799\nLOWS 985 6081\nCOLD 4477 4378\n4180 4081\nTROF 3778 3579",
    );
    expect(b.valid).toBe("121506Z");
    expect(b.centers).toHaveLength(3);
    expect(b.fronts[0]!.pts).toHaveLength(4);
    expect(b.fronts[1]!.kind).toBe("TROF");
  });
  it("finds, tracks and flags a deepening low", () => {
    const lats = Array.from({ length: 12 }, (_, i) => 25 + i * 3);
    const lons = Array.from({ length: 20 }, (_, j) => -120 + j * 3);
    const T = 9;
    const p = Array.from({ length: T }, (_, t) => {
      const cLat = 35 + t;
      const cLon = -100 + t * 2;
      const depth = 30 + t * 4;
      return lats.map((la) =>
        lons.map(
          (lo) =>
            1015 -
            depth *
              Math.exp(-(((la - cLat) / 6) ** 2 + ((lo - cLon) / 8) ** 2)),
        ),
      );
    });
    const g: Grid = {
      lats,
      lons,
      times: Array.from({ length: T }, (_, t) => `t${t}`),
      p,
    };
    expect(findLows(g, 0)).toHaveLength(1);
    const tr = trackLows(g, 6);
    expect(tr).toHaveLength(1);
    expect(tr[0]!.pts).toHaveLength(T);
    expect(bombMeter(tr[0]!, 6).drop).toBeGreaterThanOrEqual(15);
  });
});
