import { describe, expect, it } from "vitest";
import {
  dayPicks,
  dayShown,
  leaderAt,
  reportDay,
  topPlaces,
  totalAt,
  type CityRow,
} from "@/lib/sevenday/story";
import { asWeek, weekBeats, weekClip, weekPart } from "@/lib/tv/beats";

const city = (name: string, series: number[]): CityRow => [
  name,
  "XX",
  0,
  0,
  1000,
  series,
];

describe("7 day video story", () => {
  it("picks the step that ends each day", () => {
    expect(dayPicks(28)).toEqual([3, 7, 11, 15, 19, 23, 27]);
    expect(dayPicks(7)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(dayPicks(3)).toEqual([0, 1, 2]);
    expect(dayPicks(0)).toEqual([]);
  });

  it("counts a place's total up between the days' ends", () => {
    const s = [0, 1, 1, 3];
    const picks = [1, 3];
    expect(totalAt(s, picks, 0)).toBe(0);
    expect(totalAt(s, picks, 0.5)).toBe(0.5);
    expect(totalAt(s, picks, 1)).toBe(1);
    expect(totalAt(s, picks, 1.5)).toBe(2);
    expect(totalAt(s, picks, 9)).toBe(3);
  });

  it("finds the leader and the week's top places", () => {
    const rows = [
      city("Early", [2, 2, 2]),
      city("Late", [0, 1, 5]),
      city("Dry", [0, 0, 0]),
    ];
    const picks = [0, 1, 2];
    expect(leaderAt(rows, picks, 1)?.place.name).toBe("Early");
    expect(leaderAt(rows, picks, 3)?.place.name).toBe("Late");
    expect(leaderAt([city("Dry", [0, 0])], [0, 1], 2)).toBeNull();
    expect(topPlaces(rows, 5, 0).map((p) => p.name)).toEqual(["Late", "Early"]);
  });

  it("times reports and days on the week's clock", () => {
    expect(reportDay(84, 168, 7)).toBe(3.5);
    expect(reportDay(-5, 168, 7)).toBe(0);
    expect(dayShown(0.1, 0)).toBe(0);
    expect(dayShown(1, 0)).toBe(1);
    expect(dayShown(1.6, 1)).toBeCloseTo(0.5);
  });

  it("plays rain, snow or both, and is longer for both", () => {
    expect(asWeek("rain")).toEqual(["rain"]);
    expect(asWeek("snow")).toEqual(["snow"]);
    expect(asWeek("both")).toEqual(["rain", "snow"]);
    expect(asWeek("nope")).toEqual(["rain"]);
    expect(weekClip("both", "normal")).toBeGreaterThan(
      weekClip("rain", "normal"),
    );
    expect(weekClip("rain", "slow")).toBeGreaterThan(weekClip("rain", "fast"));
    const B = weekBeats(2, "normal");
    expect(weekPart(0.5, B, 2)).toEqual({ i: 0, lt: 0.5 });
    expect(weekPart(B.per + 1, B, 2).i).toBe(1);
    expect(weekPart(B.end + 0.2, B, 2).i).toBe(-1);
  });
});
