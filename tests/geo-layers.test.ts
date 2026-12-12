import { describe, expect, it } from "vitest";
import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { GEO_LAYERS, GEO_SOURCES } from "@/features/maps/geoLayers";

// MapLibre drops a layer with an invalid expression and only logs it, so a typo would leave the
// map silently empty. This keeps the native Severe Weather History layers valid.
describe("native history layers", () => {
  it("pass the MapLibre style validator", () => {
    const sources = Object.fromEntries(
      Object.values(GEO_SOURCES).map((id) => [
        id,
        { type: "geojson", data: { type: "FeatureCollection", features: [] } },
      ]),
    );
    const errors = validateStyleMin({
      version: 8,
      sources,
      layers: GEO_LAYERS,
    } as never);
    expect(errors.map((e) => e.message)).toEqual([]);
  });

  it("draws every layer from a source that exists", () => {
    const ids = new Set<string>(Object.values(GEO_SOURCES));
    for (const l of GEO_LAYERS) expect(ids.has(String(l.source))).toBe(true);
  });
});
