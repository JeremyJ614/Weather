import type { Colors } from "@/lib/colors/pick";
import { DOT_M, HYPSO_M, mapColor, rgba } from "./palette";
import { dotLayers, dotSources } from "./dots";
import { gibsGoes, goesPaint } from "./mapbox";
import {
  DATA_ANCHOR,
  TERRAIN_SOURCE,
  type Layer,
  type Spec,
  type StyleId,
  type StyleOpts,
} from "./types";

/**
 * The same basemaps on MapLibre (used once the month's Mapbox loads are spent, or if Mapbox fails):
 * free OpenFreeMap vector tiles (OpenMapTiles schema), AWS Terrarium elevation for the tint
 * (`color-relief`) and multidirectional mountain light, Esri imagery for satellite. OpenMapTiles
 * has no country polygons, so the other-country mask and the US rim follow coasts and borders.
 */
const TERRARIUM =
  "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
const BLACK_MARBLE =
  "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png";
const ESRI =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";

const dem = {
  type: "raster-dem",
  tiles: [TERRARIUM],
  encoding: "terrarium",
  tileSize: 256,
  maxzoom: 13,
  attribution: "Elevation: Mapzen Terrarium (AWS Open Data)",
};
const zoom = (...stops: number[]) => [
  "interpolate",
  ["linear"],
  ["zoom"],
  ...stops,
];
const NAME = [
  "coalesce",
  ["get", "name:en"],
  ["get", "name_en"],
  ["get", "name"],
];

type Look = {
  accent: string;
  state: string;
  stateAlpha: number;
  glowAlpha: number;
  label: string;
  halo: string;
  caps?: boolean;
};

function topLayers(L: Layer[], k: Look, o: StyleOpts) {
  L.push({
    id: DATA_ANCHOR,
    type: "background",
    layout: { visibility: "none" },
    paint: { "background-opacity": 0 },
  });
  L.push({
    id: "state",
    type: "line",
    source: "omt",
    "source-layer": "boundary",
    filter: [
      "all",
      ["==", ["get", "admin_level"], 4],
      ["!=", ["get", "maritime"], 1],
    ],
    layout: { "line-join": "round" },
    paint: {
      "line-color": rgba(k.state, k.stateAlpha),
      "line-width": zoom(3, 0.6, 8, 1.3, 12, 2),
    },
  });
  const border = [
    "all",
    ["==", ["get", "admin_level"], 2],
    ["!=", ["get", "maritime"], 1],
  ];
  const ocean = ["==", ["get", "class"], "ocean"];
  for (const [id, src, filter] of [
    ["coast-glow", "water", ocean],
    ["border-glow", "boundary", border],
  ] as const)
    L.push({
      id,
      type: "line",
      source: "omt",
      "source-layer": src,
      filter,
      paint: {
        "line-color": k.accent,
        "line-opacity": k.glowAlpha,
        "line-width": zoom(2, 3, 4, 5, 8, 9),
        "line-blur": zoom(2, 2.5, 4, 4, 8, 8),
      },
    });
  for (const [id, src, filter] of [
    ["coast", "water", ocean],
    ["nation", "boundary", border],
  ] as const)
    L.push({
      id,
      type: "line",
      source: "omt",
      "source-layer": src,
      filter,
      layout: { "line-join": "round" },
      paint: {
        "line-color": k.accent,
        "line-width": zoom(2, 0.6, 4, 0.9, 10, 1.6),
        "line-opacity": 0.9,
      },
    });
  const place = (maxRank: number) => [
    "all",
    ["match", ["get", "class"], ["city", "town", "village"], true, false],
    ["<=", ["coalesce", ["get", "rank"], 99], maxRank],
  ];
  const tiers: [string, number, number, number][] = [
    ["c-a", 0, 6, o.phone ? 3 : 5],
    ["c-b", 6, 9, o.phone ? 8 : 10],
    ["c-c", 9, 24, 16],
  ];
  for (const [id, mn, mx, r] of tiers)
    L.push({
      id,
      type: "symbol",
      source: "omt",
      "source-layer": "place",
      minzoom: mn,
      maxzoom: mx,
      filter: place(r),
      layout: {
        "text-field": k.caps ? ["upcase", NAME] : NAME,
        "text-font": [k.caps ? "Noto Sans Bold" : "Noto Sans Regular"],
        "text-size": k.caps ? 11.5 : zoom(3, 11, 8, 13, 13, 16),
        "text-padding": 12,
        "symbol-sort-key": ["coalesce", ["get", "rank"], 99],
      },
      paint: {
        "text-color": k.label,
        "text-halo-color": k.halo,
        "text-halo-width": 1.5,
        "text-halo-blur": 0.4,
      },
    });
}

