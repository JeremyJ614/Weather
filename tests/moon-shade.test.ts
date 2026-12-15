import { describe, expect, it } from "vitest";
import {
  libration,
  moonView,
  paintMoon,
  scatter,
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
});
