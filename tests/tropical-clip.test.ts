import { describe, expect, it } from "vitest";
import {
  coneBasin,
  coneCircles,
  coneRadius,
  ofclCycles,
  pickCycle,
  sampleTrack,
  verify,
  windMph,
  type FcPoint,
} from "@/lib/tropical/clip";

const FC: FcPoint[] = [
  { tau: 0, lat: 20, lon: -80, kt: 50 },
  { tau: 12, lat: 21, lon: -81, kt: 60 },
  { tau: 24, lat: 22, lon: -82, kt: 70 },
  { tau: 48, lat: 25, lon: -85, kt: 90 },
  { tau: 72, lat: 29, lon: -88, kt: 100 },
];

describe("hurricane cone", () => {
  it("uses NHC's published radii and lines between their hours", () => {
    expect(coneRadius(0, "al")).toBe(0);
    expect(coneRadius(12, "al")).toBe(25);
    expect(coneRadius(72, "al")).toBe(95);
    expect(coneRadius(120, "al")).toBe(200);
    expect(coneRadius(120, "pac")).toBe(138);
    expect(coneRadius(84, "al")).toBeCloseTo(114.5, 5);
    expect(coneRadius(200, "al")).toBe(200);
    expect(coneBasin("al132025")).toBe("al");
    expect(coneBasin("ep052025")).toBe("pac");
  });

  it("glides through the forecast points and holds at the ends", () => {
    for (const p of FC) {
      const s = sampleTrack(FC, p.tau);
      expect(s.lat).toBeCloseTo(p.lat, 6);
      expect(s.lon).toBeCloseTo(p.lon, 6);
      expect(s.kt).toBeCloseTo(p.kt, 6);
    }
    const mid = sampleTrack(FC, 36);
    expect(mid.lat).toBeGreaterThan(22);
    expect(mid.lat).toBeLessThan(25);
    expect(sampleTrack(FC, 500).lat).toBe(29);
  });

  it("follows a track across the date line", () => {
    const wrap: FcPoint[] = [
      { tau: 0, lat: 10, lon: 179, kt: 40 },
      { tau: 12, lat: 11, lon: -179, kt: 45 },
      { tau: 24, lat: 12, lon: -177, kt: 50 },
    ];
    const m = sampleTrack(wrap, 6);
    expect(Math.abs(m.lon)).toBeGreaterThan(178);
  });

  it("builds circles whose size grows with the hour", () => {
    const c = coneCircles(FC, "al", 6);
    expect(c[0].nm).toBe(0);
    expect(c.at(-1)!.tau).toBe(72);
    expect(c.at(-1)!.nm).toBe(95);
    expect(c.every((x, i) => !i || x.nm >= c[i - 1].nm)).toBe(true);
  });

  it("checks each forecast hour against the best track", () => {
    const best = new Map([
      ["2025102412", { dtg: "2025102412", lat: 21, lon: -81, kt: 65 }],
      ["2025102500", { dtg: "2025102500", lat: 23, lon: -82, kt: 75 }],
    ]);
    const v = verify(FC, "2025102400", best, "al");
    expect(v.map((x) => x.tau)).toEqual([12, 24, 48, 72]);
    expect(v[0]).toMatchObject({ errNm: 0, inside: true, fcKt: 60 });
    expect(v[1].errNm).toBe(60);
    expect(v[1].inside).toBe(false); // 60 nm off, the 24 h circle is 39 nm
    expect(v[2]).toMatchObject({ actual: null, errNm: null, inside: null });
  });

  it("rounds wind to NHC's 5 mph and keeps only real forecast hours", () => {
    expect(windMph(100)).toBe(115);
    const rows = [
      ...FC.map((p) => ({ tech: "OFCL", dtg: "2025102400", ...p })),
      { tech: "OFCL", dtg: "2025102400", tau: 3, lat: 20, lon: -80, kt: 50 },
      { tech: "GFS", dtg: "2025102400", tau: 12, lat: 1, lon: 1, kt: 1 },
    ];
    const c = ofclCycles(rows);
    expect(c).toHaveLength(1);
    expect(c[0].points.map((p) => p.tau)).toEqual([0, 12, 24, 48, 72]);
  });

  it("picks the forecast that ends about a day and a half after the peak", () => {
    const long = (dtg: string): FcPoint[] =>
      [0, 12, 24, 36, 48, 60, 72, 96, 120].map((tau) => ({
        tau,
        lat: 20,
        lon: -80,
        kt: 50,
      }));
    const best = new Map<
      string,
      { dtg: string; lat: number; lon: number; kt: number }
    >();
    for (let h = 0; h < 24 * 12; h += 6) {
      const d = new Date(Date.UTC(2025, 9, 20, h));
      const k = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}${String(d.getUTCHours()).padStart(2, "0")}`;
      best.set(k, { dtg: k, lat: 20, lon: -80, kt: 50 });
    }
    const cycles = ["2025102000", "2025102300", "2025102500", "2025102800"].map(
      (dtg) => ({ dtg, points: long(dtg) }),
    );
    // Peak on Oct 28 at 12Z: a cycle 3.5 days earlier is Oct 25 at 00Z.
    expect(pickCycle(cycles, best, "2025102812")?.dtg).toBe("2025102500");
  });
});