export function maplibreStyle(
  id: Exclude<StyleId, "classic">,
  colors: Colors | undefined,
  o: StyleOpts,
): Spec {
  const c = (key: string) => mapColor(colors, key, o.accent);
  const sources: Spec["sources"] = {
    omt: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
    [TERRAIN_SOURCE]: dem,
  };
  const L: Layer[] = [];
  const bg = (color: string) =>
    L.push({
      id: "bg",
      type: "background",
      paint: { "background-color": color },
    });
  const water = (color: string) =>
    L.push({
      id: "water",
      type: "fill",
      source: "omt",
      "source-layer": "water",
      paint: { "fill-color": color },
    });

  if (id === "vip-gold") {
    sources.dem = { ...dem };
    bg(c("map:vip:land"));
    L.push({
      id: "hypso",
      type: "color-relief",
      source: "dem",
      paint: {
        "color-relief-color": [
          "interpolate",
          ["linear"],
          ["elevation"],
          ...HYPSO_M.flatMap((m, i) => [m, c(`map:vip:hypso:${i}`)]),
        ],
      },
    });
    const hi = rgba(c("map:vip:highlight"), 0.3);
    L.push({
      id: "relief",
      type: "hillshade",
      source: "dem",
      paint: {
        "hillshade-method": "multidirectional",
        "hillshade-illumination-direction": [315, 200, 60],
        "hillshade-illumination-altitude": [45, 45, 45],
        "hillshade-shadow-color": [
          "rgba(0,0,0,0.80)",
          "rgba(0,0,0,0.30)",
          "rgba(0,0,0,0.18)",
        ],
        "hillshade-highlight-color": [
          hi,
          "rgba(0,0,0,0)",
          "rgba(255,255,255,0.05)",
        ],
        "hillshade-accent-color": "#121732",
        "hillshade-exaggeration": o.terrain ? 0.55 : 0.75,
      },
    });
    water(c("map:vip:water"));
    topLayers(
      L,
      {
        accent: c("map:vip:accent"),
        state: c("map:vip:state"),
        stateAlpha: 0.62,
        glowAlpha: 0.55,
        label: c("map:vip:label"),
        halo: c("map:vip:halo"),
      },
      o,
    );
  } else if (id === "golden-slate") {
    sources.dem = { ...dem };
    bg(c("map:slate:land"));
    L.push({
      id: "relief",
      type: "hillshade",
      source: "dem",
      paint: {
        "hillshade-method": "multidirectional",
        "hillshade-illumination-direction": [315, 200, 60],
        "hillshade-illumination-altitude": [45, 45, 45],
        "hillshade-shadow-color": [
          "rgba(0,0,0,0.92)",
          "rgba(0,0,0,0.4)",
          "rgba(0,0,0,0.22)",
        ],
        "hillshade-highlight-color": [
          rgba(c("map:slate:highlight"), 0.52),
          rgba(c("map:slate:glow"), 0.12),
          "rgba(255,255,255,0.08)",
        ],
        "hillshade-accent-color": c("map:slate:shade"),
        "hillshade-exaggeration": o.terrain ? 0.8 : 1,
      },
    });
    water(c("map:slate:water"));
    topLayers(
      L,
      {
        accent: c("map:slate:accent"),
        state: c("map:slate:state"),
        stateAlpha: 0.7,
        glowAlpha: 0.6,
        label: c("map:slate:label"),
        halo: c("map:slate:halo"),
      },
      o,
    );
  } else if (id === "data-glass") {
    sources.dem = { ...dem };
    bg(c("map:glass:land"));
    L.push({
      id: "relief",
      type: "hillshade",
      source: "dem",
      paint: {
        "hillshade-exaggeration": o.terrain ? 0.35 : 0.5,
        "hillshade-illumination-direction": 315,
        "hillshade-shadow-color": "rgba(0,0,0,0.6)",
        "hillshade-highlight-color": rgba(c("map:glass:relief"), 0.16),
        "hillshade-accent-color": "rgba(0,0,0,0)",
      },
    });
    water(c("map:glass:water"));
    L.push({
      id: "roads",
      type: "line",
      source: "omt",
      "source-layer": "transportation",
      minzoom: 6.5,
      filter: [
        "match",
        ["get", "class"],
        ["motorway", "trunk", "primary"],
        true,
        false,
      ],
      paint: {
        "line-color": c("map:glass:road"),
        "line-width": zoom(6.5, 0.4, 10, 1.1, 14, 2.4),
        "line-opacity": zoom(6.5, 0, 7.5, 0.7),
      },
    });
    L.push({
      id: "state-halo",
      type: "line",
      source: "omt",
      "source-layer": "boundary",
      filter: [
        "all",
        ["==", ["get", "admin_level"], 4],
        ["!=", ["get", "maritime"], 1],
      ],
      paint: {
        "line-color": c("map:glass:state"),
        "line-opacity": 0.22,
        "line-width": zoom(3, 3, 8, 6),
        "line-blur": zoom(3, 2.5, 8, 5),
      },
    });
    topLayers(
      L,
      {
        accent: c("map:glass:accent"),
        state: c("map:glass:state"),
        stateAlpha: 0.75,
        glowAlpha: 0.28,
        label: c("map:glass:label"),
        halo: c("map:glass:halo"),
      },
      o,
    );
    L.push({
      id: "region",
      type: "symbol",
      source: "omt",
      "source-layer": "place",
      maxzoom: 7,
      filter: ["==", ["get", "class"], "state"],
      layout: {
        "text-field": ["upcase", NAME],
        "text-font": ["Noto Sans Regular"],
        "text-size": zoom(3, 9, 6, 12),
        "text-letter-spacing": 0.25,
        "text-max-width": 6,
        "text-padding": 8,
      },
      paint: {
        "text-color": c("map:glass:region"),
        "text-halo-color": rgba(c("map:glass:halo"), 0.8),
        "text-halo-width": 1,
      },
    });
  } else if (id === "satellite-3d" || id === "satellite-night") {
    sources.sat = {
      type: "raster",
      tiles: [ESRI],
      tileSize: 256,
      maxzoom: 19,
      attribution:
        "Imagery © Esri, Maxar, Earthstar Geographics, and the GIS User Community",
    };
    bg("#05060b");
    L.push({
      id: "sat",
      type: "raster",
      source: "sat",
      paint:
        id === "satellite-night"
          ? {
              "raster-brightness-max": 0.62,
              "raster-saturation": -0.35,
              "raster-contrast": 0.18,
              "raster-hue-rotate": 6,
            }
          : { "raster-contrast": 0.05 },
    });
    topLayers(
      L,
      {
        accent: c("map:sat:accent"),
        state: c("map:sat:state"),
        stateAlpha: 0.6,
        glowAlpha: 0.35,
        label: c("map:sat:label"),
        halo: c("map:sat:halo"),
      },
      o,
    );
  } else if (id === "dot-matrix") {
    Object.assign(sources, dotSources());
    const dbg = c("map:dots:bg");
    bg(dbg);
    L.push(
      ...dotLayers(
        [
          "interpolate",
          ["linear"],
          ["get", "e"],
          ...DOT_M.flatMap((m, i) => [m, c(`map:dots:dot:${i}`)]),
        ],
        c("map:dots:land"),
      ).filter((l) => l.id !== "dots-land"),
    );
    water(dbg);
    topLayers(
      L,
      {
        accent: c("map:dots:accent"),
        state: c("map:dots:state"),
        stateAlpha: 0.14,
        glowAlpha: 0.22,
        label: c("map:dots:label"),
        halo: dbg,
        caps: true,
      },
      o,
    );
  } else if (id === "night-lights") {
    sources.lights = {
      type: "raster",
      tiles: [BLACK_MARBLE],
      tileSize: 256,
      maxzoom: 8,
    };
    const lbg = c("map:lights:bg");
    bg(c("map:lights:land"));
    L.push({
      id: "lights",
      type: "raster",
      source: "lights",
      paint: {
        "raster-saturation": -0.55,
        "raster-contrast": 0.3,
        "raster-brightness-min": 0,
        "raster-opacity": 0.95,
      },
    });
    water(lbg);
    topLayers(
      L,
      {
        accent: c("map:lights:accent"),
        state: c("map:lights:state"),
        stateAlpha: 0.2,
        glowAlpha: 0.22,
        label: c("map:lights:label"),
        halo: lbg,
        caps: true,
      },
      o,
    );
  } else {
    sources.goes = {
      type: "raster",
      tiles: [gibsGoes("GOES-East_ABI_GeoColor", o.time)],
      tileSize: 256,
      maxzoom: 7,
      attribution: "NASA GIBS · NOAA GOES-East",
    };
    bg(c("map:goes:bg"));
    L.push({
      id: "goes",
      type: "raster",
      source: "goes",
      paint: goesPaint(!!o.readable),
    });
    topLayers(
      L,
      {
        accent: c("map:goes:accent"),
        state: c("map:goes:state"),
        stateAlpha: 0.6,
        glowAlpha: 0.35,
        label: c("map:goes:label"),
        halo: c("map:goes:casing"),
      },
      o,
    );
  }
  const fogKey =
    id === "golden-slate" ? "slate" : id === "data-glass" ? "glass" : "vip";
  return {
    version: 8,
    name: `sswx-${id}`,
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sources,
    layers: L,
    sky: {
      "sky-color": c(`map:${fogKey}:fog-high`),
      "horizon-color": c(`map:${fogKey}:fog`),
      "fog-color": c(`map:${fogKey}:fog`),
      "sky-horizon-blend": 0.5,
      "atmosphere-blend": [
        "interpolate",
        ["linear"],
        ["zoom"],
        0,
        1,
        5,
        1,
        7,
        0,
      ],
    },
  };
}
