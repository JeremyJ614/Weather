import type { GeoJSONSource, Map as MaplibreMap } from "maplibre-gl";
import type { SvgGeo } from "./svgGeo";

/** Sources and layers for a national map's own drawing on a basemap (see `svgGeo`). */
const SRC = {
  fills: "sswx-n-fills",
  hatch: "sswx-n-hatch",
  lines: "sswx-n-lines",
  dots: "sswx-n-dots",
  labels: "sswx-n-labels",
} as const;
const HATCH = "sswx-hatch";

/** Line widths are the flat map's at the national view, growing gently as the map zooms in. */
const grow: unknown[] = [
  "interpolate",
  ["linear"],
  ["zoom"],
  3,
  ["get", "w"],
  6,
  ["*", ["get", "w"], 1.5],
  10,
  ["*", ["get", "w"], 2.4],
];

const LAYERS: Record<string, unknown>[] = [
  {
    id: "sswx-n-fill",
    type: "fill",
    source: SRC.fills,
    paint: {
      "fill-color": ["get", "f"],
      "fill-opacity": ["get", "o"],
      "fill-antialias": true,
    },
  },
  {
    id: "sswx-n-hatch",
    type: "fill",
    source: SRC.hatch,
    paint: { "fill-pattern": HATCH, "fill-opacity": ["get", "o"] },
  },
  {
    id: "sswx-n-line",
    type: "line",
    source: SRC.lines,
    filter: ["!=", ["get", "dash"], 1],
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": ["get", "c"],
      "line-opacity": ["get", "o"],
      "line-width": grow,
    },
  },
  {
    id: "sswx-n-dash",
    type: "line",
    source: SRC.lines,
    filter: ["==", ["get", "dash"], 1],
    layout: { "line-join": "round" },
    paint: {
      "line-color": ["get", "c"],
      "line-opacity": ["get", "o"],
      "line-width": grow,
      "line-dasharray": [2, 2.5],
    },
  },
  {
    id: "sswx-n-dot",
    type: "circle",
    source: SRC.dots,
    paint: {
      "circle-radius": ["get", "r"],
      "circle-color": ["get", "f"],
      "circle-opacity": ["get", "fo"],
      "circle-stroke-color": ["get", "s"],
      "circle-stroke-opacity": ["get", "so"],
      "circle-stroke-width": ["get", "sw"],
      "circle-pitch-alignment": "map",
    },
  },
  {
    id: "sswx-n-label",
    type: "symbol",
    source: SRC.labels,
    layout: {
      "text-field": ["get", "t"],
      "text-size": ["get", "z"],
      "text-anchor": ["get", "a"],
      "text-offset": ["get", "off"],
      "text-font": [
        "case",
        ["==", ["get", "wt"], 1],
        ["literal", ["Noto Sans Bold"]],
        ["literal", ["Noto Sans Regular"]],
      ],
      "text-allow-overlap": true,
      "text-ignore-placement": true,
      "text-padding": 0,
    },
    paint: {
      "text-color": ["get", "c"],
      "text-opacity": ["get", "o"],
      "text-halo-color": ["get", "h"],
      "text-halo-width": ["get", "hw"],
      "text-halo-blur": 0.4,
    },
  },
];

function hatchImage() {
  const n = 8;
  const c = document.createElement("canvas");
  c.width = c.height = n * 2;
  const g = c.getContext("2d")!;
  g.scale(2, 2);
  g.strokeStyle = "rgba(0,0,0,0.6)";
  g.lineWidth = 1.6;
  g.beginPath();
  for (const o of [-n, 0, n]) {
    g.moveTo(o, n);
    g.lineTo(o + n, 0);
  }
  g.stroke();
  return g.getImageData(0, 0, n * 2, n * 2);
}

/** The hatch pattern; a basemap swap drops images, so this runs again on each new style. */
export function ensureHatch(m: MaplibreMap) {
  if (!m.hasImage(HATCH)) m.addImage(HATCH, hatchImage(), { pixelRatio: 2 });
}

/** Puts the drawing on the map (sources and layers once, then only new data). */
export function paintSvgGeo(m: MaplibreMap, g: SvgGeo) {
  ensureHatch(m);
  for (const k of Object.keys(SRC) as (keyof typeof SRC)[]) {
    const s = m.getSource(SRC[k]) as GeoJSONSource | undefined;
    if (s) s.setData(g[k] as never);
    else
      m.addSource(SRC[k], {
        type: "geojson",
        data: g[k] as never,
        maxzoom: 12,
        tolerance: 0.25,
      });
  }
  for (const l of LAYERS)
    if (!m.getLayer(l.id as string)) m.addLayer(l as never);
}
