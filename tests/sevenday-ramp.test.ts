import { describe, expect, it } from "vitest";
import { colorAt, STOPS } from "@/features/sevenday/codes";

const ramp = (k: "rain" | "snow") =>
  STOPS[k].map((s) => ({ at: s.at, color: s.def }));

/** Bug 310 (N4): over a real basemap a trace of rain must not bury the map under a dark wash. */
describe("7-day color ramp", () => {
  it("leaves nothing below the first stop", () => {
    expect(colorAt(0.005, ramp("rain"))[3]).toBe(0);
    expect(colorAt(0.005, ramp("rain"), true)[3]).toBe(0);
  });

  it("keeps the flat map's veil as it was", () => {
    expect(colorAt(0.01, ramp("rain"))[3]).toBeGreaterThanOrEqual(107);
    expect(colorAt(1, ramp("rain"))[3]).toBe(242);
  });

  it("draws light amounts as a faint tint on a basemap", () => {
    const a = colorAt(0.01, ramp("rain"), true)[3];
    expect(a).toBeGreaterThan(0);
    expect(a).toBeLessThan(40);
    expect(colorAt(0.1, ramp("snow"), true)[3]).toBeLessThan(40);
  });

  it("still turns solid by an inch of rain or three of snow", () => {
    expect(colorAt(1, ramp("rain"), true)[3]).toBe(242);
    expect(colorAt(3, ramp("snow"), true)[3]).toBe(242);
    expect(colorAt(10, ramp("rain"), true)[3]).toBe(242);
  });

  it("rises steadily with the amount", () => {
    let last = 0;
    for (const v of [0.01, 0.1, 0.25, 0.5, 0.75, 1]) {
      const a = colorAt(v, ramp("rain"), true)[3];
      expect(a).toBeGreaterThanOrEqual(last);
      last = a;
    }
  });
});
