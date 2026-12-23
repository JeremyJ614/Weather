import { describe, expect, it } from "vitest";
import { aimAt, boxOf } from "@/lib/warnings/aim";

const square = (x: number, y: number, r = 1): GeoJSON.Geometry => ({
  type: "Polygon",
  coordinates: [
    [
      [x - r, y - r],
      [x + r, y - r],
      [x + r, y + r],
      [x - r, y + r],
      [x - r, y - r],
    ],
  ],
});
const shape = (event: string, x: number, y: number) => ({
  geometry: square(x, y),
  properties: { event },
});
// As the map's feed sends them: the mildest first, so the worst draws on top.
const shapes = [
  shape("Coastal Flood Warning", -122, 37),
  shape("Tornado Warning", -90, 33),
  shape("Tornado Warning", -84, 31),
];

describe("where a screen about one warning looks", () => {
  it("goes to the warning's own polygon", () => {
    const box = boxOf(square(-90, 33))!;
    expect(aimAt({ event: "Tornado Warning", box }, shapes)).toEqual([
      -91, 32, -89, 34,
    ]);
  });
  it("finds a county-drawn warning by its kind, never the mildest on the map", () => {
    expect(aimAt({ event: "Tornado Warning", box: null }, shapes)).toEqual([
      -85, 30, -83, 32,
    ]);
    expect(aimAt(null, shapes)).toEqual([-85, 30, -83, 32]);
    expect(aimAt(null, [])).toBeNull();
  });
  it("boxes every part of a shape", () => {
    expect(
      boxOf({
        type: "MultiPolygon",
        coordinates: [
          [
            [
              [-100.004, 30],
              [-99, 31],
            ],
          ],
          [
            [
              [-80, 40.126],
              [-81, 25],
            ],
          ],
        ],
      }),
    ).toEqual([-100, 25, -80, 40.13]);
    expect(boxOf({ type: "Polygon", coordinates: [] })).toBeNull();
  });
});
