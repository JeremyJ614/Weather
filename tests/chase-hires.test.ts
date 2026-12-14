import { describe, expect, it } from "vitest";
import {
  initiationAt,
  mergeModels,
  refine,
  shearToBoundary,
} from "@/lib/chase/hires";
import {
  chaseScore,
  initiation,
  stormMode,
  type Hour,
} from "@/lib/chase/score";

const time = ["2026-05-20T15:00", "2026-05-20T16:00", "2026-05-20T17:00"];
const vars = [
  "cape",
  "precipitation",
  "wind_speed_500hPa",
  "wind_direction_500hPa",
];

function reply(rain: number[], cape = [2000, 2500, 3000]) {
  return {
    time,
    cape_ncep_hrrr_conus: cape,
    cape_ncep_rrfs_conus: cape.map((c) => c + 400),
    cape_best_match: [1, 1, 1],
    precipitation_ncep_hrrr_conus: rain,
    precipitation_ncep_rrfs_conus: [0, 0, 0],
    wind_speed_500hPa_ncep_hrrr_conus: [25, 25, 25],
    wind_direction_500hPa_ncep_hrrr_conus: [270, 270, 270],
    wind_speed_500hPa_ncep_rrfs_conus: [25, 25, 25],
    wind_direction_500hPa_ncep_rrfs_conus: [250, 250, 250],
  };
}

describe("high resolution models (A13)", () => {
  it("averages HRRR and RRFS and ignores the blend when they answer", () => {
    const m = mergeModels(reply([0, 0, 0]) as never, vars);
    expect(m.hourly.cape[0]).toBe(2200);
    expect(m.used[0]).toEqual(["ncep_hrrr_conus", "ncep_rrfs_conus"]);
    expect(m.hourly.wind_direction_500hPa[0]).toBeCloseTo(260, 0);
    expect(m.agree[0]).toBeGreaterThan(70);
  });

  it("falls back to the blend where neither answers", () => {
    const blend = {
      time,
      cape_best_match: [900, 900, 900],
      precipitation_best_match: [0, 0, 0],
    } as never;
    const m = mergeModels(blend, ["cape", "precipitation"]);
    expect(m.hourly.cape[1]).toBe(900);
    expect(m.used[1]).toEqual([]);
    expect(m.agree[1]).toBeNull();
  });

  it("gives storms a better chance where the models rain and the cap is weak", () => {
    const wet = mergeModels(reply([3, 4, 2]) as never, vars);
    const dry = mergeModels(reply([0, 0, 0]) as never, vars);
    const air = { cin: -10, li: -6, cape: 2500, w700: 0.05 };
    const a = initiationAt([{ m: wet, shift: 0 }], 1, air)!;
    const b = initiationAt([{ m: dry, shift: 0 }], 1, air)!;
    const capped = initiationAt([{ m: dry, shift: 0 }], 1, {
      ...air,
      cin: -200,
    })!;
    expect(a.ci).toBeGreaterThan(b.ci);
    expect(b.ci).toBeGreaterThan(capped.ci);
    expect(a.cover).toBe(1);
    expect(b.cover).toBe(0);
  });

  it("refines around the best points without repeating any", () => {
    const pts = refine([{ lat: 36, lon: -98 }], [{ lat: 36, lon: -98 }]);
    expect(pts).toHaveLength(8);
    expect(new Set(pts.map((p) => `${p.lat},${p.lon}`)).size).toBe(8);
  });

  it("scores storm formation and spacing into the chase", () => {
    const h = {
      cape: 2500,
      cin: -20,
      li: -6,
      temp: 85,
      dew: 66,
      shear: 45,
      srh: 250,
      stp: 2,
      swti: 70,
      pop: 40,
      lowCloud: 20,
      motionMph: 30,
      motionTo: 60,
      freezingFt: 12000,
      time: "",
    } as Hour;
    const spc = { cat: 4, torn: 10, hail: 30, wind: 15 };
    const none = chaseScore(h, spc, 4);
    expect(chaseScore({ ...h, ci: 10, cover: 0 }, spc, 4)).toBeLessThan(none);
    expect(initiation({ ...h, ci: 70, cover: 0.2 })).toBeGreaterThan(0);
    expect(stormMode({ ...h, ci: 80, cover: 0.8 }).mode).toBe(
      "Supercells growing into lines",
    );
    expect(stormMode({ ...h, ci: 80, cover: 0.2 }).mode).toBe(
      "Discrete supercells",
    );
  });
});

describe("storm mode against boundaries (A13, z12 05)", () => {
  // A dry line running north to south: dew points fall toward the west.
  const pts = [-30, 0, 30].flatMap((x) =>
    [-30, 0, 30].map((y) => ({ x, y, dew: 18 + x * 0.12 })),
  );
  it("reads shear along and across a boundary", () => {
    expect(shearToBoundary(pts, [0, 20])).toBe(0);
    expect(shearToBoundary(pts, [20, 0])).toBe(90);
  });
  it("finds no boundary in flat dew points", () => {
    expect(
      shearToBoundary(
        pts.map((p) => ({ ...p, dew: 18 })),
        [20, 0],
      ),
    ).toBeNull();
  });
  it("turns shear along a boundary into lines", () => {
    const h = {
      cape: 2500,
      cin: -20,
      li: -6,
      temp: 85,
      dew: 66,
      shear: 45,
      srh: 250,
      stp: 2,
      swti: 70,
      pop: 40,
      lowCloud: 20,
      motionMph: 30,
      motionTo: 60,
      freezingFt: 12000,
      time: "",
    } as Hour;
    expect(stormMode({ ...h, boundary: 10 }).mode).toMatch(/^Lines/);
    expect(stormMode({ ...h, boundary: 80 }).mode).toBe("Discrete supercells");
    expect(initiation({ ...h, boundary: 10 })).toBeLessThan(
      initiation({ ...h, boundary: 80 }),
    );
  });
});
