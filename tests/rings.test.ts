import { describe, expect, it } from "vitest";
import { ringsToPolygons } from "@/features/maps/rings";
import { toGeoJson } from "@/features/maps/geoWork";

const box = (x: number, y: number, w: number, back = false) => {
  const r = [
    [x, y],
    [x + w, y],
    [x + w, y + w],
    [x, y + w],
    [x, y],
  ];
  return back ? r.reverse() : r;
};

describe("ringsToPolygons", () => {
  it("cuts a ring drawn the other way round out of the one around it", () => {
    const p = ringsToPolygons([box(0, 0, 10), box(3, 3, 2, true)]);
    expect(p).toHaveLength(1);
    expect(p[0]).toHaveLength(2);
  });
  it("keeps an island inside a hole, and separate shapes separate", () => {
    const p = ringsToPolygons([
      box(3, 3, 5, true),
      box(0, 0, 10),
      box(4, 4, 2),
      box(20, 0, 5),
    ]);
    expect(p.map((x) => x.length)).toEqual([2, 1, 1]);
  });
  it("leaves a same-way ring inside another filled, as SVG draws it", () => {
    expect(ringsToPolygons([box(0, 0, 10), box(3, 3, 2)])).toHaveLength(1);
    expect(
      ringsToPolygons([box(0, 0, 10), box(3, 3, 2)], true)[0],
    ).toHaveLength(2);
  });
  it("still finds a hole that touches the edge at a corner", () => {
    const hole = [
      [0, 0],
      [2, 4],
      [4, 2],
      [0, 0],
    ];
    const p = ringsToPolygons([box(0, 0, 10), hole]);
    expect(p).toHaveLength(1);
    expect(p[0]).toHaveLength(2);
  });
  it("closes open rings and drops specks", () => {
    const [p] = ringsToPolygons([box(0, 0, 10).slice(0, 4), [[1, 1]]]);
    expect(p[0]).toHaveLength(5);
  });
});

it("a warning drawn as map geometry keeps its hole", () => {
  const d =
    "M400 300L500 300L500 400L400 400ZM430 330L430 360L460 360L460 330Z";
  const f = toGeoJson({ fills: [{ d, fill: "#f00", line: "#f00", lw: 1 }] });
  const c = f.fills.features[0].geometry.coordinates as number[][][][];
  expect(c).toHaveLength(1);
  expect(c[0]).toHaveLength(2);
});
