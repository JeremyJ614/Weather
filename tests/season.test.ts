import { describe, expect, it } from "vitest";
import { MONTHS, SPRING, VIOLENT, comingSeason } from "@/lib/tornado/season";
describe("the coming season", () => {
  it("counts to the next March 1", () => {
    expect(comingSeason(Date.parse("2026-12-25T18:00:00Z"))).toEqual({
      year: 2027,
      days: 66,
      on: false,
    });
    expect(comingSeason(Date.parse("2027-02-28T12:00:00Z"))).toEqual({
      year: 2027,
      days: 1,
      on: false,
    });
    expect(comingSeason(Date.parse("2027-05-05T12:00:00Z"))).toMatchObject({
      year: 2027,
      on: true,
    });
    expect(comingSeason(Date.parse("2027-07-01T00:00:00Z")).year).toBe(2028);
  });
  it("adds up", () => {
    expect(MONTHS.reduce((a, m) => a + m.usual, 0)).toBe(SPRING.usual);
    expect(VIOLENT.spring / VIOLENT.all).toBeGreaterThan(0.75);
  });
});
