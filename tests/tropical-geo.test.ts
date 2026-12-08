import { describe, expect, it } from "vitest";
import {
  alignTracks,
  dropJumps,
  nmBetween,
  unwrap,
  validFix,
  wrapLon,
} from "@/lib/tropical/geo";
import { parseA, parseB, latestTracks } from "@/lib/tropical/atcf";

describe("validFix", () => {
  it("rejects the 0N 0W placeholder, NaN and off-globe values", () => {
    expect(validFix(0, 0)).toBe(false);
    expect(validFix(Number.NaN, 10)).toBe(false);
    expect(validFix(95, 10)).toBe(false);
    expect(validFix(12.1, -96)).toBe(true);
    expect(validFix(0, -96)).toBe(true); // on the equator, but a real place
  });
});

describe("longitudes", () => {
  it("wraps into -180..180", () => {
    expect(wrapLon(190)).toBe(-170);
    expect(wrapLon(-190)).toBe(170);
    expect(wrapLon(45)).toBe(45);
  });
  it("makes a date-line crossing continuous", () => {
    expect(unwrap([175, 179, -178, -174])).toEqual([175, 179, 182, 186]);
    expect(unwrap([-175, -179, 178])).toEqual([-175, -179, -182]);
  });
  it("starts on the side of the globe named by `near`", () => {
    expect(unwrap([-179, -177], 179)).toEqual([181, 183]);
  });
});

describe("dropJumps", () => {
  const p = (tau: number, lat: number, lon: number) => ({ tau, lat, lon });
  it("keeps a real track, even across the date line", () => {
    const t = [p(0, 20, 179), p(12, 21, -179), p(24, 22, -177)];
    expect(dropJumps(t)).toHaveLength(3);
  });
  it("drops a fix no storm could reach", () => {
    const t = [p(0, 20, -60), p(12, 21, -61), p(24, 5, 100), p(36, 23, -63)];
    expect(dropJumps(t).map((x) => x.tau)).toEqual([0, 12, 36]);
  });
  it("measures across the date line in degrees of arc, not longitude difference", () => {
    expect(nmBetween({ lat: 0, lon: 179 }, { lat: 0, lon: -179 })).toBeLessThan(
      130,
    );
  });
});

describe("alignTracks", () => {
  it("puts every track on the storm's side of the date line", () => {
    const tracks = [
      {
        points: [
          { lat: 20, lon: 179 },
          { lat: 21, lon: -178 },
        ],
      },
      {
        points: [
          { lat: 20, lon: -179 },
          { lat: 21, lon: -176 },
        ],
      },
    ];
    const best = [{ lat: 19, lon: 178 }];
    const out = alignTracks(tracks, best);
    expect(out.tracks[0].points.map((p) => p.lon)).toEqual([179, 182]);
    expect(out.tracks[1].points.map((p) => p.lon)).toEqual([181, 184]);
    expect(out.best[0].lon).toBe(178);
  });
});

describe("a-deck parsing", () => {
  const row = (tech: string, tau: number, lat: string, lon: string) =>
    `EP, 09, 2026090100, 03, ${tech}, ${tau}, ${lat}, ${lon}, 40, 1000, XX, 34, NEQ, 0, 0, 0, 0,\n`;
  it("never yields a model fix at 0N 0W", () => {
    const text =
      row("OFCL", 0, "150N", "1500W") +
      row("OFCL", 12, "0N", "0W") +
      row("OFCL", 24, "160N", "1520W");
    const rows = parseA(text);
    expect(rows.map((r) => r.tau)).toEqual([0, 24]);
  });
  it("draws a Central Pacific run across the date line as one continuous track", () => {
    const text =
      row("OFCL", 0, "170N", "1790W") +
      row("OFCL", 12, "175N", "1790E") +
      row("OFCL", 24, "180N", "1770E");
    const track = latestTracks(parseA(text))[0];
    expect(track.points).toHaveLength(3);
    const { tracks } = alignTracks([track], []);
    const lons = tracks[0].points.map((p) => p.lon);
    expect(Math.max(...lons) - Math.min(...lons)).toBeLessThan(5);
  });
  it("skips a best-track fix with no position", () => {
    const b = parseB(
      "EP, 09, 2026090100, , BEST, 0, 0N, 0W, 40, 1000, TS,\nEP, 09, 2026090106, , BEST, 0, 150N, 1500W, 45, 998, TS,\n",
    );
    expect([...b.keys()]).toEqual(["2026090106"]);
  });
});
