import { describe, expect, it } from "vitest";
import { KINDS, kindFor } from "@/features/weather/WeatherIcon";

describe("moving weather icons", () => {
  it("reads NWS wording", () => {
    expect(kindFor("Partly Cloudy", false)).toBe("partly-night");
    expect(kindFor("Partly Sunny", true)).toBe("partly-day");
    expect(kindFor("Mostly Cloudy", true)).toBe("mostly-cloudy-day");
    expect(kindFor("Cloudy", true)).toBe("cloudy");
    expect(kindFor("Chance Showers And Thunderstorms", true)).toBe(
      "tstorm-day",
    );
    expect(kindFor("Showers And Thunderstorms", false)).toBe("tstorm");
    expect(kindFor("Severe Thunderstorms", true)).toBe("severe");
    expect(kindFor("Rain And Snow Likely", true)).toBe("mix");
    expect(kindFor("Freezing Rain", true)).toBe("freezing-rain");
    expect(kindFor("Slight Chance Snow Showers", false)).toBe(
      "chance-snow-night",
    );
    expect(kindFor("Patchy Fog", true)).toBe("fog");
    expect(kindFor("Areas Of Smoke", true)).toBe("smoke");
    expect(kindFor("Breezy", true)).toBe("wind");
    expect(kindFor("Mostly Clear", false)).toBe("mostly-clear");
    expect(kindFor("Sunny", true)).toBe("clear-day");
    expect(kindFor("Clear", false)).toBe("clear-night");
  });
  it("has at least 30 scenes", () => {
    expect(KINDS.length).toBeGreaterThanOrEqual(30);
  });
});
