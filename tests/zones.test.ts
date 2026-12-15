import { describe, expect, it } from "vitest";
import { centroid, inZone, yourTime, zoneAt } from "@/lib/time/zones";

describe("time zones for storm products", () => {
  it("reads whole states", () => {
    expect(zoneAt(null, null, "OK")).toBe("America/Chicago");
    expect(zoneAt(null, null, "ny")).toBe("America/New_York");
    expect(zoneAt(null, null, "CO")).toBe("America/Denver");
    expect(zoneAt(null, null, "AZ")).toBe("America/Phoenix");
    expect(zoneAt(null, null, "CA")).toBe("America/Los_Angeles");
    expect(zoneAt(null, null, "HI")).toBe("Pacific/Honolulu");
  });
  it("settles states a zone line crosses by position", () => {
    expect(zoneAt(31.76, -106.49, "TX")).toBe("America/Denver"); // El Paso
    expect(zoneAt(29.76, -95.37, "TX")).toBe("America/Chicago"); // Houston
    expect(zoneAt(30.42, -87.22, "FL")).toBe("America/Chicago"); // Pensacola
    expect(zoneAt(25.76, -80.19, "FL")).toBe("America/New_York"); // Miami
    expect(zoneAt(38.9, -101.9, "KS")).toBe("America/Denver"); // Sharon Springs
    expect(zoneAt(36.16, -86.78, "TN")).toBe("America/Chicago"); // Nashville
    expect(zoneAt(35.96, -83.92, "TN")).toBe("America/New_York"); // Knoxville
    expect(zoneAt(41.6, -87.3, "IN")).toBe("America/Chicago"); // Gary
    expect(zoneAt(39.77, -86.16, "IN")).toBe("America/New_York"); // Indianapolis
    expect(zoneAt(46.9, -116.9, "ID")).toBe("America/Los_Angeles"); // Lewiston
    expect(zoneAt(43.6, -116.2, "ID")).toBe("America/Denver"); // Boise
  });
  it("falls back to a longitude band with no state", () => {
    expect(zoneAt(40, -75)).toBe("America/New_York");
    expect(zoneAt(40, -95)).toBe("America/Chicago");
    expect(zoneAt(40, -108)).toBe("America/Denver");
    expect(zoneAt(40, -120)).toBe("America/Los_Angeles");
    expect(zoneAt()).toBe("America/Chicago");
  });
  it("finds the middle of a polygon", () => {
    const c = centroid({
      type: "Polygon",
      coordinates: [
        [
          [-100, 30],
          [-98, 30],
          [-98, 32],
          [-100, 32],
        ],
      ],
    });
    expect(c).toEqual([-99, 31]);
  });
  it("writes a time with the zone's own name and the viewer's when it differs", () => {
    const iso = "2026-06-10T22:45:00Z";
    expect(inZone(iso, "America/Chicago", { weekday: true })).toEqual({
      text: "Wed, 5:45 PM",
      abbr: "CDT",
    });
    expect(yourTime(iso, "America/Chicago", "America/New_York")).toBe(
      "6:45 PM EDT",
    );
    expect(yourTime(iso, "America/Chicago", "America/Chicago")).toBe("");
    // Arizona does not change clocks, so in June it reads like Pacific time.
    expect(yourTime(iso, "America/Phoenix", "America/Los_Angeles")).toBe("");
    expect(inZone("nope", "America/Chicago")).toBeNull();
  });
});
