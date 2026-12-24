import { describe, expect, it } from "vitest";
import {
  NOAA_MAPS,
  SHELVES,
  keyAt,
  loopFiles,
  noaaColors,
  noaaMap,
  noaaValue,
} from "@/lib/radar/noaa";
import { PRODUCTS } from "@/lib/radar/products";

describe("NOAA radar maps", () => {
  it("puts every map on one shelf", () => {
    const on = SHELVES.flatMap((s) => s.maps);
    const all = [...PRODUCTS, ...NOAA_MAPS].map((m) => m.id);
    expect(new Set(on).size).toBe(on.length);
    expect([...on].sort()).toEqual([...all].sort());
  });
  it.each(NOAA_MAPS.map((m) => [m.id, m] as const))(
    "%s has a color per level and words for every value",
    (_, m) => {
      expect(noaaColors(m, undefined)).toHaveLength(m.levels.length);
      expect([...m.levels].sort((a, b) => a - b)).toEqual(m.levels);
      for (const t of m.ticks) expect(m.levels).toContain(t);
      for (const l of m.levels) expect(m.says(l)).not.toBe("");
    },
  );
  it("wears the owner's colors", () => {
    const c = noaaColors(noaaMap("hail-24")!, { "noaa:hail:0": "#123456" });
    expect(c[0]).toBe("#123456");
  });
  it("places a value between evenly spaced levels", () => {
    expect(keyAt([1, 2, 4], 0)).toBe(0);
    expect(keyAt([1, 2, 4], 3)).toBe(0.75);
    expect(keyAt([1, 2, 4], 9)).toBe(1);
  });
  it("writes values the way people do", () => {
    expect(noaaValue(noaaMap("spin-low")!, 14)).toBe("0.014/s");
    expect(noaaValue(noaaMap("hail-24")!, 1.754)).toBe("1.75 in");
    expect(noaaValue(noaaMap("hail-chance")!, 45.2)).toBe("45%");
    expect(noaaValue(noaaMap("top-18")!, 52.4)).toBe("52 kft");
  });
  it("steps a loop evenly and always ends on the newest file", () => {
    const f = Array.from({ length: 31 }, (_, i) => ({
      valid: new Date(Date.UTC(2026, 11, 24, 6, i * 2)).toISOString(),
    }));
    const l = loopFiles(f, 6);
    expect(l).toHaveLength(11);
    expect(l.at(-1)).toBe(f.at(-1));
    expect(loopFiles([], 6)).toEqual([]);
  });
});
