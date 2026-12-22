import { describe, expect, it } from "vitest";
import { linePath, geoPath } from "@/lib/map/geo";
import { pathPoints, toGeoJson } from "@/features/maps/geoWork";
import { boxBounds } from "@/features/maps/quick";
import { flatten } from "@/features/maps/svgGeo";
import { lobeAt, project, unprojectIn } from "@/lib/map/usAlbers";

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

describe("shapes and frames that pass under the Alaska and Hawaii insets (bug 466)", () => {
  // A rain area from Texas out over Mexico and the Pacific, the way WPC draws them.
  const rain = {
    type: "Polygon" as const,
    coordinates: [
      [
        [-98, 33],
        [-98, 24],
        [-108, 22],
        [-114, 23],
        [-119, 26],
        [-118, 33],
        [-98, 33],
      ],
    ],
  };
  it("reads the whole ring back in the lower 48, with no point thrown to Alaska", () => {
    const d = geoPath(rain, 0.1);
    const under = flatten(d)[0].pts.filter(([x, y]) => lobeAt(x, y));
    expect(under.length).toBeGreaterThan(0);
    const [r] = pathPoints(d);
    r.pts.forEach(([lon, lat], i) => {
      expect(lon).toBeCloseTo(rain.coordinates[0][i][0], 0);
      expect(lat).toBeCloseTo(rain.coordinates[0][i][1], 0);
    });
  });
  it("still reads Alaska and Hawaii in their insets", () => {
    const big = [
      [-155.8, 19.2],
      [-155, 19.3],
      [-155.1, 20],
      [-155.9, 20.2],
      [-155.8, 19.2],
    ];
    const [r] = pathPoints(
      geoPath({ type: "Polygon", coordinates: [big] }, 0.1),
    );
    r.pts.forEach(([lon], i) => expect(lon).toBeCloseTo(big[i][0], 0));
  });
  it("leaves out a lower-48 ring that lies wholly under an inset", () => {
    // A small square in the middle of the Hawaii inset, as lower-48 longitude and latitude.
    const at: number[][] = [];
    for (let x = 0; x < 975; x += 5)
      for (let y = 0; y < 610; y += 5) if (lobeAt(x, y) === 2) at.push([x, y]);
    const mid = [0, 1].map((k) => at.reduce((t, p) => t + p[k], 0) / at.length);
    const off = [
      [-9, -9],
      [9, -9],
      [9, 9],
      [-9, 9],
      [-9, -9],
    ].map(([dx, dy]) => {
      const p = unprojectIn(0, mid[0] + dx, mid[1] + dy);
      return [p.lon, p.lat];
    });
    const pts = off.map(([lon, lat]) => project(lon, lat));
    expect(pts.every((p) => lobeAt(p.x, p.y))).toBe(true);
    expect(geoPath({ type: "Polygon", coordinates: [off] }, 0.1)).toBe("");
  });
  it("frames Texas on Texas, though a corner sits over the Hawaii inset", () => {
    const c = project(-99, 31.5);
    const [[w, south], [e, n]] = boxBounds({
      x: c.x - 220,
      y: c.y - 138,
      w: 440,
    });
    expect(w).toBeGreaterThan(-114);
    expect(e).toBeLessThan(-84);
    expect(south).toBeGreaterThan(20);
    expect(n).toBeLessThan(43);
  });
});
