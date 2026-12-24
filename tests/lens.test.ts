import { describe, expect, it } from "vitest";
import { deflateSync } from "node:zlib";
import { BINS, drawn, shares, valueAt } from "@/features/lens/probe";
import {
  modelLook,
  unpaint,
  valueOn,
  type Mapped,
} from "@/features/models/reader";
import * as params from "@/lib/models/params";
import * as euro from "@/lib/models/ecmwf";
import * as rrfs from "@/lib/models/rrfs";
import { pngFile, pngRows } from "@/lib/models/core";
import { inView, tally } from "@/lib/radar/glide";
import { NOAA_MAPS } from "@/lib/radar/noaa";
import { SITE_MAPS } from "@/lib/radar/site";
import { mosaicLook, noaaLook, siteLook } from "@/features/radar/probes";

const all = [params, euro, rrfs]
  .flatMap((m) => Object.values(m as object).flat() as Mapped[])
  .filter((p) => p?.label && p.levels && p.key);

describe("the lens and the live key", () => {
  it("share counts out evenly and keep the fullest at 1", () => {
    const s = shares([
      [0, 0.5, 100],
      [0.75, 0.75, 9],
    ])!;
    expect(s).toHaveLength(BINS);
    expect(s[0]).toBeCloseTo(100 / 32 / 9);
    expect(s[48]).toBe(1);
    expect(shares([])).toBeNull();
  });
  it("read between scans, and never blend rain into snow", () => {
    const past = [
      { t: 0, v: 10 },
      { t: 10, v: 20 },
      { t: 20, v: null },
    ];
    expect(valueAt(past, 5)).toBe(15);
    expect(valueAt(past, 4, true)).toBe(10);
    expect(valueAt(past, 12)).toBe(20);
    expect(valueAt(past, 18)).toBeNull();
    expect(valueAt(past, -5)).toBe(10);
  });
  it("count only the part of a picture in view", () => {
    // Left half 40, right half 80.
    const v = new Uint8Array(64 * 64).map((_, i) => (i % 64 < 32 ? 40 : 80));
    const t = tally(v, 64, 64);
    const whole = inView(t, [0, 0, 1, 1], [0, 0, 1, 1]);
    expect([whole[20], whole[40]]).toEqual([2048, 2048]);
    const left = inView(t, [0, 0, 1, 1], [0, 0, 0.5, 1]);
    expect([left[20], left[40]]).toEqual([2048, 0]);
  });
  it("every radar map has a key that runs from one end to the other", () => {
    const looks = [
      mosaicLook(),
      ...NOAA_MAPS.map((m) =>
        noaaLook(
          m,
          m.levels.map(() => "#123456"),
        ),
      ),
      ...SITE_MAPS.map((m) => siteLook(m)),
    ];
    for (const l of looks) {
      for (const t of l.ticks) expect(t.at, l.label).toBeGreaterThanOrEqual(0);
      for (const t of l.ticks) expect(t.at, l.label).toBeLessThanOrEqual(1);
      expect(l.colors.length, l.label).toBeGreaterThan(1);
    }
    expect(mosaicLook().text(45)).toBe("45 dBZ");
    expect(drawn(mosaicLook(), -5)).toBe(false);
  });
  it("every model map reads with a number and a meaning", () => {
    expect(all.length).toBeGreaterThan(150);
    for (const p of all) {
      const l = modelLook({ ...p, colors: ["#000000", "#ffffff"] });
      const [lo, hi] = [p.levels[0], p.levels[p.levels.length - 1]];
      expect(l.at(lo), p.label).toBeCloseTo(0);
      expect(l.at(hi + (p.kinds ? 3000 : 0)), p.label).toBeCloseTo(1);
      expect(l.text(lo), p.label).toMatch(/\d/);
      expect(l.ticks.length, p.label).toBeLessThanOrEqual(10);
      for (const v of [lo, (lo + hi) / 2, hi])
        if (l.says) expect(l.says(v), p.label).toMatch(/\w/);
    }
    const temp = modelLook(all.find((p) => p.label === "2 m Temperature")!);
    expect([temp.text(71.6), temp.says!(71.6)]).toEqual(["72°F", "Mild"]);
    const kind = modelLook(all.find((p) => p.kinds)!);
    expect(kind.says!(1040)).toBe("Snow: moderate");
  });
  it("a value and its place on the key are one another's mirror", () => {
    const lv = [0.1, 0.5, 2, 8];
    expect(valueOn(lv, 0)).toBe(0.1);
    expect(valueOn(lv, 1 / 3)).toBeCloseTo(0.5);
    expect(valueOn(lv, 1)).toBe(8);
  });
  it("reads a painted frame back dot for dot", async () => {
    const [w, h] = [37, 23];
    const idx = Uint8Array.from({ length: w * h }, (_, i) =>
      i % 7 ? (i * 13 + Math.floor(i / w)) % 224 : 0,
    );
    const pal = Array.from({ length: 256 }, () => [1, 2, 3, 255]);
    const png = pngFile(w, h, pal, deflateSync(pngRows(w, h, idx)));
    const back = await unpaint(png);
    expect([back?.w, back?.h]).toEqual([w, h]);
    expect([...back!.idx]).toEqual([...idx]);
  });
});
