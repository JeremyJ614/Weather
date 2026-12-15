import { describe, expect, it } from "vitest";
import {
  above,
  compass,
  dayTrack,
  peakAltitude,
  project,
  solarMidnight,
  solstices,
} from "@/lib/sky/dome";

describe("sun dome", () => {
  it("puts north at the back, south at the front and the zenith at the top", () => {
    const n = project(0, 0, 100);
    const s = project(0, 180, 100);
    const e = project(0, 90, 100);
    expect(n.y).toBeLessThan(s.y);
    expect(e.x).toBeCloseTo(100, 5);
    expect(project(90, 0, 100).y).toBeLessThan(project(45, 0, 100).y);
    expect(project(90, 123, 100).x).toBeCloseTo(0, 5);
  });
  it("tracks a day from sunrise in the east to sunset in the west", () => {
    const t = above(dayTrack("2026-06-21", 35.47, -97.52, 100));
    expect(t.length).toBeGreaterThan(60);
    expect(t[0].az).toBeGreaterThan(40);
    expect(t[0].az).toBeLessThan(80);
    expect(t.at(-1)!.az).toBeGreaterThan(280);
    // Solar noon in Oklahoma City at the June solstice: about 78 degrees up, due south.
    expect(peakAltitude(t)).toBeGreaterThan(76);
    expect(peakAltitude(t)).toBeLessThan(80);
  });
  it("makes the winter sun low and the summer sun high, whichever hemisphere", () => {
    for (const lat of [35, -35]) {
      const { high, low } = solstices(2026, lat);
      const h = peakAltitude(dayTrack(high, lat, 10, 100));
      const l = peakAltitude(dayTrack(low, lat, 10, 100));
      expect(h).toBeGreaterThan(l + 40);
    }
  });
  it("starts the sampled day at solar midnight", () => {
    expect(solarMidnight("2026-06-21", 0)).toBe(
      Date.parse("2026-06-21T00:00:00Z"),
    );
    expect(solarMidnight("2026-06-21", 90)).toBe(
      Date.parse("2026-06-20T18:00:00Z"),
    );
  });
  it("names the compass point", () => {
    expect(compass(0)).toBe("N");
    expect(compass(185)).toBe("S");
    expect(compass(250)).toBe("WSW");
    expect(compass(359)).toBe("N");
  });
});
