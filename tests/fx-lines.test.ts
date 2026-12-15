import { describe, expect, it } from "vitest";
import { crossings, parseLines } from "@/features/fx/lines";
import { barbParts, windWord } from "@/lib/fx/barb";
import { tempWord, valueAt, angleOf } from "@/lib/fx/dial";
import { needleAngle, settled, spring } from "@/lib/fx/risk";
import {
  clear,
  depth,
  flakeRate,
  land,
  MAX_DRIFT,
  newDrift,
} from "@/lib/fx/snow";

describe("alert lines", () => {
  it("reads only sane stored values", () => {
    expect(parseLines(null)).toEqual({ tempF: null, windKt: null });
    expect(parseLines('{"tempF":95,"windKt":35}')).toEqual({
      tempF: 95,
      windKt: 35,
    });
    expect(parseLines('{"tempF":"hot","windKt":9999}')).toEqual({
      tempF: null,
      windKt: null,
    });
    expect(parseLines("{bad")).toEqual({ tempF: null, windKt: null });
  });
  it("finds the first hour past each line", () => {
    const hours = [
      { start: "a", temp: 80, windMph: 10 },
      { start: "b", temp: 91, windMph: 45 },
      { start: "c", temp: 95, windMph: 50 },
    ];
    const x = crossings(hours, { tempF: 90, windKt: 35 });
    expect(x.temp?.start).toBe("b");
    expect(x.wind?.start).toBe("b");
    expect(crossings(hours, { tempF: null, windKt: null })).toEqual({
      temp: null,
      wind: null,
    });
    expect(crossings(hours, { tempF: 120, windKt: null }).temp).toBeNull();
  });
});

describe("wind barb", () => {
  it("builds flags, full and half barbs", () => {
    expect(barbParts(0)).toEqual({ flags: 0, full: 0, half: 0 });
    expect(barbParts(5)).toEqual({ flags: 0, full: 0, half: 1 });
    expect(barbParts(65)).toEqual({ flags: 1, full: 1, half: 1 });
    expect(barbParts(100)).toEqual({ flags: 2, full: 0, half: 0 });
    expect(windWord(35)).toBe("Gale");
    expect(windWord(70)).toBe("Hurricane force");
  });
});

describe("dial", () => {
  it("maps pointer to value and back", () => {
    expect(valueAt(0, -50, 0, 120, 1)).toBe(60);
    expect(valueAt(0, 50, 0, 120, 1)).toBeGreaterThanOrEqual(0);
    expect(valueAt(-50, 0, 0, 120, 1)).toBeLessThan(valueAt(50, 0, 0, 120, 1));
    expect(angleOf(0, 0, 120)).toBe(-135);
    expect(angleOf(120, 0, 120)).toBe(135);
    expect(tempWord(72)).toBe("Comfortable");
    expect(tempWord(31)).toBe("Freezing");
    expect(tempWord(112)).toBe("Dangerous heat");
  });
});

describe("risk needle spring", () => {
  it("overshoots then settles", () => {
    let x = -90;
    let v = 0;
    const to = needleAngle(2);
    let over = false;
    for (let i = 0; i < 600 && !settled(x, v, to); i++) {
      [x, v] = spring(x, v, to, 1 / 60);
      if (x > to + 0.5) over = true;
    }
    expect(over).toBe(true);
    expect(settled(x, v, to)).toBe(true);
    expect(needleAngle(null)).toBe(-90);
  });
});

describe("snow drift", () => {
  it("piles up, stays bounded, relaxes sideways, and clears", () => {
    const d = newDrift(40);
    for (let i = 0; i < 400; i++) land(d, 20);
    expect(d[20]).toBeLessThanOrEqual(MAX_DRIFT);
    expect(d[18]).toBeGreaterThan(0);
    expect(Math.max(...d)).toBeLessThanOrEqual(MAX_DRIFT);
    expect(depth(d)).toBeGreaterThan(0);
    clear(d);
    expect(depth(d)).toBe(0);
    expect(flakeRate(0.1)).toBeLessThan(flakeRate(12));
  });
});
