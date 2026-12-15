import { describe, expect, it } from "vitest";
import {
  blendLevels,
  capWord,
  dayWindow,
  moments,
  readAt,
  solarHour,
} from "@/lib/soundings/morph";
import type { Level } from "@/lib/soundings/thermo";
import { morphBeats, morphClip } from "@/lib/tv/beats";

const hoursFrom = (startUtc: number, n: number) =>
  Array.from({ length: n }, (_, i) => ({
    valid: new Date(Date.UTC(2026, 4, 20, startUtc + i)).toISOString(),
  }));

describe("sounding morph", () => {
  it("reads sun time from longitude", () => {
    expect(Math.round(solarHour("2026-05-20T18:00:00Z", -97.5))).toBe(12);
  });

  it("picks morning to evening around the pivot", () => {
    // 06Z to 05Z next day at 97.5W: sun time 23.5 .. 22.5
    const hrs = hoursFrom(6, 24);
    const [a, b] = dayWindow(hrs, 14, -97.5);
    expect(solarHour(hrs[a].valid, -97.5)).toBeLessThanOrEqual(7.5);
    expect(solarHour(hrs[b].valid, -97.5)).toBeGreaterThanOrEqual(20.5);
    expect(b - a).toBeLessThanOrEqual(14);
  });

  it("blends two profiles on the first one's levels", () => {
    const A: Level[] = [
      [1000, 100, 20, 15, 180, 10],
      [850, 1500, 10, 5, 270, 30],
    ];
    const B: Level[] = [
      [1000, 100, 30, 19, 180, 30],
      [850, 1500, 14, 9, 270, 50],
    ];
    const m = blendLevels(A, B, 0.5);
    expect(m[0][2]).toBeCloseTo(25);
    expect(m[0][3]).toBeCloseTo(17);
    expect(m[0][5]).toBeCloseTo(20, 0);
    expect(m[1][4]).toBe(270);
    expect(blendLevels(A, B, 0)).toBe(A);
    expect(blendLevels(A, B, 1)).toBe(B);
  });

  it("reads between levels in log pressure", () => {
    const L: Level[] = [
      [1000, 0, 20, 10, null, null],
      [500, 5500, -20, -30, null, null],
    ];
    const r = readAt(L, Math.sqrt(1000 * 500));
    expect(r.t).toBeCloseTo(0);
  });

  it("finds the cap breaking, the peak and the spin", () => {
    const m = moments([
      { cape: 500, cin: -150, shear6: 40, srh1: 60 },
      { cape: 1500, cin: -80, shear6: 42, srh1: 90 },
      { cape: 2600, cin: -15, shear6: 45, srh1: 120 },
      { cape: 3100, cin: -5, shear6: 48, srh1: 220 },
      { cape: 2000, cin: -40, shear6: 50, srh1: 260 },
    ]);
    expect(m).toEqual({ capBreak: 2, peak: 3, spin: 3 });
    expect(capWord(-200)).toBe("Locked");
    expect(capWord(-10)).toBe("Broken");
  });

  it("has a clip long enough for every beat", () => {
    for (const p of ["slow", "normal", "fast"]) {
      const b = morphBeats(p as "normal");
      expect(morphClip(p)).toBeGreaterThanOrEqual(b.total);
    }
  });
});
