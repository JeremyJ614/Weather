import { describe, expect, it } from "vitest";
import { mix, rng } from "@/features/tv/scenes/video/skyart";
import {
  blendAt,
  goldenStart,
  sunsetGlow,
  tonight,
  type SkyHourly,
} from "@/features/tv/scenes/video/skydata";
import {
  bestMoment,
  lastSunset,
  limitMag,
  skyXY,
  starField,
} from "@/features/tv/scenes/video/night";
import { sunPosition } from "@/lib/sky/astro";

/** Three days of hours in UTC, every layer set to the same numbers. */
function feed(
  start: string,
  v: {
    high?: number;
    mid?: number;
    low?: number;
    rh?: number;
    precip?: number;
  } = {},
): SkyHourly {
  const t0 = Date.parse(start);
  const n = 72;
  const fill = (x: number) => Array(n).fill(x) as number[];
  return {
    time: Array.from({ length: n }, (_, i) =>
      new Date(t0 + i * 3_600_000).toISOString().slice(0, 16),
    ),
    cloud_cover: fill(((v.high ?? 0) + (v.mid ?? 0) + (v.low ?? 0)) / 3),
    cloud_cover_low: fill(v.low ?? 0),
    cloud_cover_mid: fill(v.mid ?? 0),
    cloud_cover_high: fill(v.high ?? 0),
    relative_humidity_2m: fill(v.rh ?? 40),
    precipitation: fill(v.precip ?? 0),
    visibility: fill(30000),
  };
}

const KC = { lat: 39.1, lon: -94.6 };
const NOW = new Date("2026-12-12T20:00:00Z");

describe("sky video art helpers", () => {
  it("blends hex colors at the ends and the middle", () => {
    expect(mix("#000000", "#ffffff", 0)).toBe("#000000");
    expect(mix("#000000", "#ffffff", 1)).toBe("#ffffff");
    expect(mix("#000000", "#ffffff", 0.5)).toBe("#808080");
    expect(mix("#102030", "#ffffff", -3)).toBe("#102030");
  });
  it("gives the same numbers for a seed", () => {
    const a = rng(5);
    const b = rng(5);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    expect(rng(5)()).not.toBe(rng(6)());
  });
});

describe("sky video data", () => {
  const start = "2026-12-12T00:00:00Z";
  it("scores a canvas of high cloud above a rainless sky higher than a grey overcast", () => {
    const fine = sunsetGlow(
      feed(start, { high: 55, mid: 25 }),
      KC.lat,
      KC.lon,
      NOW,
    );
    const dull = sunsetGlow(
      feed(start, { low: 95, rh: 90 }),
      KC.lat,
      KC.lon,
      NOW,
    );
    expect(fine && dull).toBeTruthy();
    expect(fine!.score).toBeGreaterThan(dull!.score);
    expect(fine!.when.getTime()).toBeGreaterThan(NOW.getTime());
  });
  it("blends between hours and notes rain around them", () => {
    const h = feed(start, { high: 0 });
    h.cloud_cover_high[10] = 100;
    h.precipitation[11] = 2;
    const at = new Date("2026-12-12T10:30:00Z");
    const x = blendAt(h, at, KC.lat, KC.lon);
    expect(x.high).toBeGreaterThan(0);
    expect(x.high).toBeLessThan(100);
    expect(x.rained).toBe(true);
  });
  it("starts golden hour with the sun six degrees up", () => {
    const sunset = sunsetGlow(feed(start), KC.lat, KC.lon, NOW)!.when;
    const gold = goldenStart(sunset, KC.lat, KC.lon)!;
    expect(gold.getTime()).toBeLessThan(sunset.getTime());
    expect(sunPosition(gold, KC.lat, KC.lon).altitude).toBeGreaterThanOrEqual(
      6,
    );
    expect(sunset.getTime() - gold.getTime()).toBeLessThan(4 * 3_600_000);
  });
  it("keeps tonight's hours inside the night", () => {
    const n = tonight(feed(start, { high: 5 }), KC.lat, KC.lon, NOW);
    expect(n.hours.length).toBeGreaterThan(5);
    for (const x of n.hours) {
      expect(x.at.getTime() + 3_600_000).toBeGreaterThan(n.win.start.getTime());
      expect(x.at.getTime()).toBeLessThan(n.win.end.getTime());
    }
  });
});

describe("night sky helpers", () => {
  it("makes the same field every time, with a Milky Way band of faint stars", () => {
    const a = starField(3, 400, 200);
    const b = starField(3, 400, 200);
    expect(a).toEqual(b);
    expect(a.some((x) => x.mw)).toBe(true);
    expect(a.every((x) => x.x * x.x + x.y * x.y <= 1.0001)).toBe(true);
    const bright = a.filter((x) => !x.mw && x.mag < 2).length;
    const faint = a.filter((x) => !x.mw && x.mag > 5).length;
    expect(faint).toBeGreaterThan(bright * 3);
  });
  it("shows fewer stars for cloud, moon and haze, and never leaves its range", () => {
    const clear = limitMag(1, 1, 1, 0);
    expect(clear).toBeCloseTo(6.6, 5);
    expect(limitMag(1, 1, 1, 1)).toBeLessThan(clear);
    expect(limitMag(1, 1, 0.4, 0)).toBeLessThan(clear);
    expect(limitMag(1, 0.3, 1, 0)).toBeLessThan(clear);
    expect(limitMag(0, 1, 1, 0)).toBeLessThan(2);
    expect(limitMag(9, 9, 9, -3)).toBeCloseTo(6.6, 5);
  });
  it("places east on the left, west on the right and height up the window", () => {
    const w = { x: 100, y: 50, w: 560, h: 400 };
    const e = skyXY(90, 10, w, 400);
    const s = skyXY(180, 10, w, 400);
    const ww = skyXY(270, 10, w, 400);
    expect(e.x).toBeLessThan(s.x);
    expect(s.x).toBeLessThan(ww.x);
    expect(skyXY(180, 60, w, 400).y).toBeLessThan(s.y);
    expect(skyXY(10, 30, w, 400).inView).toBe(false);
    expect(skyXY(180, -5, w, 400).inView).toBe(false);
  });
  it("picks the best two dark hours in a row, or the best hour when none are", () => {
    const base = Date.parse("2026-12-12T00:00:00Z");
    const hours = Array.from({ length: 14 }, (_, i) => ({
      at: new Date(base + (3 + i) * 3_600_000),
      score: i === 6 || i === 7 ? 90 : 20,
    }));
    const m = bestMoment(hours, KC.lat, KC.lon)!;
    expect(m.end.getTime() - m.start.getTime()).toBe(7_200_000);
    expect(m.mid.getTime() - m.start.getTime()).toBe(3_600_000);
    const day = hours.map((h, i) => ({
      at: new Date(Date.parse("2026-12-12T17:00:00Z") + i * 3_600_000),
      score: i === 3 ? 70 : 10,
    }));
    const noon = bestMoment(day.slice(0, 4), KC.lat, KC.lon)!;
    expect(noon.score).toBe(70);
    expect(bestMoment([], KC.lat, KC.lon)).toBeNull();
  });
  it("finds the sunset before a moment in the night", () => {
    const at = new Date("2026-12-13T05:30:00Z");
    const t = lastSunset(at, KC.lat, KC.lon);
    expect(t).toBeLessThan(at.getTime());
    expect(at.getTime() - t).toBeLessThan(10 * 3_600_000);
    expect(
      Math.abs(sunPosition(new Date(t), KC.lat, KC.lon).altitude),
    ).toBeLessThan(1);
  });
});
