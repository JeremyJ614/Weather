import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import {
  at,
  averageDaily,
  buildSeason,
  dayOf,
  DAYS,
  rankOf,
  rivalsFor,
} from "@/lib/tropical/aceRace";
import { pastRace, raceFrom } from "@/lib/tropical/aceLive";
import history from "@/lib/tropical/ace-history.json";
import { ACE_YEARS } from "@/lib/tv/beats";

/** A b-deck line: basin, number, time, tech BEST, lat, lon, knots, type. */
const fix = (dtg: string, kt: number, type = "HU") =>
  `AL, 05, ${dtg},   , BEST,   0, 250N,  800W,  ${kt}, 980, ${type},  34, NEQ,    0,    0,    0,    0, 1010,  200,  15,  ${kt}, 0, 0, TEST,  0, , 0, 0, 0, 0, genesis-num, 001,`;

describe("ACE race", () => {
  it("counts the day from June 1 and holds it inside the season", () => {
    expect(dayOf("2026060100", 2026)).toBe(0);
    expect(dayOf("2026061506", 2026)).toBe(14);
    expect(dayOf("2026050100", 2026)).toBe(0);
    expect(dayOf("2026123100", 2026)).toBe(DAYS - 1);
  });
  it("adds wind squared over 10,000 for six hourly fixes of 35 knots or more", () => {
    const text = [
      fix("2026080100", 100),
      fix("2026080106", 100),
      fix("2026080103", 100), // not a synoptic hour
      fix("2026080112", 30), // too weak
    ].join("\n");
    const s = buildSeason(2026, [{ id: "al052026", text }]);
    expect(s.total).toBe(2);
    expect(s.storms).toHaveLength(1);
    expect(s.storms[0].day).toBe(61);
    expect(s.daily[60]).toBe(0);
    expect(s.daily[61]).toBe(2);
    expect(s.daily).toHaveLength(DAYS);
  });
  it("stops a season in progress at today", () => {
    const text = [fix("2026080100", 100), fix("2026090100", 100)].join("\n");
    const s = buildSeason(2026, [{ id: "al052026", text }], 70);
    expect(s.total).toBe(1);
    expect(s.daily).toHaveLength(71);
  });
  it("averages and ranks", () => {
    const a = { year: 1, total: 10, daily: [5, 10], storms: [] };
    const b = { year: 2, total: 20, daily: [10, 20], storms: [] };
    const avg = averageDaily([a, b]);
    expect(avg[0]).toBe(7.5);
    expect(avg[DAYS - 1]).toBe(15);
    expect(rankOf(15, [10, 20])).toBe(2);
    expect(rankOf(25, [10, 20])).toBe(1);
  });
  it("reads a curve between days and holds it flat after its end", () => {
    expect(at([0, 10, 20], 0.5)).toBe(5);
    expect(at([0, 10, 20], 5)).toBe(20);
    expect(at([], 3)).toBe(0);
  });
  it("ships a full history of finished seasons", () => {
    const years = Object.values(
      (history as { years: Record<string, { total: number; daily: number[] }> })
        .years,
    );
    expect(years.length).toBeGreaterThanOrEqual(20);
    for (const y of years) {
      expect(y.daily).toHaveLength(DAYS);
      expect(y.daily[DAYS - 1]).toBe(y.total);
      expect(y.daily.every((v, i, a) => i === 0 || v >= a[i - 1])).toBe(true);
    }
  });
  it("builds the race for a season", () => {
    const now = { year: 2026, total: 150, daily: [0, 150], storms: [] };
    const r = raceFrom(now, 182, "2026-12-15T00:00:00Z");
    expect(r.final).toBe(true);
    expect(r.rivals).toHaveLength(3);
    expect(r.rivals[0].total).toBeGreaterThanOrEqual(r.rivals[2].total);
    expect(r.rank).toBeGreaterThan(1);
    expect(r.seasons).toBe(Object.keys(history.years).length + 1);
  });
  it("picks rivals the biggest, the latest or the closest way", () => {
    const S = (year: number, total: number) => ({
      year,
      total,
      daily: [],
      storms: [],
    });
    const now = S(2026, 100);
    const pool = [
      S(2005, 250),
      S(2024, 160),
      S(2025, 130),
      S(2023, 148),
      S(2013, 36),
      S(2022, 110),
      S(2026, 1),
    ];
    expect(rivalsFor(now, pool, "biggest").map((s) => s.year)).toEqual([
      2005, 2024, 2023,
    ]);
    expect(rivalsFor(now, pool, "recent").map((s) => s.year)).toEqual([
      2024, 2023, 2025,
    ]);
    expect(rivalsFor(now, pool, "near").map((s) => s.year)).toEqual([
      2023, 2025, 2022,
    ]);
  });
  it("races a finished season against the others, never itself", () => {
    const r = pastRace(2005, "biggest")!;
    expect(r.live).toBe(false);
    expect(r.rank).toBe(1);
    expect(r.rivals.map((s) => s.year)).not.toContain(2005);
    expect(r.seasons).toBe(Object.keys(history.years).length);
    expect(pastRace(1900)).toBeNull();
  });
  it("offers every finished season in the Social Corner picker", () => {
    expect([...ACE_YEARS].sort()).toEqual(
      Object.keys(history.years).map(Number).sort(),
    );
  });
});
