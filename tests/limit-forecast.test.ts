import { describe, expect, it } from "vitest";
import {
  away,
  dayAfter,
  fills,
  level,
  monthly,
  pace,
  when,
  type Point,
} from "@/lib/ops/forecast";

const days = (n: number, v: (i: number) => number, end = "2026-12-24") =>
  Array.from({ length: n }, (_, i): Point => ({
    day: dayAfter(end, i - n + 1),
    v: v(i),
  }));

describe("the free-limit forecast", () => {
  it("finds the usual growth and ignores one odd day", () => {
    const p = days(30, (i) => 30 + i * 0.5);
    p[12].v = 400;
    p[20].v = 2;
    expect(pace(p)).toBeCloseTo(0.5, 1);
  });
  it("dates the day something fills up", () => {
    const o = fills(
      days(30, (i) => 10 + i),
      139,
    );
    expect(o.now).toBe(39);
    expect(o.days).toBe(100);
    expect(when("2026-12-24", o.days)).toBe("April 2027");
    expect(away(o.days)).toBe("in about 3 months");
  });
  it("says it isn't coming when nothing grows, or it is years off", () => {
    expect(
      fills(
        days(30, () => 20),
        100,
      ).days,
    ).toBeNull();
    expect(when("2026-12-24", null)).toBe("No end in sight");
    expect(when("2026-12-24", 5000)).toBe("No end in sight");
    expect(fills([], 100)).toEqual({ now: 0, pace: 0, days: null });
  });
  it("sees a monthly allowance run out before the month does", () => {
    const m = monthly(
      days(24, () => 50),
      1300,
      "2026-12-24",
    );
    expect(m.used).toBe(1200);
    expect(m.ends).toBe(1550);
    expect(m.out).toBe("2026-12-26");
    expect(level(m.days)).toBe("now");
  });
  it("lasts the month when use is small, and fills in the days before counting began", () => {
    const m = monthly(
      days(8, () => 10),
      1000,
      "2026-12-24",
    );
    expect(m.out).toBeNull();
    expect(m.used).toBe(240);
    expect(m.ends).toBe(310);
    expect(m.days).toBeNull();
  });
  it("warns by how soon it is", () => {
    expect([level(5), level(90), level(900), level(null)]).toEqual([
      "now",
      "soon",
      "ok",
      "ok",
    ]);
  });
});
