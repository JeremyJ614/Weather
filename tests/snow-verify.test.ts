import { describe, expect, it } from "vitest";
import { gradeDay, type Obs, type ZoneFeature } from "@/lib/winter/grade";

const box = (w: number, s: number, e: number, n: number): ZoneFeature => ({
  dn: 2,
  g: {
    type: "Polygon",
    coordinates: [
      [
        [w, s],
        [e, s],
        [e, n],
        [w, n],
        [w, s],
      ],
    ],
  },
});

describe("gradeDay", () => {
  const fc4 = [box(-100, 35, -90, 45)];
  it("grades A when the snow fell inside the odds", () => {
    const obs: Obs[] = [
      [-95, 40, 6, "A"],
      [-96, 41, 5, "B"],
      [-94, 39, 9, "C"],
      [-80, 40, 1, "D"],
    ];
    const g = gradeDay(fc4, [], obs)!;
    expect(g.letter).toBe("A");
    expect(g.caught4).toBe(100);
    expect(g.top?.[2]).toBe(9);
  });
  it("grades F when it all fell outside", () => {
    const obs: Obs[] = [
      [-80, 40, 6, "A"],
      [-81, 41, 5, "B"],
      [-82, 39, 7, "C"],
    ];
    expect(gradeDay(fc4, [], obs)!.letter).toBe("F");
  });
  it("does not grade with too few reports", () => {
    expect(gradeDay(fc4, [], [[-95, 40, 6, "A"]])).toBeNull();
  });
});
