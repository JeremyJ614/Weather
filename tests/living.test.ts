import { describe, expect, it } from "vitest";
import { smoothPressure, trace } from "@/features/living/isobars/field";
import { momentsOf } from "@/features/living/moments";
import { lineOf, weekOf } from "@/features/living/ridge/range";
import { daysOf } from "@/features/living/ridge/RidgeWeek";
import { fallOf, pointOf, windOf } from "@/features/living/scales";
import {
  airAt,
  exposure,
  flowOver,
  toward,
} from "@/features/living/table/flow";
import type { Hour } from "@/lib/weather/types";

const T0 = Date.parse("2026-12-25T06:00:00-05:00");
const hour = (i: number, more: Partial<Hour> = {}): Hour => {
  const h = (6 + i) % 24;
  return {
    start: new Date(T0 + i * 3600_000).toISOString(),
    isDay: h >= 7 && h < 18,
    temp: Math.round(
      36 - 10 * Math.cos(((h - 15) / 24) * 2 * Math.PI + Math.PI),
    ),
    pop: 0,
    wind: "NW 5 to 10 mph",
    short: "Sunny",
    dewF: 24,
    rh: 60,
    ...more,
  };
};
const hours = (n: number, f?: (i: number) => Partial<Hour>) =>
  Array.from({ length: n }, (_, i) => hour(i, f?.(i)));

describe("reading the forecast's words", () => {
  it("knows where the wind comes from and how hard it blows", () => {
    expect(windOf("NW 5 to 10 mph")).toEqual({ from: 315, mph: 10 });
    expect(windOf("Calm")).toEqual({ from: null, mph: 0 });
    expect(pointOf(315, true)).toBe("northwest");
    expect(pointOf(-1)).toBe("N");
  });
  it("tells rain, snow, ice and storms apart", () => {
    expect(
      ["rain", "heavy-snow", "sleet", "severe", "hail"].map((k) =>
        fallOf(k as never),
      ),
    ).toEqual(["rain", "snow", "ice", "storm", "storm"]);
  });
  it("finds the hours that matter", () => {
    const got = momentsOf(
      hours(40, (i) =>
        i >= 9 && i < 14 ? { pop: 80, short: "Rain Likely" } : {},
      ),
      [],
      T0,
    );
    const rain = got.find((m) => /rain/i.test(m.label));
    expect(rain && Math.abs(rain.at - (T0 + 9 * 3600_000))).toBeLessThan(
      3600_001,
    );
    expect(got.some((m) => /warmest/i.test(m.label))).toBe(true);
  });
});

describe("the Wind Table's flow", () => {
  const n = 96;
  const land = (f: (x: number, y: number) => number) => {
    const m = new Float32Array(n * n).map((_, i) =>
      f(((i % n) / (n - 1)) * 2 - 1, 1 - (Math.floor(i / n) / (n - 1)) * 2),
    );
    return { n, m, lo: Math.min(...m), hi: Math.max(...m) };
  };
  it("is even over flat ground, from any side", () => {
    const f = flowOver(land(() => 200));
    for (const deg of [0, 90, 200, 315]) {
      const [e, k] = toward(deg);
      const [x, y] = airAt(f, 0.3, -0.4, e, k);
      expect(x).toBeCloseTo(e, 3);
      expect(y).toBeCloseTo(k, 3);
    }
  });
  it("squeezes faster over a ridge and leaves a valley quieter", () => {
    const over = (up: number) => {
      const f = flowOver(land((x) => 700 + up * Math.exp(-((x / 0.2) ** 2))));
      const [e, k] = toward(270);
      return (
        Math.hypot(...airAt(f, 0, 0, e, k)) /
        Math.hypot(...airAt(f, 0.7, 0, e, k))
      );
    };
    expect(over(600)).toBeGreaterThan(1.2);
    expect(over(-600)).toBeLessThan(0.85);
  });
  it("says which side shelters a valley", () => {
    // A valley running north to south: open to the north, sheltered from the west.
    const r = exposure(
      flowOver(land((x) => 700 - 600 * Math.exp(-((x / 0.22) ** 2)))),
    );
    expect([0, 180]).toContain(r.most);
    expect([90, 270]).toContain(r.least);
  });
});

describe("Ridge Week's skyline", () => {
  it("passes through every hour and never past the week's extremes", () => {
    const h = hours(150);
    const t = lineOf(h.map((x) => x.temp));
    h.forEach((x, i) => expect(t(i)).toBeCloseTo(x.temp, 6));
    const all = h.map((x) => x.temp);
    for (let x = 0; x < 149; x += 0.13) {
      expect(t(x)).toBeLessThanOrEqual(Math.max(...all) + 1e-6);
      expect(t(x)).toBeGreaterThanOrEqual(Math.min(...all) - 1e-6);
    }
    const w = weekOf(h);
    expect(w.y(Math.max(...all))).toBeLessThan(w.y(Math.min(...all)));
  });
  it("puts each high in its day and each low in the night after it", () => {
    const days = daysOf(hours(150), "America/New_York");
    expect(days[0].name).toBe("Fri");
    // The warmest hour is mid-afternoon in New York.
    const high = new Date(hours(150)[days[1].hi].start).getUTCHours();
    expect([19, 20, 21]).toContain(high);
    expect(days[1].lo).toBeGreaterThan(days[1].hi);
    expect(days[1].lo).toBeLessThan(days[2].hi);
  });
});

describe("the Isobar Field", () => {
  const p = {
    at: "",
    s: 20,
    w: -130,
    d: 2,
    nx: 30,
    ny: 20,
    mb: Array.from(
      { length: 600 },
      (_, i) => 1000 + (i % 30) + Math.floor(i / 30) * 0.5,
    ),
  };
  it("keeps the grid's own numbers and runs straight between them", () => {
    const at = smoothPressure(p);
    expect(at(24, -120)).toBeCloseTo(1006, 6);
    expect(at(25, -119)).toBeCloseTo(1006.75, 6);
  });
  it("draws a closed ring around a low", () => {
    const n = 41;
    const f = new Float32Array(n * n).map((_, i) =>
      Math.hypot((i % n) - 20, Math.floor(i / n) - 20),
    );
    let long = 0;
    trace(f, n, n, 12, (x1, y1, x2, y2) => {
      long += Math.hypot(x2 - x1, y2 - y1);
      expect(Math.hypot(x1 - 20, y1 - 20)).toBeCloseTo(12, 0);
    });
    expect(long).toBeGreaterThan(2 * Math.PI * 12 * 0.98);
    expect(long).toBeLessThan(2 * Math.PI * 12 * 1.02);
  });
});
