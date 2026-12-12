import { describe, expect, it } from "vitest";
import { linePath, geoPath } from "@/lib/map/geo";
import { pathPoints, toGeoJson } from "@/features/maps/geoWork";

const track = {
  type: "LineString" as const,
  coordinates: [
    [-97.6, 35.3],
    [-97.5, 35.32],
    [-97.41, 35.34],
    [-97.3, 35.36],
  ],
};

describe("geoWork: canvas paths back to longitude and latitude", () => {
  it("returns a tornado track within 150 m of where it began", () => {
    const [r] = pathPoints(linePath(track, 0.03, 2));
    expect(r.pts).toHaveLength(4);
    r.pts.forEach(([lon, lat], i) => {
      expect(Math.abs(lon - track.coordinates[i][0])).toBeLessThan(0.002);
      expect(Math.abs(lat - track.coordinates[i][1])).toBeLessThan(0.002);
    });
  });
  it("keeps a closed warning polygon as a closed ring", () => {
    const poly = {
      type: "Polygon" as const,
      coordinates: [
        [
          [-97.8, 35.1],
          [-97.2, 35.1],
          [-97.2, 35.6],
          [-97.8, 35.6],
          [-97.8, 35.1],
        ],
      ],
    };
    const d = geoPath(poly, 0.1);
    const out = toGeoJson({
      fills: [{ d, fill: "#f00", line: "#fff", lw: 1 }],
    });
    const ring = (
      out.fills.features[0].geometry.coordinates as number[][][][]
    )[0][0];
    expect(ring[0]).toEqual(ring[ring.length - 1]);
    expect(Math.abs(ring[0][0] - -97.8)).toBeLessThan(0.02);
  });
  it("splits a multi part track and keeps draw order", () => {
    const out = toGeoJson({
      lines: [
        { d: "M100 100L110 105M200 200L210 205", c: "#0f0", w: 2 },
        { d: "M300 300L310 305", c: "#00f", w: 3 },
      ],
    });
    expect(out.lines.features.map((f) => f.properties.c)).toEqual([
      "#0f0",
      "#00f",
    ]);
    expect(out.lines.features[0].geometry.coordinates).toHaveLength(2);
  });
  it("drops specks and empty paths", () => {
    const out = toGeoJson({
      lines: [{ d: "", c: "#fff", w: 1 }],
      picked: [{ d: "M1 1", c: "#fff" }],
    });
    expect(out.lines.features).toHaveLength(0);
    expect(out.pickLines.features).toHaveLength(0);
  });
});
