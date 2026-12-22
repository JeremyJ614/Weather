import { describe, expect, it } from "vitest";
import { coords, eventView } from "@/features/share/eventCard";
import type { EarthEvent } from "@/lib/earth/watch";

const ev = (x: Partial<EarthEvent>): EarthEvent => ({
  id: "x",
  kind: "quake",
  title: "X",
  place: "",
  lat: 10,
  lon: 20,
  level: 2,
  story: "",
  stats: [],
  started: null,
  updated: null,
  source: { name: "USGS", url: "https://example.com" },
  ...x,
});

describe("Earth Watch's picture of the open event (W9)", () => {
  it("looks straight at an event", () => {
    expect(eventView(ev({}))).toEqual({ center: [20, 10], zoom: 4 });
  });
  it("fits a storm's whole path, across the date line too", () => {
    const v = eventView(
      ev({
        kind: "cyclone",
        lat: -15,
        lon: 176,
        forecast: [
          [176, -15],
          [-176, -21],
          [-170, -30],
        ],
      }),
    );
    expect(v.center[0]).toBeCloseTo(-177);
    expect(v.center[1]).toBeCloseTo(-22.5);
    expect(v.zoom).toBeLessThan(4);
    expect(v.zoom).toBeGreaterThanOrEqual(2.4);
  });
  it("backs off to the whole ice cap for sea ice, not for an iceberg", () => {
    const cap = eventView(ev({ id: "ice-south", kind: "ice", lat: -72 }));
    expect(cap.center).toEqual([20, -72]);
    expect(cap.zoom).toBeLessThan(1);
    expect(eventView(ev({ id: "eonet-1", kind: "ice", lat: -60 })).zoom).toBe(
      4,
    );
  });
  it("writes a place the way a map does", () => {
    expect(coords(-10.3, -147)).toBe("10.3°S 147.0°W");
    expect(coords(44.03, 212.4)).toBe("44.0°N 147.6°W");
  });
});
