import { describe, expect, it } from "vitest";
import {
  buildSeason,
  labelOf,
  seasonClock,
  seasonYear,
  valueAt,
  type Track,
} from "@/features/tv/scenes/video/season";

const t = (
  date: string,
  st: string,
  ef: string,
  extra: Partial<Track> = {},
): Track => ({
  d: "M100.0 200.0L101.0 201.0",
  ef,
  date,
  st,
  miles: 1,
  yards: 100,
  deaths: 0,
  hurt: 0,
  wfo: "OUN",
  ...extra,
});

const raw = [
  t("2025-01-02", "TX", "EF0"),
  t("2025-04-26", "OK", "EF3", { miles: 20, deaths: 2 }),
  t("2025-04-26", "OK", "EFU"),
  t("2025-04-26", "KS", "EF1"),
  t("2025-06-01", "OK", "EF4", { miles: 9 }),
];
// Late in the year, so the whole of 2025 counts.
const NOW = Date.UTC(2026, 0, 5);

describe("buildSeason", () => {
  const s = buildSeason(2025, raw, NOW);
  it("counts by day, state and strength", () => {
    expect(s.total).toBe(5);
    expect(s.busiest.n).toBe(3);
    expect(labelOf(2025, s.busiest.day)).toBe("APR 26");
    expect(s.states[0].st).toBe("OK");
    expect(s.states[0].total).toBe(3);
    expect(s.byLvl[0]).toBe(2);
    expect(s.strong).toBe(2);
    expect(s.deaths).toBe(2);
    expect(s.strongest?.ef).toBe("EF4");
    expect(s.longest?.miles).toBe(20);
  });
  it("keeps a running total that ends at the count", () => {
    expect(valueAt(s.cumAll, s.days)).toBe(5);
    expect(valueAt(s.states[0].all, s.days)).toBe(3);
    expect(valueAt(s.cumAll, 0)).toBe(0);
  });
  it("stops the year in progress at today", () => {
    const part = buildSeason(2025, raw, Date.UTC(2025, 2, 1));
    expect(part.last).toBe(59);
  });
});

describe("seasonClock", () => {
  const s = buildSeason(2025, raw, NOW);
  const c = seasonClock(s);
  it("runs forward and back to the same day", () => {
    let prev = -1;
    for (let k = 0; k <= 1.0001; k += 0.05) {
      const d = c.dayAt(k);
      expect(d).toBeGreaterThanOrEqual(prev);
      prev = d;
    }
    expect(c.dayAt(0)).toBe(0);
    expect(c.dayAt(1)).toBeCloseTo(c.L, 3);
    expect(c.dayAt(c.kAt(117.4))).toBeCloseTo(117.4, 2);
  });
  it("slows down on a busy day", () => {
    const day = s.busiest.day;
    const busy = c.kAt(day + 1) - c.kAt(day);
    const quiet = c.kAt(201) - c.kAt(200);
    expect(busy).toBeGreaterThan(quiet * 5);
  });
});

describe("seasonYear", () => {
  it("shows the latest season by default", () => {
    expect(seasonYear("auto", new Date(Date.UTC(2026, 11, 12)))).toBe(2026);
    expect(seasonYear("auto", new Date(Date.UTC(2026, 2, 1)))).toBe(2025);
    expect(seasonYear("this", new Date(Date.UTC(2026, 2, 1)))).toBe(2026);
    expect(seasonYear("last", new Date(Date.UTC(2026, 2, 1)))).toBe(2025);
    expect(seasonYear("y3", new Date(Date.UTC(2026, 2, 1)))).toBe(2023);
  });
});
