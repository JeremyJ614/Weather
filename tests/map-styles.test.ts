import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import {
  buildStyle,
  DATA_ANCHOR,
  DEFAULT_STYLE,
  STYLE_IDS,
  TERRAIN_SOURCE,
  type Spec,
} from "@/features/map/styles";
import { MAP_GROUPS } from "@/features/map/styles/palette";
import { ALL_KEYS } from "@/lib/colors/registry";
import { cleanMapSettings, styleFor } from "@/lib/map/settings";

const require = createRequire(import.meta.url);
const mapboxSpec = require("mapbox-gl/dist/style-spec/index.cjs") as {
  validate: (s: unknown) => { message: string }[];
};

const ours = STYLE_IDS;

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

describe("Golden Slate (upgrade list B2)", () => {
  it("is selectable and leaves today's default alone", () => {
    expect(STYLE_IDS).toContain("golden-slate");
    expect(DEFAULT_STYLE).toBe("vip-gold");
    expect(
      cleanMapSettings({ default: "golden-slate", pages: {}, accent: {} })
        .default,
    ).toBe("golden-slate");
  });
  it("is one warm slate under sculpted light, with black water and the gold coast", () => {
    const s = buildStyle("mapbox", "golden-slate", {}, {}) as Spec;
    expect(s.layers.some((l) => l.id === "hypso")).toBe(false);
    expect(s.layers.find((l) => l.id === "bg")!.paint).toEqual({
      "background-color": "#201e1b",
    });
    expect(
      (
        s.layers.find((l) => l.id === "water")!.paint as Record<string, unknown>
      )["fill-color"],
    ).toBe("#020203");
    expect(
      (
        s.layers.find((l) => l.id === "coast")!.paint as Record<string, unknown>
      )["line-color"],
    ).toBe("#daa520");
    // Three lights, each from its own side, on the full-resolution terrain source.
    const lights = s.layers.filter((l) => /^relief-\d$/.test(l.id));
    expect(lights).toHaveLength(3);
    expect(lights.every((l) => l.source === "dem")).toBe(true);
    expect((s.sources.dem as Record<string, unknown>).tileSize).toBe(512);
  });
  it("keeps 3D terrain, with a horizon in its own colors", () => {
    const s = buildStyle(
      "mapbox",
      "golden-slate",
      {},
      { terrain: true },
    ) as Spec;
    expect(s.sources[TERRAIN_SOURCE]).toBeTruthy();
    expect(s.fog?.color).toBe("#0d0b09");
    expect(s.layers.some((l) => l.id === "rivers3d")).toBe(true);
    const ml = buildStyle(
      "maplibre",
      "golden-slate",
      {},
      { terrain: true },
    ) as Spec;
    expect(ml.sky?.["sky-color"]).toBe("#1d1a14");
  });
  it("an admin color override reaches the style", () => {
    const s = buildStyle(
      "mapbox",
      "golden-slate",
      { "map:slate:land": "#112233" },
      {},
    ) as Spec;
    expect(s.layers.find((l) => l.id === "bg")!.paint).toEqual({
      "background-color": "#112233",
    });
  });
});

describe("retired basemaps (W1, 2026-12-22)", () => {
  it("moves a saved choice to the map that took its place", () => {
    const s = cleanMapSettings({
      default: "classic",
      pages: { radar: "blueprint", home: "goes", x: "nope" },
      national: { "winter-center": "storm-glass", "*": "vip-gold", y: "flat" },
    });
    expect(s.default).toBe("storm-gray");
    expect(s.pages).toEqual({ radar: "titanium", home: "goes" });
    expect(s.national).toEqual({
      "winter-center": "storm-gray",
      "*": "vip-gold",
      y: "flat",
    });
  });
});
