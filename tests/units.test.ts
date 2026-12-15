import { describe, expect, it } from "vitest";
import {
  convertText,
  fmtDistance,
  fmtPressure,
  fmtRain,
  fmtTemp,
  fmtWind,
  unitsFor,
} from "@/lib/units";

describe("units", () => {
  it("converts temperature and wind", () => {
    expect(fmtTemp(32, "metric")).toBe("0°");
    expect(fmtTemp(75, "metric")).toBe("24°");
    expect(fmtTemp(75, "us")).toBe("75°");
    expect(fmtTemp(null, "us")).toBe("–");
    expect(fmtWind(10, "metric")).toBe("16 km/h");
    expect(fmtWind(10, "us")).toBe("10 mph");
  });
  it("converts rain, distance and pressure", () => {
    expect(fmtRain(0.5, "metric")).toBe("13 mm");
    expect(fmtRain(0.1, "metric")).toBe("2.5 mm");
    expect(fmtRain(0.5, "us")).toBe("0.5 in");
    expect(fmtDistance(10, "metric")).toBe("16 km");
    expect(fmtPressure(29.92, "metric")).toBe("1013 hPa");
  });
  it("rewrites forecast sentences", () => {
    const t =
      "Sunny, with a high near 75. Wind 5 to 10 mph, gusts as high as 20 mph. Snow of 2 to 4 inches. Low around 32.";
    expect(convertText(t, "us")).toBe(t);
    const m = convertText(t, "metric");
    expect(m).toContain("high near 24");
    expect(m).toContain("8 to 16 km/h");
    expect(m).toContain("32 km/h");
    expect(m).toContain("51 to 102 mm");
    expect(m).toContain("Low around 0");
    expect(m).not.toMatch(/mph|inches/);
  });
  it("leaves percentages alone", () => {
    expect(convertText("Chance of precipitation is near 40%.", "metric")).toBe(
      "Chance of precipitation is near 40%.",
    );
  });
  it("picks a default from the browser language", () => {
    expect(unitsFor("en-US")).toBe("us");
    expect(unitsFor("en")).toBe("us");
    expect(unitsFor("en-GB")).toBe("metric");
    expect(unitsFor("fr-CA")).toBe("metric");
    expect(unitsFor(undefined)).toBe("us");
  });
});
