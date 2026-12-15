import { describe, expect, it } from "vitest";
import {
  buildStyle,
  DATA_ANCHOR,
  OPEN_STYLES,
  STYLE_LABEL,
  isOpenStyle,
  type Spec,
} from "@/features/map/styles";
import { STYLE_META } from "@/features/map/styles/meta";
import { cleanMapSettings } from "@/lib/map/settings";

const ids = (s: Spec) => s.layers.map((l) => l.id);

describe("open basemaps (Z1)", () => {
  it("are all known styles with a label and a description", () => {
    for (const id of OPEN_STYLES) {
      expect(isOpenStyle(id)).toBe(true);
      expect(STYLE_LABEL[id].length).toBeGreaterThan(2);
      expect(STYLE_META[id].desc.length).toBeGreaterThan(20);
      expect(
        cleanMapSettings({ default: id, pages: {}, accent: {} }).default,
      ).toBe(id);
    }
  });

  it("use only free tile hosts and no Mapbox source, on either library", () => {
    for (const p of ["mapbox", "maplibre"] as const)
      for (const id of OPEN_STYLES) {
        const s = buildStyle(p, id, {}, {}) as Spec;
        const text = JSON.stringify(s.sources);
        expect(text).not.toContain("mapbox://");
        expect(text).toMatch(/openfreemap|eox|nationalmap|amazonaws/);
      }
  });

  it("keep the data anchor under the borders and names", () => {
    for (const id of OPEN_STYLES) {
      const l = ids(buildStyle("maplibre", id, {}, {}) as Spec);
      expect(l.indexOf(DATA_ANCHOR)).toBeGreaterThan(0);
      expect(l.indexOf("state")).toBeGreaterThan(l.indexOf(DATA_ANCHOR));
      expect(l.indexOf("c-a")).toBeGreaterThan(l.indexOf(DATA_ANCHOR));
    }
  });

  it("recolor the tint on each library the way it can", () => {
    const ml = buildStyle("maplibre", "storm-glass", {}, {}) as Spec;
    const mb = buildStyle("mapbox", "storm-glass", {}, {}) as Spec;
    expect(ml.layers.find((l) => l.id === "tint")?.type).toBe("color-relief");
    expect(mb.layers.find((l) => l.id === "tint")?.type).toBe("raster");
    expect(ml.layers.filter((l) => l.type === "hillshade")).toHaveLength(1);
    expect(mb.layers.filter((l) => l.type === "hillshade")).toHaveLength(3);
  });

  it("True Earth asks USGS only inside the US, from zoom 14", () => {
    const s = buildStyle("maplibre", "true-earth", {}, {}) as Spec;
    expect(s.sources.usgs.bounds).toEqual([-179.3, 17.6, -64.5, 71.6]);
    expect(s.layers.find((l) => l.id === "imagery-us")?.minzoom).toBe(14);
    expect(JSON.stringify(s.sources.eox)).toContain("2025");
  });

  it("Blueprint thins its buildings on a phone", () => {
    const find = (phone: boolean) =>
      (buildStyle("maplibre", "blueprint", {}, { phone }) as Spec).layers.find(
        (l) => l.id === "buildings",
      )!;
    expect(find(false).minzoom).toBe(13);
    expect(find(true).minzoom).toBe(14);
    expect(find(true).filter).toBeDefined();
  });

  it("Golden Hour's light follows the sun it is given", () => {
    const s = buildStyle(
      "maplibre",
      "golden-hour",
      {},
      { sun: { azimuth: 200, altitude: 25 } },
    ) as Spec;
    const p = s.layers.find((l) => l.id === "relief")!.paint as Record<
      string,
      unknown
    >;
    expect(p["hillshade-illumination-direction"]).toBe(200);
    expect(p["hillshade-illumination-altitude"]).toBe(25);
    const d = buildStyle("maplibre", "golden-hour", {}, {}) as Spec;
    expect(
      (
        d.layers.find((l) => l.id === "relief")!.paint as Record<
          string,
          unknown
        >
      )["hillshade-illumination-direction"],
    ).toBe(255);
  });

  it("an owner's color reaches the style", () => {
    const s = buildStyle(
      "maplibre",
      "paper-relief",
      { "map:paper:land": "#123456" },
      {},
    ) as Spec;
    expect(
      (s.layers[0].paint as Record<string, unknown>)["background-color"],
    ).toBe("#123456");
  });
});
