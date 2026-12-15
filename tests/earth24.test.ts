import { describe, expect, it } from "vitest";
import { subsolar, sunHeight, terminator } from "@/lib/earth24/sun";

describe("earth in 24 hours sun", () => {
  it("puts the sun over the Tropic of Cancer at the June solstice noon in Greenwich", () => {
    const [lat, lon] = subsolar(Date.parse("2026-06-21T12:00:00Z"));
    expect(lat).toBeCloseTo(23.4, 0);
    expect(Math.abs(lon)).toBeLessThan(2.5);
  });
  it("has the sun overhead at the subsolar point and down on the far side", () => {
    const s = subsolar(Date.parse("2026-12-15T18:00:00Z"));
    expect(sunHeight(s[0], s[1], s)).toBeCloseTo(90, 0);
    expect(sunHeight(-s[0], s[1] + 180, s)).toBeLessThan(-80);
  });
  it("draws the day and night line where the sun sits on the horizon", () => {
    const s = subsolar(Date.parse("2026-12-15T18:00:00Z"));
    for (const [lon, lat] of terminator(s, 30))
      expect(Math.abs(sunHeight(lat, lon, s))).toBeLessThan(0.5);
  });
});
