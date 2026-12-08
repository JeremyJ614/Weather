import { describe, expect, it } from "vitest";
import {
  LAG_MIN,
  candidateCycles,
  olderRun,
  readyByClock,
  resolveCycles,
  type Seen,
} from "@/lib/models/cycles";

const NOW = Date.UTC(2026, 11, 8, 13, 20); // 13:20Z
const HRRR = Array.from({ length: 24 }, (_, i) => i);

describe("candidateCycles", () => {
  it("lists cycles newest first, only the model's own hours", () => {
    expect(candidateCycles([0, 6, 12, 18], NOW, 36).slice(0, 3)).toEqual([
      "2026120812",
      "2026120806",
      "2026120800",
    ]);
    expect(candidateCycles(HRRR, NOW, 3)).toEqual([
      "2026120813",
      "2026120812",
      "2026120811",
    ]);
  });
});

describe("resolveCycles", () => {
  const ids = candidateCycles(HRRR, NOW, 6);
  const seen = (m: Record<string, Seen>) => new Map(Object.entries(m));

  it("offers only confirmed runs when NOAA answers", () => {
    const r = resolveCycles({
      ids,
      seen: seen({
        "2026120813": "no",
        "2026120812": "yes",
        "2026120811": "yes",
      }),
      n: 2,
      lagMin: LAG_MIN.hrrr,
      now: NOW,
    });
    expect(r).toEqual({ cycles: ["2026120812", "2026120811"], status: "live" });
  });

  it("a probe that timed out does not remove a run that is due by the clock", () => {
    const r = resolveCycles({
      ids,
      seen: seen({
        "2026120813": "unknown",
        "2026120812": "unknown",
        "2026120811": "unknown",
      }),
      n: 3,
      lagMin: LAG_MIN.hrrr,
      now: NOW,
    });
    // 13Z started 20 minutes ago: not due yet. 12Z (80 min) and 11Z are.
    expect(r.cycles).toEqual(["2026120812", "2026120811"]);
    expect(r.status).toBe("estimated");
  });

  it("never lists a run NOAA definitely does not have", () => {
    const r = resolveCycles({
      ids,
      seen: seen({ "2026120812": "no", "2026120811": "unknown" }),
      n: 4,
      lagMin: LAG_MIN.hrrr,
      now: NOW,
    });
    expect(r.cycles).toEqual(["2026120811"]);
  });

  it("falls back to the last confirmed list when nothing can be said", () => {
    const r = resolveCycles({
      ids,
      seen: seen({}),
      n: 2,
      lagMin: LAG_MIN.hrrr,
      now: NOW,
      lastGood: ["2026120810", "2026120809", "2026120808"],
    });
    expect(r).toEqual({
      cycles: ["2026120810", "2026120809"],
      status: "saved",
    });
  });

  it("is empty only when NOAA positively has nothing and nothing was saved", () => {
    const r = resolveCycles({
      ids,
      seen: new Map(ids.map((i) => [i, "no" as Seen])),
      n: 4,
      lagMin: LAG_MIN.hrrr,
      now: NOW,
    });
    expect(r.cycles).toEqual([]);
  });
});

describe("clock and fallbacks", () => {
  it("knows when a cycle has had its head start", () => {
    expect(readyByClock("2026120812", 80, NOW)).toBe(true);
    expect(readyByClock("2026120813", 80, NOW)).toBe(false);
  });
  it("steps back one run, and stops at the oldest", () => {
    const c = ["2026120812", "2026120811", "2026120810"];
    expect(olderRun(c, "2026120812")).toBe("2026120811");
    expect(olderRun(c, "2026120810")).toBeNull();
    expect(olderRun(c, "nope")).toBeNull();
  });
});
