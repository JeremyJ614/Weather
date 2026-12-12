import { describe, expect, it } from "vitest";
import { dayWindows, highColor, HIGH_STEPS } from "@/lib/map/highs";

describe("dayWindows (which forecast hours make each day's high)", () => {
  it("runs 12Z to 12Z in three-hour steps from a 12Z run", () => {
    const w = dayWindows("2026121212", 7);
    expect(w).toHaveLength(7);
    expect(w[0]).toEqual({
      date: "2026-12-12",
      hours: [0, 3, 6, 9, 12, 15, 18, 21],
    });
    expect(w[6].date).toBe("2026-12-18");
    expect(w[6].hours[0]).toBe(144);
    expect(w[6].hours.at(-1)).toBe(165);
  });
  it("keeps today's late hours of an 18Z run, where the afternoon peak still is", () => {
    const w = dayWindows("2026121218", 7);
    expect(w[0].hours).toEqual([0, 3, 6, 9, 12, 15]); // 18Z today to 09Z tomorrow
    expect(w[1].hours[0]).toBe(18);
  });
  it("starts the first window a half day ahead of a 00Z run", () => {
    const w = dayWindows("2026121200", 7);
    expect(w[0].hours[0]).toBe(12);
    expect(w[6].hours.at(-1)).toBe(177);
  });
  it("drops windows past the last hour and bad cycles", () => {
    expect(dayWindows("2026121200", 7, 3, 150).length).toBeLessThan(7);
    expect(dayWindows("nope")).toEqual([]);
    for (const x of dayWindows("2026121212"))
      for (const h of x.hours) expect(h % 3).toBe(0);
  });
  it("crosses a month and a year end", () => {
    const w = dayWindows("2026123112", 3);
    expect(w.map((x) => x.date)).toEqual([
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
    ]);
  });
});

describe("highColor", () => {
  it("climbs with the temperature and honors edited colors", () => {
    expect(highColor(-30)).toBe(HIGH_STEPS[0][1]);
    expect(highColor(72)).toBe("#f7d53b");
    expect(highColor(118)).toBe(HIGH_STEPS.at(-1)![1]);
    const custom = HIGH_STEPS.map(() => "#123456");
    expect(highColor(72, custom)).toBe("#123456");
  });
  it("has rising steps", () => {
    for (let i = 1; i < HIGH_STEPS.length; i++)
      expect(HIGH_STEPS[i][0]).toBeGreaterThan(HIGH_STEPS[i - 1][0]);
  });
});
