import { describe, expect, it } from "vitest";
import {
  dayOf,
  firstTime,
  mondayOf,
  moment,
  monthDays,
  plus,
  plusMonth,
  timeOf,
  weekday,
} from "@/features/admin/calendar/days";

describe("the post calendar's days", () => {
  it("shows whole weeks from Sunday", () => {
    const d = monthDays("2026-12");
    expect(d[0]).toBe("2026-11-29");
    expect(d.at(-1)).toBe("2027-01-02");
    expect(d).toHaveLength(35);
    expect(d.every((x, i) => weekday(x) === i % 7)).toBe(true);
    // February 2026 is exactly four weeks, from a Sunday to a Saturday.
    expect(monthDays("2026-02")).toHaveLength(28);
    // August 2026 needs six.
    expect(monthDays("2026-08")).toHaveLength(42);
  });
  it("finds a week's Monday, a Sunday's included", () => {
    expect(mondayOf("2026-12-27")).toBe("2026-12-21");
    expect(mondayOf("2026-12-28")).toBe("2026-12-28");
  });
  it("crosses years and the clock change", () => {
    expect(plus("2026-12-31", 1)).toBe("2027-01-01");
    expect(plus("2027-03-13", 1)).toBe("2027-03-14");
    expect(plusMonth("2026-12", 1)).toBe("2027-01");
    expect(plusMonth("2027-01", -2)).toBe("2026-11");
  });
  it("keeps a time of day through a move", () => {
    const iso = moment("2026-12-25", "18:30");
    expect(timeOf(iso)).toBe("18:30");
    expect(dayOf(new Date(iso))).toBe("2026-12-25");
  });
  it("offers nine in the morning, or the next hour today", () => {
    const now = new Date("2026-12-25T14:20:00");
    expect(firstTime("2026-12-26", now)).toBe("09:00");
    expect(firstTime("2026-12-25", now)).toBe("15:00");
    expect(firstTime("2026-12-25", new Date("2026-12-25T23:10:00"))).toBe(
      "23:55",
    );
  });
});
