import { describe, expect, it } from "vitest";
import { ALL_BOX, daylightWindow, topTowns } from "@/lib/lakefx/core";

describe("lake effect from space", () => {
  it("uses today's daylight once it has begun and yesterday's before", () => {
    const at = (iso: string) => daylightWindow(Date.parse(iso));
    const late = at("2026-12-15T23:00:00Z");
    expect(new Date(late.end).toISOString()).toBe("2026-12-15T21:00:00.000Z");
    const early = at("2026-12-15T09:00:00Z");
    expect(new Date(early.end).toISOString()).toBe("2026-12-14T21:00:00.000Z");
    const noon = at("2026-12-15T18:40:00Z");
    expect(new Date(noon.end).toISOString()).toBe("2026-12-14T21:00:00.000Z");
    const mid = at("2026-12-15T19:40:00Z");
    expect(new Date(mid.end).toISOString()).toBe("2026-12-15T19:10:00.000Z");
    expect(mid.end - mid.start).toBe(3.5 * 3600_000);
  });

  it("keeps each town's biggest snow report inside the lakes, most first", () => {
    const t = topTowns(
      [
        {
          city: "Redfield",
          st: "NY",
          lat: 43.6,
          lon: -75.8,
          magf: 20,
          typetext: "SNOW",
        },
        {
          city: "Redfield",
          st: "NY",
          lat: 43.6,
          lon: -75.8,
          magf: 31,
          typetext: "SNOW",
        },
        {
          city: "Buffalo",
          st: "NY",
          lat: 42.9,
          lon: -78.8,
          magf: 12,
          typetext: "SNOW",
        },
        {
          city: "Denver",
          st: "CO",
          lat: 39.7,
          lon: -105,
          magf: 40,
          typetext: "SNOW",
        },
        {
          city: "Erie",
          st: "PA",
          lat: 42.1,
          lon: -80.1,
          magf: 2,
          typetext: "RAIN",
        },
      ],
      ALL_BOX,
    );
    expect(t.map((x) => [x.name, x.inch])).toEqual([
      ["Redfield", 31],
      ["Buffalo", 12],
    ]);
  });
});
