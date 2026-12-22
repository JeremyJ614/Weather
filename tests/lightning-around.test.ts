import { describe, expect, it } from "vitest";
import {
  allClearAt,
  awayFrom,
  flashMiles,
  heatAround,
  motion,
  type NearFrame,
} from "@/lib/lightning/around";
import { checks, GUIDE, onMeter, verdict } from "@/lib/ingredients/story";

const f = (min: number, miles: number | null, in10 = 0): NearFrame => ({
  t: new Date(Date.UTC(2026, 4, 1, 20, min)).toISOString(),
  in10,
  in30: 0,
  in60: 0,
  nearest: miles == null ? null : { miles, bearing: 225 },
  peak: 3,
});

describe("lightning around you", () => {
  it("reads closing, leaving and holding storms", () => {
    expect(motion([f(0, 60), f(30, 45)])).toEqual({
      way: "closing",
      mph: 30,
      minutes: 90,
    });
    expect(motion([f(0, 20), f(30, 40)])?.way).toBe("leaving");
    expect(motion([f(0, 40), f(30, 39)])?.way).toBe("holding");
    expect(motion([f(0, null), f(30, 40)])).toBeNull();
  });
  it("gives no arrival time when a new storm pops up closer", () => {
    expect(motion([f(0, 110), f(30, 20)])).toMatchObject({ minutes: null });
  });
  it("waits 30 minutes after the last lightning within 10 miles", () => {
    expect(allClearAt([f(0, 4, 3), f(15, 20)])).toBe(
      Date.UTC(2026, 4, 1, 20, 30),
    );
    expect(allClearAt([f(0, 40)])).toBeNull();
  });
  it("measures distances and places heat cells", () => {
    const d = awayFrom([35, -97], 36, -97);
    expect(d.miles).toBe(69);
    expect(Math.round(d.bearing)).toBe(0);
    // One cell in the middle of a 2° box around the place.
    const h = heatAround(
      { w: 1, h: 1, c: [0, 5] },
      [-98, 34, -96, 36],
      [35, -97],
      50,
    );
    expect(h).toHaveLength(1);
    expect(Math.abs(h[0][0]) + Math.abs(h[0][1])).toBeLessThan(0.01);
    expect(flashMiles(47)).toBe(10);
  });
});

describe("storm ingredient words", () => {
  const big = {
    cape: 3000,
    srh: 300,
    shear: 50,
    li: -7,
    dew: 20,
    cin: 20,
    pop: 60,
  };
  it("calls a loaded hour loaded and a quiet one quiet", () => {
    expect(checks(big).every((x) => x.state === "ready")).toBe(true);
    expect(verdict(big, 80)).toMatch(/Everything severe storms need/);
    expect(verdict({ ...big, pop: 5 }, 80)).toMatch(/little is expected/);
    expect(
      verdict({ cape: 0, srh: 10, shear: 5, li: 8, dew: 0, cin: 0, pop: 0 }, 2),
    ).toMatch(/quiet hour/);
    expect(verdict({ ...big, cin: 300 }, 60)).toMatch(/Missing: an open lid/);
  });
  it("has one more name than cuts on every meter, in order", () => {
    for (const [k, g] of Object.entries(GUIDE)) {
      expect(g.names.length, k).toBe(g.cuts.length + 1);
      expect([...g.cuts].sort((a, b) => a - b)).toEqual(g.cuts);
      expect(onMeter(k, g.max * 2).at).toBe(1);
    }
  });
});
