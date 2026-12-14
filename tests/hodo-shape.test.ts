import { describe, expect, it } from "vitest";
import { hodoShape, type HodoPoint } from "@/lib/soundings/hodoShape";

/** Points every 500 m to 6 km from a function of height (km). */
const prof = (f: (k: number) => [number, number]): HodoPoint[] =>
  Array.from({ length: 13 }, (_, i) => {
    const [u, v] = f(i / 2);
    return { z: i * 500, u, v };
  });
const circle = (deg: number, r = 25) =>
  prof((k) => {
    const a = ((180 - (deg * k) / 6) * Math.PI) / 180;
    return [r + r * Math.cos(a), r * Math.sin(a)];
  });

describe("hodograph shape", () => {
  it("short when shear is weak", () => {
    expect(hodoShape(prof((k) => [k * 2, k]))?.kind).toBe("short");
  });
  it("straight when the wind only grows in one direction", () => {
    const s = hodoShape(
      prof((k) => [k * 8, k * 4]),
      { mean: { u: -5, v: 20 } },
    )!;
    expect(s.kind).toBe("straight");
    expect(s.shear6).toBeCloseTo(53.7, 0);
  });
  it("linear when storms move along a straight hodograph", () => {
    expect(
      hodoShape(
        prof((k) => [k * 8, k * 4]),
        { mean: { u: 24, v: 12 } },
      )?.kind,
    ).toBe("linear");
  });
  it("curved clockwise favors right movers, and tornadoes with low level spin", () => {
    expect(hodoShape(circle(150))?.kind).toBe("curved");
    expect(hodoShape(circle(150), { srh1: 250 })?.kind).toBe("tornado");
  });
  it("counterclockwise favors left movers", () => {
    expect(hodoShape(circle(-150))?.kind).toBe("left");
  });
  it("looped when the path comes back over itself", () => {
    expect(hodoShape(circle(400))?.kind).toBe("looped");
  });
});
