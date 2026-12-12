import type { GeoJSONSource, Map as MaplibreMap } from "maplibre-gl";
import type { FC, GeoOut } from "./geoWork";

/**
 * Severe Weather History's tracks and warnings as native map layers (upgrade list A2): vectors,
 * so they stay sharp at any zoom, follow 3D terrain, and take part in the basemap swap
 * (`swapBasemap` keeps page sources and layers). Widths are screen pixels, grown gently with
 * zoom, so a track stays a line and a glow never turns into a white dot at the national view.
 */
export const GEO_SOURCES = {
  lines: "sswx-g-lines",
  fills: "sswx-g-fills",
  pickLines: "sswx-g-pickl",
  pickFills: "sswx-g-pickf",
} as const;

type Expr = unknown[];
/** Width in pixels from a per-feature weight, growing with zoom (k scales the whole curve). */
const grow = (k: number, key = "w", add = 0): Expr => {
  const at = (z: number, f: number): [number, Expr] => [
    z,
    add ? ["+", ["*", ["get", key], f * k], add] : ["*", ["get", key], f * k],
  ];
  return [
    "interpolate",
    ["linear"],
    ["zoom"],
    ...at(3, 0.5),
    ...at(6, 0.85),
    ...at(9, 1.5),
    ...at(12, 2.4),
  ];
};
const zoomTo = (a: number, b: number, z0 = 3, z1 = 10): Expr => [
  "interpolate",
  ["linear"],
  ["zoom"],
  z0,
  a,
  z1,
  b,
];
const round = { "line-cap": "round", "line-join": "round" } as const;

export const GEO_LAYERS: Record<string, unknown>[] = [
  {
    id: "sswx-g-fill",
    type: "fill",
    source: GEO_SOURCES.fills,
    paint: { "fill-color": ["get", "f"], "fill-opacity": 0.4 },
  },
  {
    id: "sswx-g-fillline",
    type: "line",
    source: GEO_SOURCES.fills,
    layout: round,
    paint: {
      "line-color": ["get", "l"],
      "line-opacity": 0.92,
      "line-width": grow(0.9, "lw"),
    },
  },
  {
    // A dark edge under each track keeps it readable over bright imagery and terrain.
    id: "sswx-g-case",
    type: "line",
    source: GEO_SOURCES.lines,
    minzoom: 4,
    layout: round,
    paint: {
      "line-color": "#04060a",
      "line-opacity": 0.55,
      "line-width": grow(1, "w", 1.6),
    },
  },
  {
    id: "sswx-g-glow",
    type: "line",
    source: GEO_SOURCES.lines,
    filter: [">=", ["get", "w"], 2.3],
    layout: round,
    paint: {
      "line-color": ["get", "c"],
      "line-opacity": 0.26,
      "line-blur": zoomTo(1, 4),
      "line-width": grow(2.6),
    },
  },
  {
    id: "sswx-g-line",
    type: "line",
    source: GEO_SOURCES.lines,
    layout: round,
    paint: { "line-color": ["get", "c"], "line-width": grow(1) },
  },
  {
    id: "sswx-g-pickfill",
    type: "fill",
    source: GEO_SOURCES.pickFills,
    paint: { "fill-color": ["get", "c"], "fill-opacity": 0.72 },
  },
  {
    id: "sswx-g-pickfillglow",
    type: "line",
    source: GEO_SOURCES.pickFills,
    layout: round,
    paint: {
      "line-color": ["get", "c"],
      "line-opacity": 0.6,
      "line-blur": zoomTo(3, 6),
      "line-width": zoomTo(8, 14),
    },
  },
  {
    id: "sswx-g-pickfillline",
    type: "line",
    source: GEO_SOURCES.pickFills,
    layout: round,
    paint: { "line-color": "#ffffff", "line-width": zoomTo(1.6, 2.6) },
  },
  {
    id: "sswx-g-pickglow",
    type: "line",
    source: GEO_SOURCES.pickLines,
    layout: round,
    paint: {
      "line-color": ["get", "c"],
      "line-opacity": 0.6,
      "line-blur": zoomTo(3, 6),
      "line-width": zoomTo(9, 16),
    },
  },
  {
    id: "sswx-g-pickhalo",
    type: "line",
    source: GEO_SOURCES.pickLines,
    layout: round,
    paint: {
      "line-color": "#ffffff",
      "line-opacity": 0.95,
      "line-width": zoomTo(4.4, 8),
    },
  },
  {
    id: "sswx-g-pick",
    type: "line",
    source: GEO_SOURCES.pickLines,
    layout: round,
    paint: { "line-color": ["get", "c"], "line-width": zoomTo(2.4, 5) },
  },
];

/** Puts a page's geometry on the map (adds the sources and layers once, then only the data). */
export function paintGeo(m: MaplibreMap, out: GeoOut) {
  for (const k of Object.keys(GEO_SOURCES) as (keyof typeof GEO_SOURCES)[]) {
    const data = out[k] as FC;
    const s = m.getSource(GEO_SOURCES[k]) as GeoJSONSource | undefined;
    if (s) s.setData(data as never);
    else
      m.addSource(GEO_SOURCES[k], {
        type: "geojson",
        data: data as never,
        maxzoom: 12,
        tolerance: 0.2,
      });
  }
  for (const l of GEO_LAYERS)
    if (!m.getLayer(l.id as string)) m.addLayer(l as never);
}
