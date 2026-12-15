import { describe, expect, it } from "vitest";
import { dropDelay, markerRadius, reportKey } from "@/lib/warnings/reportDrop";

const r = (
  kind: "hail" | "wind" | "tornado",
  mag: number | null,
  unit = "",
) => ({
  kind,
  mag,
  unit,
});

describe("report markers", () => {
  it("sizes by magnitude", () => {
    expect(markerRadius(r("hail", 0.75))).toBeLessThan(
      markerRadius(r("hail", 2.75)),
    );
    expect(markerRadius(r("wind", 60, "MPH"))).toBeLessThan(
      markerRadius(r("wind", 95, "MPH")),
    );
    expect(markerRadius(r("tornado", null))).toBeGreaterThan(
      markerRadius(r("hail", 1)),
    );
    expect(markerRadius(r("hail", 99))).toBeLessThanOrEqual(8);
    expect(markerRadius(r("wind", null))).toBeCloseTo(3.6);
  });
  it("tells reports apart and caps the drop stagger", () => {
    const a = {
      kind: "hail" as const,
      lat: 35.1234,
      lon: -97.5,
      valid: "2026-12-15T10:00:00Z",
    };
    expect(reportKey(a)).toBe(reportKey({ ...a }));
    expect(reportKey(a)).not.toBe(
      reportKey({ ...a, valid: "2026-12-15T10:05:00Z" }),
    );
    expect(dropDelay(399, 400)).toBeLessThan(1000);
    expect(dropDelay(0, 400)).toBe(0);
  });
});
