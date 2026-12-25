import { describe, expect, it } from "vitest";
import { daysOf, yearOf } from "@/lib/climate/year";

const rows = Array.from({ length: 365 }, (_, i) => {
  const d = new Date(Date.UTC(2025, 11, 25 + i)).toISOString().slice(0, 10);
  const t = 60 - 30 * Math.cos(((i + 10) / 365) * 2 * Math.PI);
  return [d, t.toFixed(0), (t - 20).toFixed(0), i % 5 ? "0.00" : "0.20", "0.0"];
});

describe("a year of days", () => {
  it("reads traces and fills gaps from both sides", () => {
    const r = daysOf([
      ["2026-01-01", "50", "30", "T", "T"],
      ["2026-01-02", "M", "M", "M", "M"],
      ["2026-01-03", "60", "40", "1.50A", "0.0"],
    ]);
    expect(r.missing).toBe(1);
    expect(r.days[1]).toEqual({
      ymd: "2026-01-02",
      hi: 55,
      lo: 35,
      rain: 0,
      snow: 0,
    });
    expect(r.days[2].rain).toBe(1.5);
  });
  it("finds the days to point at, spread out", () => {
    const x = rows.map((r) => [...r]);
    x[100][3] = "3.10";
    x[20][4] = "7.5";
    const y = yearOf("TEST", daysOf(x).days);
    const kinds = y.moments.map((m) => m.kind);
    expect(kinds).toContain("hot");
    expect(y.moments.find((m) => m.kind === "wet")!.title).toBe("3.10 in");
    expect(y.moments.find((m) => m.kind === "freeze")!.i).toBeGreaterThan(250);
    y.moments.forEach(
      (m, i) =>
        i && expect(m.i - y.moments[i - 1].i).toBeGreaterThanOrEqual(24),
    );
    expect(y.wet).toBe(73);
  });
});
