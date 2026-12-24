import { describe, expect, it } from "vitest";
import {
  coverFor,
  covers,
  degrees,
  every,
  five,
  inkOf,
  latOf,
  mosaicUrl,
  nearest,
  slotOf,
  tilesOf,
  xOf,
  yOf,
  type View,
} from "@/lib/radar/glide";
import { cells, flowOf } from "@/lib/targetfilm/flow";

/** A phone's map (412 by 550) centered on a place. */
const phone = (lat: number, lon: number, zoom: number): View => {
  const px = 512 * 2 ** zoom;
  const [x, y] = [xOf(lon), yOf(lat)];
  const [w, h] = [206 / px, 275 / px];
  return { box: [x - w, y - h, x + w, y + h], zoom, w: 412, h: 550 };
};

describe("the smooth loop", () => {
  it("covers a phone's view with few tiles, sharp enough", () => {
    for (const z of [3.4, 4.2, 5, 5.9, 6.4, 7.3, 9]) {
      const v = phone(38.7, -88, z);
      const c = coverFor(v);
      expect(c.nx * c.ny).toBeLessThanOrEqual(20);
      expect(covers(c, v)).toBe(true);
      // About a dot for every CSS pixel, until the radar's own detail runs out.
      const dots = (c.nx * 256 * (v.box[2] - v.box[0])) / (c.box[2] - c.box[0]);
      expect(dots).toBeGreaterThan(c.z === 8 ? 100 : 330);
    }
    const c = coverFor(phone(38.7, -88, 6));
    expect(covers(c, phone(38.9, -88.2, 6))).toBe(true);
    expect(covers(c, phone(41.5, -84, 6))).toBe(false);
    expect(covers(c, phone(38.7, -88, 7.8))).toBe(false);
  });
  it("names tiles left to right, top to bottom", () => {
    const c = {
      z: 5,
      x: 8,
      y: 11,
      nx: 2,
      ny: 2,
      box: [0.25, 0.34375, 0.3125, 0.40625],
    };
    expect(tilesOf(c, (z, x, y) => `${z}/${x}/${y}`)).toEqual([
      "5/8/11",
      "5/9/11",
      "5/8/12",
      "5/9/12",
    ]);
    const [w, s, e, n] = degrees(c);
    expect(w).toBe(-90);
    expect(e).toBe(-67.5);
    expect(n).toBeGreaterThan(s);
    expect(latOf(yOf(38.7))).toBeCloseTo(38.7, 6);
  });
  it("finds the scans around a moment", () => {
    const t = [10, 20, 30];
    expect([5, 10, 19, 20, 99].map((x) => slotOf(t, x))).toEqual([
      0, 0, 0, 1, 2,
    ]);
    expect([5, 14, 16, 26, 99].map((x) => nearest(t, x))).toEqual([
      0, 0, 1, 2, 2,
    ]);
  });
  it("asks the archive for the five minutes a moment is in", () => {
    const t = Date.UTC(2011, 3, 27, 22, 3);
    expect(mosaicUrl(t, 5, 8, 12)).toBe(
      "https://mesonet.agron.iastate.edu/c/tile.py/1.0.0/ridge::USCOMP-N0Q-201104272200/5/8/12.png",
    );
    const hour = every(five(t), 60, 5);
    expect(hour).toHaveLength(13);
    expect(hour[12] - hour[0]).toBe(3_600_000);
    expect(hour[12]).toBe(Date.UTC(2011, 3, 27, 22, 0));
  });
  it("spreads a map's colors over every step", () => {
    const ink = inkOf(["#000000", "#ff0000", "#ffffff"]);
    expect([...ink.slice(0, 4)]).toEqual([0, 0, 0, 255]);
    expect([...ink.slice(1020)]).toEqual([255, 255, 255, 255]);
    expect(ink[127 * 4]).toBeGreaterThan(250);
  });
  it("follows a storm from one scan to the next", () => {
    const [W, H] = [512, 256];
    const at = (cx: number, cy: number) => {
      const a = new Uint8Array(W * H);
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const d = Math.hypot((x - cx) / 1.6, y - cy);
          if (d < 34) a[y * W + x] = 200 - d * 2;
        }
      return a;
    };
    const f = flowOf(cells(at(200, 130), W, H), cells(at(224, 118), W, H), 40);
    const k =
      (Math.floor((130 / H) * f.h) * f.w + Math.floor((200 / W) * f.w)) * 2;
    expect(f.d[k] * W).toBeGreaterThan(18);
    expect(f.d[k] * W).toBeLessThan(30);
    expect(f.d[k + 1] * H).toBeLessThan(-6);
  });
});
