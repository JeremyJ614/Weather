import { describe, expect, it } from "vitest";
import { herText, skyOf, weekOf, type HerCard } from "@/lib/brief/her";
import type { Period } from "@/lib/weather/types";

const per = (
  start: string,
  isDay: boolean,
  temp: number,
  pop: number,
  short: string,
): Period => ({
  name: "",
  start,
  isDay,
  temp,
  pop,
  wind: "",
  short,
  detail: "",
});

describe("her daily brief", () => {
  it("folds day and night periods into days with storm chances", () => {
    const w = weekOf([
      per(
        "2026-12-21T06:00:00-05:00",
        true,
        66,
        70,
        "Showers And Thunderstorms Likely",
      ),
      per("2026-12-21T18:00:00-05:00", false, 47, 40, "Chance Rain Showers"),
      per("2026-12-22T06:00:00-05:00", true, 50, 10, "Mostly Sunny"),
    ]);
    expect(w[0]).toMatchObject({
      name: "Mon",
      hi: 66,
      lo: 47,
      rain: 70,
      storm: 70,
      sky: "storm",
    });
    expect(w[1]).toMatchObject({
      name: "Tue",
      hi: 50,
      rain: 10,
      storm: 0,
      sky: "sun",
    });
    expect(skyOf("Light Snow Likely")).toBe("snow");
  });
  it("writes the text with today's chances and the week", () => {
    const d: HerCard = {
      name: "Andrea",
      place: "Huntsville, OH",
      date: "2026-12-21",
      timeZone: "America/New_York",
      today: {
        name: "Today",
        hi: 66,
        lo: 47,
        rain: 70,
        storm: 45,
        sky: "storm",
        short: "Thunderstorms Likely",
      },
      hours: [],
      week: [
        {
          name: "Mon",
          hi: 66,
          lo: 47,
          rain: 70,
          storm: 45,
          sky: "storm",
          short: "",
        },
        {
          name: "Tue",
          hi: 50,
          lo: 33,
          rain: 10,
          storm: 0,
          sky: "sun",
          short: "",
        },
      ],
      spc: {
        cat: "ENH",
        torn: 10,
        hail: 30,
        wind: 30,
        sigTorn: true,
        sigHail: false,
      },
    };
    const t = herText(d, "Jay");
    expect(t).toContain(
      "Good morning, Andrea! Here's your weather for Huntsville, OH:",
    );
    expect(t).toContain(
      "🌪️ Tornado 10% (strong tornadoes possible) · 🧊 Hail 30%",
    );
    expect(t).toContain("Enhanced severe risk (3 of 5)");
    expect(t).toContain("Tue: 50°/33° · rain 10%");
    expect(t.endsWith("Love you! ❤️ Jay")).toBe(true);
  });
});

describe("her week icons", () => {
  it("a likely-wet night turns a sunny day's icon to rain", () => {
    const w = weekOf([
      per("2026-12-22T06:00:00-05:00", true, 56, 10, "Sunny"),
      per("2026-12-22T18:00:00-05:00", false, 47, 69, "Rain Likely"),
    ]);
    expect(w[0].sky).toBe("rain");
  });
});
