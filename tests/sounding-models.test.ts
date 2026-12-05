import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { MODELS } from "@/lib/soundings/models";
import { omProfiles, omUrl } from "@/lib/soundings/data";
import { analyze, type Level } from "@/lib/soundings/thermo";
import { heading, whatToExpect } from "@/lib/soundings/explain";

/** A column from the surface up, cooling `lapse` °C/km, dew point `spread` below. */
function column(
  t0: number,
  spread: number,
  lapse: number,
  opt: { warmNoseAt?: number; kt?: number } = {},
): Level[] {
  const L: Level[] = [];
  for (let p = 1000, z = 300, t = t0; p >= 100; p -= 25) {
    const nose = opt.warmNoseAt && Math.abs(p - opt.warmNoseAt) <= 50 ? 6 : 0;
    const tt = t + nose;
    L.push([p, Math.round(z), tt, tt - spread, 220, opt.kt ?? 10]);
    const dz = (287 * (t + 273.15) * Math.log(p / (p - 25))) / 9.81;
    z += dz;
    t -= (lapse * dz) / 1000;
  }
  return L;
}

describe("sounding models (Fix list #44 B2)", () => {
  it("drops the NAM and NAM 3 km and offers RRFS, ECMWF and the Canadian model", () => {
    const ids = MODELS.map((m) => m.id) as string[];
    expect(ids).not.toContain("NAM");
    expect(ids).not.toContain("NAM4KM");
    for (const id of ["RRFS", "ECMWF", "GEM", "HRRR", "RAP", "GFS"])
      expect(ids).toContain(id);
  });

  it("asks Open-Meteo for every pressure level and the surface", () => {
    const ec = MODELS.find((m) => m.id === "ECMWF");
    if (ec?.from !== "om") throw new Error("ECMWF should come from Open-Meteo");
    const u = omUrl(ec, 35.2, -97.4);
    expect(u).toContain("models=ecmwf_ifs025");
    expect(u).toContain("geopotential_height_500hPa");
    expect(u).toContain("surface_pressure");
    expect(u).toContain("temporal_resolution=hourly_3");
  });

  it("builds soundings that start at the ground and skip levels under it", () => {
    const h: Record<string, (number | null)[]> = {
      time: [1796450400],
      surface_pressure: [960],
      temperature_2m: [20],
      dew_point_2m: [15],
      wind_speed_10m: [10],
      wind_direction_10m: [180],
    };
    const PL = [
      1000, 975, 950, 925, 900, 850, 800, 700, 600, 500, 400, 300, 250, 200,
      150, 100,
    ];
    PL.forEach((p, i) => {
      h[`geopotential_height_${p}hPa`] = [100 + i * 900];
      h[`temperature_${p}hPa`] = [20 - i * 5];
      h[`dew_point_${p}hPa`] = [p === 975 ? null : 10 - i * 5];
      h[`wind_speed_${p}hPa`] = [20 + i * 3];
      h[`wind_direction_${p}hPa`] = [200];
    });
    const [s] = omProfiles(
      { latitude: 35.2, longitude: -97.4, elevation: 400, hourly: h },
      "2026-12-05T00:00:00Z",
    );
    expect(s.levels[0][0]).toBe(960);
    expect(s.levels[0][1]).toBe(400);
    expect(s.levels.slice(1).every((l) => l[0] < 960)).toBe(true);
    expect(s.fh).toBe(
      Math.round(
        (1796450400000 - Date.parse("2026-12-05T00:00:00Z")) / 3600000,
      ),
    );
  });
});

describe("what to expect", () => {
  it("calls out severe hazards in a hot, moist, sheared profile", () => {
    const L = column(32, 4, 8, { kt: 10 }).map(
      (l, i) =>
        [
          l[0],
          l[1],
          l[2],
          l[0] > 850 ? l[3] : l[2] - 20,
          150 + i * 4,
          10 + i * 2,
        ] as Level,
    );
    const e = whatToExpect(analyze(L)!);
    expect(e.items.map((i) => i.hazard)).toContain("storms");
    expect(e.items.map((i) => i.hazard)).toContain("hail");
    expect(e.headline).not.toMatch(/Quiet/);
    expect(e.motion).toMatch(/toward the/);
  });

  it("says quiet for a dry, stable column", () => {
    const e = whatToExpect(analyze(column(10, 25, 4))!);
    expect(e.items).toHaveLength(0);
    expect(e.headline).toMatch(/Quiet/);
  });

  it("finds freezing rain under a warm nose and snow in a cold column", () => {
    const ice = whatToExpect(analyze(column(-2, 1, 3, { warmNoseAt: 850 }))!);
    expect(ice.items.find((i) => i.hazard === "winter")?.text).toMatch(
      /freezing rain|sleet/,
    );
    const snow = whatToExpect(analyze(column(-4, 1, 5))!);
    expect(snow.items.find((i) => i.hazard === "winter")?.text).toMatch(/snow/);
  });

  it("turns a motion vector into a heading", () => {
    expect(heading({ u: 20, v: 20 })).toMatch(/northeast at 33 mph/);
    expect(heading({ u: 0, v: 1 })).toBe("nearly stationary");
  });
});
