import { describe, expect, it } from "vitest";
import {
  libration,
  moonView,
  paintMoon,
  scatter,
  slopes,
  surfaceAt,
} from "@/lib/sky/moonShade";

describe("moon shading", () => {
  it("libration stays within the known limits", () => {
    for (let i = 0; i < 60; i++) {
      const l = libration(new Date(Date.UTC(2026, 11, 1 + i)));
      expect(Math.abs(l.lon)).toBeLessThan(8.2 * (Math.PI / 180));
      expect(Math.abs(l.lat)).toBeLessThan(6.9 * (Math.PI / 180));
    }
  });
  it("maps the disc centre to the sub-Earth point", () => {
    const s = surfaceAt(0, 0, 0.1, -0.05)!;
    expect(s.lon).toBeCloseTo(0.1, 6);
    expect(s.lat).toBeCloseTo(-0.05, 6);
    expect(surfaceAt(1.1, 0, 0, 0)).toBeNull();
  });
  it("keeps a full moon flat to the edge and a new moon dark", () => {
    expect(scatter(0.95, 0.95)).toBeCloseTo(scatter(0.2, 0.2), 1);
    expect(scatter(-0.2, 0.5)).toBe(0);
  });
  it("lights the right side of a waxing moon and the left of a waning one", () => {
    const tex = { data: new Uint8Array(8 * 4).fill(200), w: 8, h: 4 };
    const side = (day: number) => {
      const size = 40;
      const out = new Uint8ClampedArray(size * size * 4);
      paintMoon(
        tex,
        size,
        moonView(new Date(Date.UTC(2026, 11, day, 12))),
        out,
      );
      let l = 0;
      let r = 0;
      for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) {
          const v = out[(y * size + x) * 4];
          if (x < size / 2) l += v;
          else r += v;
        }
      return { l, r };
    };
    const a = side(12); // waxing crescent after the new moon on the 9th
    const b = side(5); // waning crescent before it
    expect(a.r).toBeGreaterThan(a.l);
    expect(b.l).toBeGreaterThan(b.r);
  });
  it("tips ground that rises to the east away from a sun in the east", () => {
    // A ramp climbing eastward, 40 levels a texel, seen at the middle of the disc.
    const [w, h] = [36, 18];
    const ramp = Uint8Array.from({ length: w * h }, (_, i) =>
      Math.min(255, (i % w) * 7),
    );
    const rise = slopes(ramp, w, h, 180, 60);
    expect(rise.east[9 * w + 18]).toBeGreaterThan(0);
    expect(rise.north[9 * w + 18]).toBeCloseTo(0, 6);
    const flat = { data: new Uint8Array(w * h).fill(128), w, h };
    const at = (rough: boolean, sun: [number, number, number]) => {
      const out = new Uint8ClampedArray(41 * 41 * 4);
      paintMoon(
        rough ? { ...flat, rise } : flat,
        41,
        { sun, lon: 0, lat: 0, fraction: 0.5 },
        out,
      );
      return out[(20 * 41 + 20) * 4];
    };
    const east: [number, number, number] = [0.94, 0, 0.34];
    const west: [number, number, number] = [-0.94, 0, 0.34];
    expect(at(false, east)).toBe(at(false, west));
    expect(at(true, east)).toBeLessThan(at(false, east));
    expect(at(true, west)).toBeGreaterThanOrEqual(at(false, west));
  });
});
