// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { READER } from "@/features/offline/reader";
import { SNAP_KEY, summarize } from "@/features/offline/snapshot";
import type { WeatherBundle } from "@/lib/weather/types";

const run = () => {
  document.body.innerHTML = '<div id="snap"></div>';
  new Function(READER)();
  return document.getElementById("snap")!;
};

describe("offline page saved copy", () => {
  beforeEach(() => localStorage.clear());

  it("says plainly when nothing is saved", () => {
    expect(run().textContent).toContain("Nothing has been saved");
  });

  it("shows the forecast and alerts with how old they are", () => {
    const now = Date.now();
    localStorage.setItem(
      SNAP_KEY,
      JSON.stringify({
        v: 1,
        place: {
          label: "Norman, OK",
          lat: 35.2,
          lon: -97.4,
          tz: "America/Chicago",
        },
        weather: {
          at: now - 23 * 60_000,
          hours: [
            {
              t: new Date(now).toISOString(),
              temp: 71.4,
              pop: 40,
              short: "Showers",
            },
          ],
          days: [{ name: "Tonight", temp: 58, pop: 60, short: "Rain likely" }],
        },
        alerts: {
          at: now - 4 * 60_000,
          list: [
            {
              event: "Flood Watch",
              headline: "Flood Watch until 9 PM",
              severity: "Moderate",
              expires: null,
            },
          ],
        },
      }),
    );
    const text = run().textContent!;
    expect(text).toContain("Last seen for Norman, OK");
    expect(text).toContain("Forecast, saved 23 minutes ago");
    expect(text).toContain("Alerts, saved 4 minutes ago");
    expect(text).toContain("Flood Watch until 9 PM");
    expect(text).toContain("71°");
    expect(text).toContain("Tonight: 58° · Rain likely · 60% rain");
    expect(text).toContain("may have ended or changed");
  });

  it("writes saved text as text, never as markup", () => {
    localStorage.setItem(
      SNAP_KEY,
      JSON.stringify({
        v: 1,
        place: {
          label: "<img src=x onerror=alert(1)>",
          lat: 1,
          lon: 1,
          tz: "",
        },
        alerts: { at: Date.now(), list: [] },
      }),
    );
    const box = run();
    expect(box.querySelector("img")).toBeNull();
    expect(box.textContent).toContain("<img src=x");
  });

  it("cuts a forecast bundle down to a short summary", () => {
    const hour = (i: number) => ({
      start: new Date(Date.now() + i * 3600_000).toISOString(),
      isDay: true,
      temp: 60 + i,
      pop: 10,
      wind: "5 mph",
      short: "Clear",
      dewF: 50,
      rh: 60,
    });
    const w = {
      place: {
        label: "X",
        lat: 1,
        lon: 1,
        office: "OUN",
        timeZone: "America/Chicago",
        radar: "KTLX",
      },
      daily: Array.from({ length: 14 }, (_, i) => ({
        name: `P${i}`,
        start: "",
        isDay: true,
        temp: 70,
        pop: null,
        wind: "",
        short: "Sunny",
        detail: "long text",
      })),
      hourly: Array.from({ length: 156 }, (_, i) => hour(i - 3)),
      updated: "",
    } as WeatherBundle;
    const s = summarize(w);
    expect(s.hours).toHaveLength(8);
    expect(s.days).toHaveLength(4);
    expect(JSON.stringify(s).length).toBeLessThan(1500);
  });
});
