import { describe, expect, it } from "vitest";
import {
  alertLines,
  answers,
  briefOf,
  countdown,
  moodOf,
  skyWord,
  span,
  when,
  clockIn,
} from "@/features/answer/answer";
import { KINDS } from "@/features/weather/kinds";
import type { Hour, WeatherBundle } from "@/lib/weather/types";

const tz = "America/New_York";
// Friday, 2 PM in New York.
const now = Date.parse("2027-01-15T19:10:00Z");
const hours = (f: (i: number) => Partial<Hour>): Hour[] =>
  Array.from({ length: 30 }, (_, i) => ({
    start: new Date(
      Date.parse("2027-01-15T19:00:00Z") + i * 3.6e6,
    ).toISOString(),
    isDay: i < 3 || i > 17,
    temp: 45,
    pop: 0,
    wind: "5 mph",
    short: "Mostly Cloudy",
    dewF: 30,
    rh: 60,
    ...f(i),
  }));
const day = (start: string, isDay: boolean, temp: number) => ({
  name: isDay ? "Today" : "Tonight",
  start,
  isDay,
  temp,
  pop: null,
  wind: "5 mph",
  short: "Mostly Cloudy",
  detail: "",
});
const read = (
  hourly: Hour[],
  more: Partial<Parameters<typeof briefOf>[2]> = {},
  temps = [48, 38, 50],
) => {
  const w: WeatherBundle = {
    place: {
      label: "Here",
      lat: 40,
      lon: -75,
      office: "PHI",
      timeZone: tz,
      radar: "KDIX",
    },
    daily: [
      day("2027-01-15T06:00:00-05:00", true, temps[0]),
      day("2027-01-15T18:00:00-05:00", false, temps[1]),
      day("2027-01-16T06:00:00-05:00", true, temps[2]),
    ],
    hourly,
    updated: "",
  };
  return answers(
    briefOf(w, now, { alerts: [], spc: null, aqi: null, ...more }),
    hourly,
    now,
    "us",
  );
};

describe("the giant answer", () => {
  it("says what matters first, with its time", () => {
    const [a] = read(
      hours((i) => (i >= 7 && i < 12 ? { short: "Snow Likely", pop: 70 } : {})),
    );
    expect([a.lines, a.mood]).toEqual([["SNOW", "BY 9 PM"], "snow"]);
    expect(countdown(a, now)).toBe("Starts in 6 h 50 min");
  });
  it("counts down to the end once it has started", () => {
    const [a] = read(hours((i) => (i < 5 ? { short: "Rain", pop: 90 } : {})));
    expect(a.lines).toEqual(["RAIN", "UNTIL 7 PM"]);
    expect(countdown(a, now)).toBe("Ends in 4 h 50 min");
  });
  it("puts a warning above everything, with advice that fits it", () => {
    const [a] = read(
      hours(() => ({ short: "Snow", pop: 90 })),
      {
        alerts: [
          {
            event: "Lake Effect Snow Warning",
            headline: "",
            ends: "2027-01-16T12:00:00Z",
          },
        ],
      },
    );
    expect(a.lines).toEqual(["LAKE EFFECT", "SNOW", "WARNING"]);
    expect(a.why).toBe("In effect until 7 AM, Saturday.");
    expect(a.todo).toMatch(/roads/);
  });
  it("is honest about a quiet day", () => {
    const list = read(hours(() => ({})));
    expect(list.map((a) => a.id)).toEqual(["cold"]);
    expect(
      read(
        hours(() => ({})),
        {},
        [55, 47, 57],
      )[0].lines,
    ).toEqual(["QUIET", "45° AND CLOUDY"]);
  });
  it("breaks an alert's name where it reads well", () => {
    expect(alertLines("Tornado Warning")).toEqual(["TORNADO", "WARNING"]);
    expect(alertLines("Winter Storm Watch")).toEqual(["WINTER STORM", "WATCH"]);
    expect(alertLines("Severe Thunderstorm Warning")).toEqual([
      "SEVERE",
      "THUNDERSTORM",
      "WARNING",
    ]);
  });
  it("speaks of midnight, noon and tomorrow", () => {
    const c = clockIn(tz);
    const at = (h: number) => ({
      from: now - 600_000 + h * 3.6e6,
      to: 0,
      open: false,
    });
    expect(when(at(10), now, c)).toBe("by midnight");
    expect(when(at(12), now, c)).toBe("by 2 AM");
    expect(when(at(22), now, c)).toBe("tomorrow noon");
    expect(when({ from: now, to: 0, open: true }, now, c)).toBe(
      "through tomorrow",
    );
  });
  it("lets a short lull through but not a long one", () => {
    const wet = (i: number) => i === 2 || i === 4 || i === 12;
    const s = span(
      hours((i) => (wet(i) ? { short: "Rain" } : {})),
      (h) => h.short === "Rain",
    )!;
    expect((s.to - s.from) / 3.6e6).toBe(3);
  });
  it("has words and a look for every kind of weather", () => {
    for (const k of KINDS) {
      expect(skyWord(k)).toMatch(/^[a-z ]+$/);
      expect(moodOf(k)).toBeTruthy();
    }
    expect(moodOf("clear-night")).toBe("night");
    expect(moodOf("chance-snow-night")).toBe("snow");
  });
});
