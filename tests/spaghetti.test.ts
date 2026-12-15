import { describe, expect, it } from "vitest";
import {
  cityOdds,
  consensus,
  ribbon,
  smooth,
  type Member,
} from "@/lib/spaghetti/core";

const members: Member[] = [0, 1, 2, 3].map((k) => ({
  id: `m${k}`,
  pts: [
    [0, 40, -80, 1000],
    [12, 41, -77 + k * 0.2, 996],
    [24, 42, -74 + k * 0.4, 990],
  ],
}));

describe("spaghetti storm track", () => {
  it("smooths through every point", () => {
    const l = smooth(members[0].pts, 4);
    expect(l[0]).toEqual([-80, 40, 0]);
    expect(l.at(-1)).toEqual([-74, 42, 24]);
    expect(l).toHaveLength(9);
  });
  it("averages the members and measures their spread", () => {
    const { mean, spread } = consensus(members);
    expect(mean).toHaveLength(3);
    expect(mean[2][2]).toBeCloseTo(-73.4, 1);
    expect(spread[0]).toBe(0);
    expect(spread[2]).toBeGreaterThan(20);
    expect(ribbon(mean, spread)).toHaveLength(7);
  });
  it("gives each city the share of members passing close, with arrival times", () => {
    const o = cityOdds(
      members,
      [
        [42, -74, 1, "Kingston", "NY"],
        [30, -90, 1, "Far", "LA"],
      ],
      50,
    );
    expect(o).toHaveLength(1);
    expect(o[0].name).toBe("Kingston");
    expect(o[0].pct).toBeGreaterThanOrEqual(50);
    expect(o[0].last).toBe(24);
  });
});
