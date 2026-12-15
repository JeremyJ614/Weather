import { describe, expect, it } from "vitest";
import { forYou } from "@/features/forecast/forYou";
import type { Brief } from "@/lib/brief/compose";
import type { Hour } from "@/lib/weather/types";

const hour = (
  i: number,
  temp: number,
  short = "Sunny",
  wind = "5 mph",
): Hour => ({
  start: new Date(Date.UTC(2026, 11, 15, i)).toISOString(),
  isDay: true,
  temp,
  pop: 0,
  wind,
  short,
  dewF: null,
  rh: null,
});
const brief = (over: Partial<Brief> = {}): Brief => ({
  place: "Norman, OK",
  timeZone: "America/Chicago",
  date: "2026-12-15",
  today: { name: "Today", short: "Sunny", detail: "", high: 72, low: 50 },
  tomorrow: { short: "Sunny", high: 70, low: 48 },
  rain: { startsAt: null, peakPop: 0 },
  spc: null,
  aqi: 30,
  alerts: [],
  ...over,
});
const win = (a: string, z: string) => `${a} to ${z}`;

describe("forYou", () => {
  it("calls a nice day a nice day", () => {
    const r = forYou(
      brief(),
      Array.from({ length: 24 }, (_, i) => hour(i, 70)),
      win,
    );
    expect(r.map((p) => p.kind)).toEqual(["nice"]);
  });
  it("puts a warning first and caps at three", () => {
    const r = forYou(
      brief({
        alerts: [{ event: "Tornado Warning", headline: "", ends: null }],
        spc: "ENH",
        rain: { startsAt: hour(3, 60).start, peakPop: 80 },
        aqi: 160,
      }),
      Array.from({ length: 24 }, (_, i) =>
        hour(i, 60, i > 4 ? "Thunderstorms" : "Cloudy", "35 mph"),
      ),
      win,
    );
    expect(r).toHaveLength(3);
    expect(r[0]!.kind).toBe("alert");
    expect(r[1]!.kind).toBe("severe");
  });
  it("flags a hard freeze", () => {
    const r = forYou(
      brief({
        today: { name: "Today", short: "Clear", detail: "", high: 38, low: 18 },
      }),
      Array.from({ length: 24 }, (_, i) => hour(i, 20 + i)),
      win,
    );
    expect(r[0]!.kind).toBe("freeze");
  });
});
