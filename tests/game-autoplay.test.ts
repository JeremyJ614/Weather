import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { dotIn, fullDay } from "@/lib/game/autoplay";
import { pointIn } from "@/lib/verify/severe";

describe("game autoplay", () => {
  it("gives each player two or three full-marks days a week", () => {
    for (const u of ["a", "b", "c", "d"]) {
      const week = [
        "2026-12-21",
        "2026-12-22",
        "2026-12-23",
        "2026-12-24",
        "2026-12-25",
        "2026-12-26",
        "2026-12-27",
      ];
      const n = week.filter((d) => fullDay(u, d)).length;
      expect(n).toBeGreaterThanOrEqual(2);
      expect(n).toBeLessThanOrEqual(3);
    }
  });
  it("drops its dot inside the risk area", () => {
    const geometry = {
      type: "Polygon",
      coordinates: [
        [
          [-100, 30],
          [-95, 30],
          [-95, 35],
          [-100, 35],
          [-100, 30],
        ],
      ],
    } as Parameters<typeof pointIn>[2];
    const d = dotIn([{ properties: { LABEL: "SLGT" }, geometry }], "x")!;
    expect(pointIn(d.lon, d.lat, geometry)).toBe(true);
  });
});
