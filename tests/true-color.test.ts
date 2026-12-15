import { describe, expect, it } from "vitest";
import {
  TRUE_COLOR_SATS,
  TRUE_PRESETS,
  addDays,
  bestFor,
  covers,
  isDay,
  trueColorTiles,
  yearsBack,
} from "@/lib/sat/trueColor";

const today = "2026-12-15";

describe("true color days", () => {
  it("picks the sharpest satellite that has the day", () => {
    expect(bestFor("2026-12-10", today).id).toBe("noaa21");
    expect(bestFor("2021-06-01", today).id).toBe("noaa20");
    expect(bestFor("2016-06-01", today).id).toBe("snpp");
    expect(bestFor("2010-06-01", today).id).toBe("aqua");
    expect(bestFor("2001-06-01", today).id).toBe("terra");
  });

  it("knows where each archive starts and ends", () => {
    const snpp = TRUE_COLOR_SATS.find((s) => s.id === "snpp")!;
    expect(covers(snpp, "2026-11-02", today)).toBe(true);
    expect(covers(snpp, "2026-11-03", today)).toBe(false);
    expect(covers(snpp, "2015-11-23", today)).toBe(false);
    expect(bestFor("2026-12-14", today).id).toBe("noaa21");
  });

  it("does date arithmetic in UTC days", () => {
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(yearsBack("2024-02-29", 1)).toBe("2023-02-28");
    expect(isDay("2026-02-30")).toBe(false);
    expect(isDay("2026-12-15")).toBe(true);
  });

  it("builds a tile address with the day in it", () => {
    const url = trueColorTiles(TRUE_COLOR_SATS[0]!, "2026-12-10");
    expect(url).toContain("VIIRS_NOAA21_CorrectedReflectance_TrueColor");
    expect(url).toContain("/2026-12-10/");
    expect(url).toContain("{z}/{y}/{x}.jpg");
  });

  it("gives every preset a real day before and after", () => {
    for (const p of TRUE_PRESETS) {
      expect(isDay(p.before) && isDay(p.after)).toBe(true);
      expect(p.before < p.after).toBe(true);
      expect(bestFor(p.after, today)).toBeDefined();
    }
  });
});
