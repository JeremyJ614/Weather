import { describe, expect, it } from "vitest";
import {
  acresByDay,
  boxOf,
  compass,
  daysOf,
  within,
  type Hot,
} from "@/lib/firegrow/core";

const d = (iso: string) => Date.parse(iso);
const hot: Hot[] = [
  [34.1, -118.1, d("2026-12-10T09:00:00Z"), 20],
  [34.1, -118.1, d("2026-12-11T09:00:00Z"), 25],
  [34.12, -118.08, d("2026-12-11T21:00:00Z"), 60],
  [34.15, -118.05, d("2026-12-12T09:00:00Z"), 80],
  [36, -100, d("2026-12-12T09:00:00Z"), 5],
];

describe("wildfire growth map", () => {
  it("keeps the detections over the fire, by day", () => {
    const box = boxOf(
      [
        [
          [-118.12, 34.08],
          [-118.04, 34.08],
          [-118.04, 34.16],
          [-118.12, 34.16],
        ],
      ],
      34.1,
      -118.1,
      5000,
    );
    const mine = within(hot, box);
    expect(mine).toHaveLength(4);
    expect(daysOf(mine)).toEqual(["2026-12-10", "2026-12-11", "2026-12-12"]);
  });
  it("shares the official acres out by new ground and ends on the total", () => {
    const mine = hot.slice(0, 4);
    const a = acresByDay(mine, daysOf(mine), 9000);
    expect(a).toEqual([3000, 6000, 9000]);
  });
  it("names wind directions", () => {
    expect(compass(225)).toBe("southwest");
    expect(compass(-10)).toBe("north");
  });
});
