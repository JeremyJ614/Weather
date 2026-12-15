import { describe, expect, it } from "vitest";
import RAW from "@/lib/climo/tornado-weeks.json";
import {
  WEEKS,
  decode,
  peakWeek,
  regionName,
  valueAt,
  weekLabel,
  weekOf,
  type AlleyData,
} from "@/lib/tornado/alley";
import { alleyBeats, alleyClip } from "@/lib/tv/beats";

const D = RAW as unknown as AlleyData;

describe("tornado alley through the year", () => {
  it("holds 52 weeks of the grid and 30 years", () => {
    expect(decode(D).length).toBe(WEEKS * D.w * D.h);
    expect(D.us).toHaveLength(WEEKS);
    expect(D.zone).toHaveLength(WEEKS);
    expect(D.years[1] - D.years[0] + 1).toBe(30);
  });

  it("peaks in spring and slides from Dixie to the Plains", () => {
    const pk = peakWeek(D);
    expect(pk).toBeGreaterThanOrEqual(15);
    expect(pk).toBeLessThanOrEqual(24);
    expect(D.states.OK[0]).toBeGreaterThanOrEqual(16);
    expect(D.states.OK[0]).toBeLessThanOrEqual(23);
    const vals = decode(D);
    // Oklahoma City in mid May beats it in January; Mississippi in February beats it in July.
    expect(valueAt(D, vals, 19, 35.5, -97.5)).toBeGreaterThan(
      valueAt(D, vals, 1, 35.5, -97.5) * 3,
    );
    expect(valueAt(D, vals, 6, 32.5, -89.5)).toBeGreaterThan(
      valueAt(D, vals, 28, 32.5, -89.5),
    );
  });

  it("names weeks and places plainly", () => {
    expect(weekLabel(0)).toBe("Jan 1 to 7");
    expect(weekLabel(51)).toBe("Dec 24 to 31");
    expect(weekLabel(4)).toBe("Jan 29 to Feb 4");
    expect(regionName(33, -89)).toBe("Dixie Alley");
    expect(regionName(35.5, -98)).toBe("Southern Plains");
    expect(regionName(44, -98)).toBe("Northern Plains");
    expect(weekOf(Date.UTC(2026, 4, 15, 18))).toBe(19);
  });

  it("has a clip long enough for every beat", () => {
    for (const p of ["slow", "normal", "fast"])
      expect(alleyClip(p)).toBeGreaterThanOrEqual(
        alleyBeats(p as "normal").total,
      );
  });
});
