import { describe, expect, it } from "vitest";
import {
  CONUS,
  boxBounds,
  camFor,
  camPlace,
  landOf,
  listGeo,
  quickSvg,
} from "@/features/maps/quick";
import { project } from "@/lib/map/usAlbers";

const paper = { sea: "#111", land: "#222", state: "#333", coast: "#444" };
const dallas = project(-96.8, 32.8);
const tulsa = project(-95.99, 36.15);
const track = `M${dallas.x.toFixed(2)} ${dallas.y.toFixed(2)}L${tulsa.x.toFixed(2)} ${tulsa.y.toFixed(2)}`;

describe("the national map's first drawing", () => {
  it("frames the lower 48 the way the real map does", () => {
    const c = camFor(CONUS, 380, 238, 4);
    const nw = camPlace(c, 4, 119);
    const se = camPlace(c, 376, 119);
    expect(nw.lon).toBeCloseTo(CONUS[0][0], 3);
    expect(se.lon).toBeCloseTo(CONUS[1][0], 3);
    expect(camPlace(c, 190, 119).lat).toBeGreaterThan(36);
  });

  it("fits a part of the canvas, whatever the map's shape", () => {
    const b = boxBounds({ x: 400, y: 250, w: 300 });
    for (const [w, h] of [
      [400, 250],
      [400, 400],
    ]) {
      const c = camFor(b, w, h);
      const at = (p: { lon: number; lat: number }) => project(p.lon, p.lat);
      const mid = at(camPlace(c, w / 2, h / 2));
      expect(Math.abs(mid.x - 550)).toBeLessThan(8);
      expect(Math.abs(mid.y - 344)).toBeLessThan(12);
    }
  });

  it("draws one stroke per color and weight, strongest last", () => {
    const items = listGeo({
      lines: [
        { d: track, c: "#aaa", w: 1.6 },
        { d: track, c: "#aaa", w: 1.6 },
        { d: track, c: "#f00", w: 3 },
      ],
    });
    const main = items.filter((i) => i.t === "line" && i.o === 1);
    expect(main).toHaveLength(2);
    expect(main[1]).toMatchObject({ c: "#f00" });
  });

  it("writes the same drawing as an SVG, each shape once", () => {
    const land = landOf({
      nation: `${track}L500 300Z`,
      states: [{ d: track }],
    });
    const svg = quickSvg(
      camFor(CONUS, 975, 610, 10),
      paper,
      land,
      listGeo({ lines: [{ d: track, c: "#ff0000", w: 3 }] }),
    );
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg.match(/<path /g)).toHaveLength(3);
    expect(svg).toContain('stroke="#ff0000"');
    expect(svg).not.toMatch(/NaN|undefined/);
  });
});
