import { describe, expect, it } from "vitest";
import {
  CITIES,
  cityBySlug,
  milesToTrack,
  nearbyCities,
  stateBySlug,
  stateSlug,
} from "@/lib/geo/cities";

describe("city pages data", () => {
  it("has 1,000 unique slugs, most populous first", () => {
    expect(CITIES).toHaveLength(1000);
    expect(new Set(CITIES.map((c) => c.slug)).size).toBe(1000);
    expect(CITIES[0].slug).toBe("new-york-ny");
    expect(cityBySlug("oklahoma-city-ok")?.st).toBe("OK");
  });
  it("maps states both ways", () => {
    expect(stateSlug("NC")).toBe("north-carolina");
    expect(stateBySlug("north-carolina")).toBe("NC");
  });
  it("measures distance to a track", () => {
    // A track passing one degree of latitude east of the point: about 69 miles * cos(lat) away.
    const d = milesToTrack(35, -97, [-96, 34], [-96, 36]);
    expect(d).toBeGreaterThan(55);
    expect(d).toBeLessThan(58);
    expect(milesToTrack(35, -97, [-97.1, 35], [-96.9, 35])).toBeLessThan(0.01);
  });
  it("finds neighbours", () => {
    const okc = cityBySlug("oklahoma-city-ok")!;
    expect(nearbyCities(okc, 6).map((n) => n.x.slug)).toContain("norman-ok");
  });
});
