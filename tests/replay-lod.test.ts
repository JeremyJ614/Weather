import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildLod, lodBand, simplifyRing } from "@/features/replay/map/lod";
import { prepareDay } from "@/features/replay/archive/prepareDay";
import {
  contoursGeoJson,
  warningsCollection,
} from "@/features/replay/map/layers";
import type { ArchiveEvent } from "@/features/replay/archive/types";

const day = JSON.parse(
  readFileSync("public/archive/2011-04-27-superoutbreak.json", "utf8"),
) as ArchiveEvent;

describe("replay level of detail", () => {
  it("picks a band from the zoom and holds it near an edge", () => {
    expect(lodBand(5)).toBe(0);
    expect(lodBand(8)).toBe(1);
    expect(lodBand(11)).toBe(2);
    expect(lodBand(6.8, 1)).toBe(1);
    expect(lodBand(6.8, 0)).toBe(0);
  });

  it("keeps rings closed and cuts vertices", () => {
    const ring: [number, number][] = [];
    for (let i = 0; i < 200; i += 1) {
      const a = (i / 200) * Math.PI * 2;
      ring.push([-90 + Math.cos(a) * 0.3, 35 + Math.sin(a) * 0.3]);
    }
    ring.push(ring[0]!);
    const out = simplifyRing(ring, 0.01);
    expect(out.length).toBeLessThan(ring.length / 3);
    expect(out[0]).toEqual(out[out.length - 1]);
    expect(out.length).toBeGreaterThanOrEqual(4);
  });

  it("makes the same polygons in the same order at every band", () => {
    const r = prepareDay(day);
    expect(r.lod).toBeDefined();
    const full = contoursGeoJson(r, 2);
    const coarse = contoursGeoJson(r, 0);
    expect(coarse.features).toHaveLength(full.features.length);
    const verts = (fc: typeof full) =>
      fc.features.reduce(
        (n, f) =>
          n +
          (f.geometry as { coordinates: unknown[][] }).coordinates[0]!.length,
        0,
      );
    expect(verts(coarse)).toBeLessThan(verts(full) * 0.6);
    const w2 = warningsCollection(r, 2);
    const w0 = warningsCollection(r, 0);
    expect(w0.features.map((f) => f.id)).toEqual(w2.features.map((f) => f.id));
    expect(buildLod(r).warnings[0]).toHaveLength(r.warnings.length);
  });
});
