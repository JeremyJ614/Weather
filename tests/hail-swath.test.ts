import { describe, expect, it } from "vitest";
import {
  areaMi2,
  boundsOf,
  cellsOf,
  levelOf,
  thingFor,
  townsHit,
  type HailDay,
} from "@/lib/hail/swath";

const day: HailDay = {
  built: "x",
  day: "2026-05-17",
  start: "2026-05-17T12:00Z",
  step: 0.04,
  lat0: 55,
  lon0: -130,
  peak: 80,
  // Box over Palmer, NE (41.22, -98.25) at 2 inches in hour 10, and a half inch box elsewhere.
  cells: [344, 793, 508, 10, 100, 100, 130, 3],
  reports: [[10.42, 3.5, 41.22, -98.25, "1 W Palmer", "NE"]],
};

describe("hail swath reveal", () => {
  it("names sizes by the NWS hail chart", () => {
    expect(thingFor(1)).toBe("quarter");
    expect(thingFor(1.75)).toBe("golf ball");
    expect(thingFor(2.75)).toBe("baseball");
    expect(thingFor(0.5)).toBe("pea");
    expect(levelOf(0.4)).toBe(-1);
    expect(levelOf(2)).toBe(3);
  });

  it("reads boxes back to places and sizes", () => {
    const c = cellsOf(day);
    expect(c).toHaveLength(2);
    expect(c[0].lat).toBeCloseTo(41.22, 1);
    expect(c[0].lon).toBeCloseTo(-98.26, 1);
    expect(c[0].inch).toBeCloseTo(2, 1);
    expect(cellsOf(day, 1)).toHaveLength(1);
    const b = boundsOf(c)!;
    expect(b[0]).toBeLessThan(-98.26);
    expect(b[2]).toBeGreaterThan(-98.26);
    expect(areaMi2(day, c)).toBeGreaterThan(5);
  });

  it("finds the towns under a swath", () => {
    const t = townsHit(day, [
      [41.215, -98.255, 20000, "Palmer", "NE"],
      [40, -90, 900000, "Elsewhere", "IL"],
    ]);
    expect(t.map((x) => x.name)).toEqual(["Palmer"]);
    expect(t[0].hour).toBe(10);
  });
});
