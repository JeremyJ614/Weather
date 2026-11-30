import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import {
  buildStyle,
  DATA_ANCHOR,
  STYLE_IDS,
  type Spec,
} from "@/features/map/styles";
import { MAP_GROUPS } from "@/features/map/styles/palette";
import { ALL_KEYS } from "@/lib/colors/registry";
import { cleanMapSettings, styleFor } from "@/lib/map/settings";

const require = createRequire(import.meta.url);
const mapboxSpec = require("mapbox-gl/dist/style-spec/index.cjs") as {
  validate: (s: unknown) => { message: string }[];
};

const ours = STYLE_IDS.filter((s) => s !== "classic");

describe("basemap styles (Fix list #43)", () => {
  for (const id of ours)
    for (const terrain of [false, true]) {
      it(`${id}${terrain ? " 3D" : ""} is a valid Mapbox style`, () => {
        const s = buildStyle("mapbox", id, {}, { terrain }) as Spec;
        expect(mapboxSpec.validate(s).map((e) => e.message)).toEqual([]);
        expect(s.layers.some((l) => l.id === DATA_ANCHOR)).toBe(true);
        for (const l of s.layers)
          if (l.type === "hillshade") {
            const ex = (l.paint as Record<string, unknown>)[
              "hillshade-exaggeration"
            ];
            if (typeof ex === "number") expect(ex).toBeLessThanOrEqual(1);
          }
      });
      it(`${id}${terrain ? " 3D" : ""} is a valid MapLibre style`, () => {
        const s = buildStyle("maplibre", id, {}, { terrain }) as Spec;
        expect(validateStyleMin(s as never).map((e) => e.message)).toEqual([]);
        expect(s.layers.some((l) => l.id === DATA_ANCHOR)).toBe(true);
      });
    }

  it("every basemap color is editable in the registry", () => {
    for (const g of MAP_GROUPS)
      for (const e of g.entries) expect(ALL_KEYS.has(e.key)).toBe(true);
  });

  it("an override and the theme accent reach the style", () => {
    const s = buildStyle(
      "mapbox",
      "vip-gold",
      { "map:vip:water": "#123456" },
      { accent: "#abcdef" },
    ) as Spec;
    const water = s.layers.find((l) => l.id === "water")!;
    expect((water.paint as Record<string, unknown>)["fill-color"]).toBe(
      "#123456",
    );
    const coast = s.layers.find((l) => l.id === "coast")!;
    expect((coast.paint as Record<string, unknown>)["line-color"]).toBe(
      "#abcdef",
    );
  });
});

describe("map settings", () => {
  it("keeps only known styles and page ids", () => {
    const s = cleanMapSettings({
      default: "nope",
      pages: { "radar-model-runs": "goes", "bad id!": "vip-gold", earth: "x" },
      accent: { "dot-matrix": true, goes: "yes" },
    });
    expect(s.default).toBe("vip-gold");
    expect(s.pages).toEqual({ "radar-model-runs": "goes" });
    expect(s.accent).toEqual({ "dot-matrix": true });
  });
  it("a page's own choice wins over the default", () => {
    const s = cleanMapSettings({
      default: "night-lights",
      pages: { "fire-weather": "satellite-3d" },
    });
    expect(styleFor(s, "fire-weather")).toBe("satellite-3d");
    expect(styleFor(s, "fire-weather:map")).toBe("satellite-3d");
    expect(styleFor(s, "aurora-center")).toBe("night-lights");
  });
});
