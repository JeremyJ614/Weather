import type { Colors } from "@/lib/colors/pick";
import type { MapProvider } from "../provider";
import { mapColor, rgba } from "./palette";
import {
  DATA_ANCHOR,
  TERRAIN_SOURCE,
  type Layer,
  type OpenStyleId,
  type Spec,
  type StyleOpts,
} from "./types";

/**
 * The open basemaps (session 2, Z1-1, 3, 5, 7, 8). Only free data: OpenFreeMap vectors
 * (OpenMapTiles schema), AWS Terrarium elevation, EOX Sentinel-2 and USGS imagery. One style
 * document per basemap, written once for both map libraries: the two differ only in how the
 * elevation tint (MapLibre `color-relief`, Mapbox `raster-color`), the mountain light (one
 * multidirectional hillshade, or a stack of single ones) and the sky are written.
 */
const TERRARIUM =
  "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
const EOX =
  "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2025_3857/default/g/{z}/{y}/{x}.jpg";
const USGS =
  "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}";

const demSource = {
  type: "raster-dem",
  tiles: [TERRARIUM],
  encoding: "terrarium",
  tileSize: 256,
  maxzoom: 14,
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
const FONT = {
  regular: "Noto Sans Regular",
  bold: "Noto Sans Bold",
  italic: "Noto Sans Italic",
};

/** Elevation (meters) of each tint stop, per basemap; the colors are the editable ones. */
export const STORM_M = [0, 1500, 2500, 3500, 4300];
export const PAPER_M = [0, 500, 1200, 2000, 3000, 4300];
export const GOLDEN_M = [0, 1200, 1800, 2400, 3000, 3800];

const FLOW = ["river", "canal"];
const MAJOR = ["motorway", "trunk", "primary"];
const STREETS = [
  "motorway",
  "trunk",
  "primary",
  "secondary",
  "tertiary",
  "minor",
  "service",
  "busway",
];
const inList = (list: string[]) => [
  "match",
  ["get", "class"],
  list,
  true,
  false,
];
const STATE = [
  "all",
  ["==", ["get", "admin_level"], 4],
  ["!=", ["get", "maritime"], 1],
];
const NATION = [
  "all",
  ["==", ["get", "admin_level"], 2],
  ["!=", ["get", "maritime"], 1],
];

type Light = {
  /** Compass bearings the light comes from, one per layer or direction. */
  dirs: number[];
  alts?: number[];
  shadows: string[];
  highlights: string[];
  accent?: string;
  exaggeration: number;
  method?: "igor" | "combined" | "standard";
};

export function openStyle(
  provider: MapProvider,
  id: OpenStyleId,
  colors: Colors | undefined,
  o: StyleOpts,
): Spec {
  const mb = provider === "mapbox";
  const c = (key: string) => mapColor(colors, key, o.accent);
  const sources: Spec["sources"] = {
    omt: {
      type: "vector",
      url: "https://tiles.openfreemap.org/planet",
      attribution: "© OpenStreetMap contributors · OpenFreeMap · OpenMapTiles",
    },
    [TERRAIN_SOURCE]: { ...demSource },
  };
  const L: Layer[] = [];
  const add = (...l: Layer[]) => L.push(...l);
  const bg = (color: string) =>
    add({ id: "bg", type: "background", paint: { "background-color": color } });
  const needDem = () => (sources.dem = { ...demSource });

  /** The elevation tint: color-relief on MapLibre, a recolored Terrarium raster on Mapbox. */
  const tint = (meters: number[], keys: string[]) => {
    needDem();
    const stops = meters.flatMap((m, i) => [m, c(keys[i])]);
    if (!mb) {
      add({
        id: "tint",
        type: "color-relief",
        source: "dem",
        paint: {
          "color-relief-color": [
            "interpolate",
            ["linear"],
            ["elevation"],
            ...stops,
          ],
        },
      });
      return;
    }
    sources.elev = {
      type: "raster",
      tiles: [TERRARIUM],
      tileSize: 256,
      maxzoom: 13,
    };
    add({
      id: "tint",
      type: "raster",
      source: "elev",
      paint: {
        "raster-color": ["interpolate", ["linear"], ["raster-value"], ...stops],
        "raster-color-mix": [255 * 256, 255, 255 / 256, -32768],
        "raster-color-range": [meters[0], meters[meters.length - 1]],
        "raster-resampling": "linear",
      },
    });
  };

  /** Mountain light from the DEM. */
  const shade = (k: Light) => {
    needDem();
    const accent = k.accent ?? "rgba(0,0,0,0)";
    if (!mb) {
      const multi = k.dirs.length > 1;
      add({
        id: "relief",
        type: "hillshade",
        source: "dem",
        paint: {
          "hillshade-method": multi
            ? "multidirectional"
            : (k.method ?? "standard"),
          "hillshade-illumination-direction": multi ? k.dirs : k.dirs[0],
          "hillshade-illumination-altitude": multi
            ? (k.alts ?? k.dirs.map(() => 45))
            : (k.alts?.[0] ?? 45),
          "hillshade-shadow-color": multi ? k.shadows : k.shadows[0],
          "hillshade-highlight-color": multi ? k.highlights : k.highlights[0],
          "hillshade-accent-color": accent,
          "hillshade-exaggeration": k.exaggeration,
        },
      });
      return;
    }
    k.dirs.forEach((dir, i) =>
      add({
        id: `relief-${i}`,
        type: "hillshade",
        source: "dem",
        paint: {
          "hillshade-illumination-direction": dir,
          "hillshade-illumination-anchor": "map",
          "hillshade-shadow-color": k.shadows[i] ?? k.shadows[0],
          "hillshade-highlight-color": k.highlights[i] ?? k.highlights[0],
          "hillshade-accent-color": i === 0 ? accent : "rgba(0,0,0,0)",
          // Mapbox rejects values above 1.
          "hillshade-exaggeration": Math.min(1, k.exaggeration),
        },
      }),
    );
  };

  const water = (fill: string, edge?: string) => {
    add({
      id: "water",
      type: "fill",
      source: "omt",
      "source-layer": "water",
      paint: { "fill-color": fill },
    });
    if (edge)
      add({
        id: "water-edge",
        type: "line",
        source: "omt",
        "source-layer": "water",
        paint: { "line-color": edge, "line-width": zoom(2, 0.5, 10, 1.2) },
      });
  };

  const rivers = (core: string, alpha: number, glow?: string) => {
    const base = {
      type: "line",
      source: "omt",
      "source-layer": "waterway",
      minzoom: 5,
      filter: inList(FLOW),
      layout: { "line-cap": "round", "line-join": "round" },
    };
    if (glow)
      add({
        ...base,
        id: "river-glow",
        paint: {
          "line-color": glow,
          "line-opacity": 0.35,
          "line-width": zoom(5, 1.2, 10, 3, 14, 6),
          "line-blur": zoom(5, 1.5, 10, 3),
        },
      });
    add({
      ...base,
      id: "river",
      paint: {
        "line-color": core,
        "line-opacity": alpha,
        "line-width": zoom(5, 0.4, 10, 1, 14, 2.4),
      },
    });
  };

  const highways = (color: string, alpha: number) =>
    add({
      id: "roads",
      type: "line",
      source: "omt",
      "source-layer": "transportation",
      minzoom: 6.5,
      filter: inList(MAJOR),
      layout: { "line-join": "round" },
      paint: {
        "line-color": color,
        "line-opacity": zoom(6.5, 0, 7.5, alpha),
        "line-width": zoom(6.5, 0.4, 10, 1.1, 14, 2.6),
      },
    });

  /** Everything above the data anchor: borders, then names. */
  const top = (k: {
    state: string;
    stateAlpha: number;
    nation: string;
    label: string;
    halo: string;
    glow?: boolean;
    dash?: boolean;
  }) => {
    add({
      id: DATA_ANCHOR,
      type: "background",
      layout: { visibility: "none" },
      paint: { "background-opacity": 0 },
    });
    if (k.glow)
      add({
        id: "state-glow",
        type: "line",
        source: "omt",
        "source-layer": "boundary",
        filter: STATE,
        paint: {
          "line-color": rgba(k.state, 0.35),
          "line-width": zoom(3, 2.5, 8, 5),
          "line-blur": zoom(3, 2, 8, 4),
        },
      });
    add({
      id: "state",
      type: "line",
      source: "omt",
      "source-layer": "boundary",
      filter: STATE,
      layout: { "line-join": "round" },
      paint: {
        "line-color": rgba(k.state, k.stateAlpha),
        "line-width": zoom(3, 0.6, 8, 1.2, 12, 1.8),
        ...(k.dash ? { "line-dasharray": [4, 2] } : {}),
      },
    });
    add({
      id: "nation",
      type: "line",
      source: "omt",
      "source-layer": "boundary",
      filter: NATION,
      layout: { "line-join": "round" },
      paint: {
        "line-color": k.nation,
        "line-width": zoom(2, 0.8, 8, 1.6),
        "line-opacity": 0.85,
      },
    });
    const place = (rank: number) => [
      "all",
      ["match", ["get", "class"], ["city", "town", "village"], true, false],
      ["<=", ["coalesce", ["get", "rank"], 99], rank],
    ];
    const tiers: [string, number, number, number][] = [
      ["c-a", 0, 6, o.phone ? 3 : 5],
      ["c-b", 6, 9, o.phone ? 8 : 10],
      ["c-c", 9, 24, 16],
    ];
    for (const [lid, mn, mx, r] of tiers)
      add({
        id: lid,
        type: "symbol",
        source: "omt",
        "source-layer": "place",
        minzoom: mn,
        maxzoom: mx,
        filter: place(r),
        layout: {
          "text-field": NAME,
          "text-font": [FONT.regular],
          "text-size": zoom(3, 11, 8, 13, 13, 16),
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
  };

  const wood = (fill: string, alpha: number) =>
    add({
      id: "wood",
      type: "fill",
      source: "omt",
      "source-layer": "landcover",
      filter: ["==", ["get", "class"], "wood"],
      paint: { "fill-color": fill, "fill-opacity": alpha },
    });

  let fogKey = "storm";
  if (id === "storm-glass") {
    bg(c("map:storm:land"));
    tint(
      STORM_M,
      [0, 1, 2, 3, 4].map((i) => `map:storm:relief:${i}`),
    );
    shade({
      dirs: [300, 330, 20],
      alts: [40, 45, 35],
      shadows: ["rgba(0,0,0,0.85)", "rgba(0,0,0,0.5)", "rgba(0,0,0,0.35)"],
      highlights: [
        c("map:storm:light"),
        c("map:storm:light-mid"),
        c("map:storm:light-low"),
      ],
      exaggeration: o.terrain ? 0.65 : 0.8,
    });
    water(c("map:storm:water"));
    rivers(c("map:storm:river"), 0.8, c("map:storm:river-glow"));
    highways(c("map:storm:road"), 0.55);
    top({
      state: c("map:storm:state"),
      stateAlpha: 1,
      nation: c("map:storm:nation"),
      label: c("map:storm:label"),
      halo: c("map:storm:halo"),
      glow: true,
    });
  } else if (id === "true-earth") {
    fogKey = "earth";
    bg(c("map:earth:bg"));
    const imagery = (lid: string, source: string, minzoom?: number): Layer => ({
      id: lid,
      type: "raster",
      source,
      ...(minzoom ? { minzoom } : {}),
      paint: {
        "raster-saturation": 0.12,
        "raster-contrast": 0.12,
        "raster-fade-duration": 300,
      },
    });
    sources.eox = {
      type: "raster",
      tiles: [EOX],
      tileSize: 256,
      maxzoom: 14,
      attribution:
        "Sentinel-2 cloudless 2025 by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2025)",
    };
    sources.usgs = {
      type: "raster",
      tiles: [USGS],
      tileSize: 256,
      minzoom: 0,
      maxzoom: 17,
      // The 50 states only, so nothing else asks USGS for a tile it does not have.
      bounds: [-179.3, 17.6, -64.5, 71.6],
      attribution: "USGS The National Map",
    };
    add(imagery("imagery", "eox"), imagery("imagery-us", "usgs", 14));
    shade({
      dirs: [315],
      shadows: [rgba(c("map:earth:shadow"), 0.35)],
      highlights: [rgba(c("map:earth:light"), 0.08)],
      exaggeration: 0.35,
    });
    top({
      state: c("map:earth:state"),
      stateAlpha: 0.7,
      nation: c("map:earth:nation"),
      label: c("map:earth:label"),
      halo: c("map:earth:halo"),
    });
  } else if (id === "paper-relief") {
    fogKey = "paper";
    bg(c("map:paper:land"));
    tint(
      PAPER_M,
      [0, 1, 2, 3, 4, 5].map((i) => `map:paper:relief:${i}`),
    );
    wood(c("map:paper:wood"), 0.7);
    shade({
      dirs: [315],
      shadows: [c("map:paper:shadow")],
      highlights: [c("map:paper:light")],
      exaggeration: 0.75,
      method: "igor",
    });
    water(c("map:paper:water"), c("map:paper:shore"));
    rivers(c("map:paper:river"), 1);
    highways(c("map:paper:road"), 0.7);
    add({
      id: "peaks",
      type: "symbol",
      source: "omt",
      "source-layer": "mountain_peak",
      minzoom: 7,
      filter: ["has", "name"],
      layout: {
        "text-field": ["concat", "▲ ", NAME],
        "text-font": [FONT.italic],
        "text-size": zoom(7, 10, 12, 13),
        "text-padding": 10,
        "symbol-sort-key": [
          "*",
          -1,
          ["to-number", ["coalesce", ["get", "ele"], 0]],
        ],
      },
      paint: {
        "text-color": c("map:paper:peak"),
        "text-halo-color": c("map:paper:halo"),
        "text-halo-width": 1.5,
      },
    });
    top({
      state: c("map:paper:state"),
      stateAlpha: 0.85,
      nation: c("map:paper:state"),
      label: c("map:paper:label"),
      halo: c("map:paper:halo"),
      dash: true,
    });
  } else if (id === "blueprint") {
    fogKey = "blue";
    bg(c("map:blue:land"));
    water(c("map:blue:water"), c("map:blue:edge"));
    add({
      id: "parks",
      type: "line",
      source: "omt",
      "source-layer": "park",
      minzoom: 8,
      paint: {
        "line-color": c("map:blue:park"),
        "line-opacity": 0.6,
        "line-width": 1,
        "line-dasharray": [3, 2],
      },
    });
    add({
      id: "streets",
      type: "line",
      source: "omt",
      "source-layer": "transportation",
      minzoom: 6,
      filter: inList(STREETS),
      layout: { "line-join": "round" },
      paint: {
        "line-color": c("map:blue:road"),
        "line-opacity": 0.55,
        "line-width": zoom(6, 0.3, 12, 0.5, 16, 1.6),
      },
    });
    // Many extruded buildings are heavy on old phones, so a phone starts a zoom later and
    // skips the small ones.
    const high: Layer[] = [
      {
        id: "buildings",
        type: "fill-extrusion",
        source: "omt",
        "source-layer": "building",
        minzoom: o.phone ? 14 : 13,
        ...(o.phone
          ? { filter: [">=", ["coalesce", ["get", "render_height"], 0], 8] }
          : {}),
        paint: {
          "fill-extrusion-color": c("map:blue:building"),
          "fill-extrusion-height": ["coalesce", ["get", "render_height"], 6],
          "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
          "fill-extrusion-opacity": 0.75,
          "fill-extrusion-vertical-gradient": true,
        },
      },
      {
        id: "building-lines",
        type: "line",
        source: "omt",
        "source-layer": "building",
        minzoom: o.phone ? 15 : 14,
        paint: {
          "line-color": c("map:blue:outline"),
          "line-opacity": 0.6,
          "line-width": 0.5,
        },
      },
    ];
    add(...high);
    top({
      state: c("map:blue:state"),
      stateAlpha: 0.6,
      nation: c("map:blue:state"),
      label: c("map:blue:label"),
      halo: c("map:blue:halo"),
      dash: true,
    });
  } else {
    fogKey = "golden";
    bg(c("map:golden:land"));
    tint(
      GOLDEN_M,
      [0, 1, 2, 3, 4, 5].map((i) => `map:golden:relief:${i}`),
    );
    wood(c("map:golden:wood"), 0.75);
    const sun = o.sun ?? { azimuth: 255, altitude: 18 };
    shade({
      dirs: [sun.azimuth],
      alts: [Math.max(8, sun.altitude)],
      shadows: [c("map:golden:shadow")],
      highlights: [c("map:golden:light")],
      exaggeration: 1,
      method: "combined",
    });
    water(c("map:golden:water"));
    rivers(c("map:golden:river"), 0.6);
    top({
      state: c("map:golden:state"),
      stateAlpha: 0.55,
      nation: c("map:golden:state"),
      label: c("map:golden:label"),
      halo: c("map:golden:halo"),
    });
  }

  const sky = c(`map:${fogKey}:fog-high`);
  const horizon = c(`map:${fogKey}:fog`);
  const haze = c(`map:${fogKey}:space`);
  const spec: Spec = {
    version: 8,
    name: `sswx-${id}`,
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sources,
    layers: L,
  };
  if (mb)
    spec.fog = {
      color: haze,
      "high-color": sky,
      "space-color": haze,
      "horizon-blend": o.terrain ? 0.1 : 0.06,
      "star-intensity": id === "golden-hour" || id === "storm-glass" ? 0.2 : 0,
    };
  else
    spec.sky = {
      "sky-color": sky,
      "horizon-color": horizon,
      "fog-color": haze,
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
    };
  if (id === "golden-hour")
    spec.light = { color: c("map:golden:sun"), intensity: 0.5 };
  return spec;
}
