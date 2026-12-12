import { describe, expect, it } from "vitest";
import {
  INTRO,
  asView,
  stepsFor,
  threeDayClip,
} from "@/features/tv/scenes/video/outlookViews";

describe("Three Day Severe Risk views", () => {
  it("falls back to the overview for anything unknown", () => {
    expect(asView("torn")).toBe("torn");
    expect(asView("hail")).toBe("hail");
    expect(asView("wind")).toBe("wind");
    expect(asView("nope")).toBe("all");
    expect(asView(undefined)).toBe("all");
  });

  it("plays the categorical outlook for three days in the overview", () => {
    const s = stepsFor("all");
    expect(s.map((x) => x.url)).toEqual([
      "/api/spc/outlook?day=1",
      "/api/spc/outlook?day=2",
      "/api/spc/outlook?day=3",
    ]);
    expect(s.map((x) => x.day)).toEqual([0, 1, 2]);
    expect(threeDayClip("all")).toBe(16);
  });

  it("plays likelihood then intensity for Days 1 and 2, then the combined Day 3", () => {
    for (const hz of ["torn", "hail", "wind"] as const) {
      const s = stepsFor(hz);
      expect(s.map((x) => x.kind)).toEqual([
        "like",
        "int",
        "like",
        "int",
        "comb",
      ]);
      expect(s[1].url).toBe(`/api/spc/outlook?day=1&hazard=${hz}&intensity=1`);
      // SPC issues no hazard map for Day 3, so that beat asks for the categorical one.
      expect(s[4].url).toBe("/api/spc/outlook?day=3");
    }
  });

  it("lays the steps end to end and sizes the clip to fit them", () => {
    for (const v of ["all", "torn"] as const) {
      const s = stepsFor(v);
      s.forEach((x, i) => {
        if (i > 0) expect(x.at).toBeCloseTo(s[i - 1].at + s[i - 1].len, 6);
      });
      const end = INTRO + s[s.length - 1].at + s[s.length - 1].len;
      expect(threeDayClip(v)).toBeGreaterThan(end);
    }
  });
});
