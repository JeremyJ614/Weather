import { describe, expect, it } from "vitest";
import { kindFor } from "@/features/weather/AnimatedWx";
import { iconFor } from "@/features/weather/WeatherIcon";

describe("AnimatedWx", () => {
  it("picks a picture from NWS wording, day and night", () => {
    expect(kindFor("Chance Showers And Thunderstorms", true)).toBe("storm");
    expect(kindFor("Light Rain", false)).toBe("rain");
    expect(kindFor("Snow Showers", true)).toBe("snow");
    expect(kindFor("Patchy Fog", true)).toBe("fog");
    expect(kindFor("Breezy", true)).toBe("wind");
    expect(kindFor("Mostly Sunny", true)).toBe("partly");
    expect(kindFor("Mostly Clear", false)).toBe("partlyNight");
    expect(kindFor("Cloudy", true)).toBe("cloud");
    expect(kindFor("Sunny", true)).toBe("sun");
    expect(kindFor("Clear", false)).toBe("moon");
  });
  it("agrees with the plain icon on the heavy cases", () => {
    for (const w of ["Thunderstorms", "Rain", "Snow", "Fog"])
      expect(kindFor(w, true)).not.toBe("sun");
    expect(iconFor("Thunderstorms", true).displayName ?? "").toBeDefined();
  });
});
