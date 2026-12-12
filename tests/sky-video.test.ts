import { describe, expect, it } from "vitest";
import { mix, rng } from "@/features/tv/scenes/video/skyart";
import {
  blendAt,
  goldenStart,
  sunsetGlow,
  tonight,
  type SkyHourly,
} from "@/features/tv/scenes/video/skydata";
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
