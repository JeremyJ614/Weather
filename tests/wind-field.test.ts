import { describe, expect, it } from "vitest";
import {
  BANDS,
  BOX,
  KT_MPH,
  bandOf,
  buildGrid,
  components,
  sample,
  topGusts,
  windiest,
  type Obs,
} from "@/lib/wind/field";

const ob = (
  lon: number,
  lat: number,
  kt: number,
  dir: number,
  gustKt: number | null = null,
  name = "X",
): Obs => ({
  lon,
  lat,
  kt,
  dir,
  gustKt,
  name,
  st: "KS",
});

describe("wind field", () => {
  it("turns the direction a wind comes FROM into the way it blows", () => {
    const [u, v] = components(10, 270); // from the west: blows east
    expect(u).toBeCloseTo(10 * KT_MPH, 5);
    expect(Math.abs(v)).toBeLessThan(1e-9);
    const [u2, v2] = components(10, 0); // from the north: blows south
    expect(Math.abs(u2)).toBeLessThan(1e-9);
    expect(v2).toBeCloseTo(-10 * KT_MPH, 5);
  });
  it("fills a grid from stations and leaves far places calm", () => {
    const g = buildGrid([
      ob(-98, 38, 20, 270),
      ob(-97, 37, 20, 270),
      ob(-99, 39, 20, 270),
    ]);
    const [u, v] = sample(g, -98, 38);
    expect(u).toBeGreaterThan(15);
    expect(Math.abs(v)).toBeLessThan(1);
    const far = sample(g, BOX[0] + 1, BOX[1] + 1);
    expect(far).toEqual([0, 0]);
  });
  it("samples smoothly between nodes", () => {
    const g = buildGrid([ob(-98, 38, 30, 270)]);
    const a = Math.hypot(...sample(g, -98, 38));
    const b = Math.hypot(...sample(g, -97.4, 38.3));
    expect(Math.abs(a - b)).toBeLessThan(a);
  });
  it("bands calm to roaring", () => {
    expect(bandOf(0)).toBe(0);
    expect(bandOf(10)).toBe(2);
    expect(bandOf(200)).toBe(BANDS.length - 1);
  });
  it("picks the windiest regions and lists them west to east", () => {
    const g = buildGrid([
      ob(-100, 40, 35, 270),
      ob(-98, 38, 35, 270),
      ob(-101, 42, 35, 270),
      ob(-80, 42, 20, 270),
      ob(-76, 43, 20, 270),
      ob(-118, 40, 3, 270),
      ob(-120, 38, 3, 270),
      ob(-85, 30, 8, 270),
    ]);
    const w = windiest(g);
    expect(w).toHaveLength(3);
    expect(w.map((r) => r.box[0])).toEqual(
      [...w.map((r) => r.box[0])].sort((a, b) => a - b),
    );
    expect(w.some((r) => r.id === "plains")).toBe(true);
  });
  it("keeps one gust per area, strongest first", () => {
    const gs = topGusts([
      ob(-98, 38, 10, 270, 60, "A"),
      ob(-98.2, 38.1, 10, 270, 70, "B"),
      ob(-90, 40, 10, 270, 40, "C"),
      ob(-95, 35, 10, 270, null, "D"),
    ]);
    expect(gs.map((g) => g.name)).toEqual(["B", "C"]);
    expect(gs[0].mph).toBe(Math.round(70 * KT_MPH));
  });
});
