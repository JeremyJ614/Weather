import { describe, expect, it } from "vitest";
import {
  gdd,
  gddSeason,
  CROPS,
  frostNights,
  parseFarm,
  sprayHour,
  sprayWindows,
  waterBalance,
  wetness,
  workDays,
  type MeteoAnswer,
} from "@/lib/farm/farm";

/** Two days of hours and three days, built from simple rules. */
function answer(
  o: {
    temp?: (h: number) => number;
    wind?: number;
    temp80?: (h: number) => number;
    rain?: (h: number) => number;
    m?: number;
    soil?: number;
  } = {},
): MeteoAnswer {
  const time: string[] = [];
  for (const d of ["2026-05-01", "2026-05-02", "2026-05-03"])
    for (let h = 0; h < 24; h++)
      time.push(`${d}T${String(h).padStart(2, "0")}:00`);
  const fill = (f: (i: number) => number) => time.map((_, i) => f(i));
  return {
    utc_offset_seconds: 0,
    hourly: {
      time,
      temperature_2m: fill((i) => o.temp?.(i) ?? 60),
      temperature_80m: fill((i) => o.temp80?.(i) ?? (o.temp?.(i) ?? 60) - 2),
      relative_humidity_2m: fill(() => 60),
      wind_speed_10m: fill(() => o.wind ?? 6),
      wind_gusts_10m: fill(() => (o.wind ?? 6) + 4),
      precipitation_probability: fill(() => 0),
      precipitation: fill((i) => o.rain?.(i) ?? 0),
      cloud_cover: fill(() => 10),
      soil_temperature_6cm: fill(() => o.soil ?? 55),
      soil_moisture_0_to_1cm: fill(() => o.m ?? 0.25),
      soil_moisture_1_to_3cm: fill(() => o.m ?? 0.25),
      soil_moisture_3_to_9cm: fill(() => o.m ?? 0.25),
    },
    daily: {
      time: ["2026-05-01", "2026-05-02", "2026-05-03"],
      temperature_2m_max: [70, 80, 90],
      temperature_2m_min: [40, 55, 60],
      precipitation_sum: [0, 0.1, 0],
      et0_fao_evapotranspiration: [0.2, 0.2, 0.2],
    },
  };
}
const NOW = Date.parse("2026-05-01T00:00:00Z");

describe("growing degree days", () => {
  it("lifts lows to the base and holds highs under the cap", () => {
    expect(gdd(70, 40, 50, 86)).toBe(10);
    expect(gdd(95, 70, 50, 86)).toBe(28);
    expect(gdd(45, 30, 50, 86)).toBe(0);
  });
  it("adds up from the start date", () => {
    const rows = gddSeason(
      [
        { date: "2026-04-30", max: 80, min: 60 },
        { date: "2026-05-01", max: 80, min: 60 },
        { date: "2026-05-02", max: 70, min: 50 },
      ],
      CROPS[0],
      "2026-05-01",
    );
    expect(rows.map((r) => r.total)).toEqual([20, 30]);
  });
});

describe("farm forecast", () => {
  it("parses and finds the current hour", () => {
    const f = parseFarm(answer(), NOW + 5 * 3600_000)!;
    expect(f.hours).toHaveLength(72);
    expect(f.nowIdx).toBe(5);
    expect(f.today).toBe("2026-05-01");
  });
  it("rates frost nights from the overnight low", () => {
    const f = parseFarm(answer({ temp: (i) => (i % 24 < 9 ? 27 : 50) }), NOW)!;
    expect(frostNights(f)[0].level).toBe("hard");
    const mild = parseFarm(
      answer({ temp: (i) => (i % 24 < 9 ? 34 : 50) }),
      NOW,
    )!;
    expect(frostNights(mild)[0].level).toBe("frost");
  });
  it("holds spraying in an inversion, wind or rain", () => {
    expect(sprayHour(parseFarm(answer(), NOW)!.hours, 3).rate).toBe("good");
    expect(
      sprayHour(parseFarm(answer({ temp80: () => 64, wind: 2 }), NOW)!.hours, 3)
        .rate,
    ).toBe("no");
    expect(sprayHour(parseFarm(answer({ wind: 18 }), NOW)!.hours, 3).rate).toBe(
      "no",
    );
    expect(
      sprayHour(
        parseFarm(answer({ rain: (i) => (i === 5 ? 0.1 : 0) }), NOW)!.hours,
        3,
      ).rate,
    ).toBe("no");
  });
  it("finds windows of good hours", () => {
    const w = sprayWindows(parseFarm(answer(), NOW)!);
    expect(w).toHaveLength(1);
    expect(w[0].n).toBe(72);
  });
  it("calls fields wet, frozen or workable", () => {
    expect(workDays(parseFarm(answer(), NOW)!)[0].work).toBe("workable");
    expect(workDays(parseFarm(answer({ m: 0.45 }), NOW)!)[0].work).toBe(
      "too-wet",
    );
    expect(workDays(parseFarm(answer({ soil: 28 }), NOW)!)[0].work).toBe(
      "frozen",
    );
  });
  it("describes moisture and the water balance", () => {
    expect(wetness(0.1)).toBe("very-dry");
    expect(wetness(0.25)).toBe("good");
    expect(wetness(0.45)).toBe("saturated");
    const b = waterBalance(parseFarm(answer(), NOW)!);
    expect(b.ahead.rain).toBeCloseTo(0.1);
    expect(b.ahead.use).toBeCloseTo(0.6);
  });
});
