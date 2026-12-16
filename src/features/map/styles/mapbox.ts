import type { Colors } from "@/lib/colors/pick";
import { DOT_M, HYPSO_M, mapColor, rgba } from "./palette";
import { dotLayers, dotSources } from "./dots";
import { goesPaint } from "@/lib/sat/bands";
export { goesPaint };
import {
  DATA_ANCHOR,
  TERRAIN_SOURCE,
  type Layer,
  type Spec,
  type StyleId,
  type StyleOpts,
} from "./types";

/**
 * Mapbox GL styles for each basemap, ported from the tested prototype
 * (docs/prototypes/fix43/web/pro.html and wc.html). Order matters: base, relief, water,
 * then the data anchor (page layers go here), then borders, glow and labels.
 */
const TERRARIUM =
  "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
const BLACK_MARBLE =
  "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png";
export const gibsGoes = (layer: string, time = "default") =>
  `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${layer}/default/${time}/GoogleMapsCompatible_Level7/{z}/{y}/{x}.png`;

const US_VIEW = ["match", ["get", "worldview"], ["all", "US"], true, false];
const NOT_US = ["all", US_VIEW, ["!=", ["get", "iso_3166_1"], "US"]];
const US_POLY = ["all", ["==", ["get", "iso_3166_1"], "US"], US_VIEW];
const NOT_MARITIME = ["!=", ["get", "maritime"], "true"];
const usAdmin = (lvl: number) => [
  "all",
  ["==", ["get", "admin_level"], lvl],
  NOT_MARITIME,
  US_VIEW,
  ["==", ["get", "iso_3166_1"], "US"],
];
const zoom = (...stops: number[]) => [
  "interpolate",
  ["linear"],
  ["zoom"],
  ...stops,
];

/** The Terrain-DEM source the map turns into 3D terrain. */
const dem3d = {
  type: "raster-dem",
  url: "mapbox://mapbox.mapbox-terrain-dem-v1",
  tileSize: 512,
  maxzoom: 14,
};

type Look = {
  accent: string;
  state: string;
  stateAlpha: number;
  nation?: string;
  glowAlpha: number;
  label: string;
  halo: string;
  /** Dot Matrix / Night Lights: a rim around the US instead of the VIP coast line. */
  rim?: boolean;
  caps?: boolean;
};

/** Borders, coast glow and town names, shared by every style (on top of page data). */
function topLayers(L: Layer[], k: Look, o: StyleOpts) {
  L.push({
    id: DATA_ANCHOR,
    type: "background",
    layout: { visibility: "none" },
    paint: { "background-opacity": 0 },
  });
  if (!k.rim)
    L.push({
      id: "county",
      type: "line",
      source: "mb",
      "source-layer": "admin",
      minzoom: 5,
      filter: usAdmin(2),
      paint: { "line-color": rgba(k.accent, 0.12), "line-width": 0.5 },
    });
  L.push({
    id: "state",
    type: "line",
    source: "mb",
    "source-layer": "admin",
    filter: usAdmin(1),
    layout: { "line-join": "round" },
    paint: {
      "line-color": rgba(k.state, k.stateAlpha),
      "line-width": k.rim ? 1.2 : zoom(3, 0.6, 8, 1.3, 12, 2),
    },
  });
  if (k.nation)
    L.push({
      id: "nation",
      type: "line",
      source: "mb",
      "source-layer": "admin",
      filter: ["all", ["==", ["get", "admin_level"], 0], NOT_MARITIME, US_VIEW],
      paint: {
        "line-color": rgba(k.nation, 0.7),
        "line-width": zoom(3, 0.8, 8, 1.6),
      },
    });
  L.push({
    id: "coast-glow",
    type: "line",
    source: "mb",
    "source-layer": "country_boundaries",
    filter: US_POLY,
    paint: k.rim
      ? {
          "line-color": k.accent,
          "line-opacity": zoom(5, 0.22, 8, 0.1),
          "line-width": zoom(5, 9, 8, 4),
          "line-blur": 5,
        }
      : {
          "line-color": k.accent,
          // Thins and fades past zoom 5 so sounds and bays never read as a data band.
          "line-opacity": zoom(5, k.glowAlpha, 8, k.glowAlpha * 0.35),
          "line-width": zoom(2, 3, 4, 5, 6, 4, 8, 2),
          "line-blur": zoom(2, 2.5, 4, 4, 6, 3, 8, 1.5),
        },
  });
  L.push({
    id: "coast",
    type: "line",
    source: "mb",
    "source-layer": "country_boundaries",
    filter: US_POLY,
    layout: { "line-join": "round" },
    paint: k.rim
      ? { "line-color": k.accent, "line-opacity": 0.78, "line-width": 1.8 }
      : {
          "line-color": k.accent,
          "line-width": zoom(2, 0.6, 4, 0.9, 10, 1.2),
          "line-opacity": zoom(5, 0.95, 8, 0.6),
        },
  });
  const place = (rank: number) => [
    "all",
    ["match", ["get", "type"], ["city", "town", "village"], true, false],
    ["<=", ["get", "symbolrank"], rank],
    ["==", ["get", "iso_3166_1"], "US"],
    US_VIEW,
  ];
  const tiers: [string, number, number, number][] = o.phone
    ? [
        ["c-a", 0, 6, 6],
        ["c-b", 6, 9, 11],
        ["c-c", 9, 24, 16],
      ]
    : [
        ["c-a", 0, 6, 8],
        ["c-b", 6, 9, 12],
        ["c-c", 9, 24, 16],
      ];
  if (k.caps)
    L.push({
      id: "town-dots",
      type: "circle",
      source: "mb",
      "source-layer": "place_label",
      filter: place(o.phone ? 6 : 8),
      maxzoom: 9,
      paint: {
        "circle-radius": 3,
        "circle-color": k.label,
        "circle-stroke-color": rgba(k.halo, 0.85),
        "circle-stroke-width": 1.5,
      },
    });
  for (const [id, mn, mx, r] of tiers)
    L.push({
      id,
      type: "symbol",
      source: "mb",
      "source-layer": "place_label",
      minzoom: mn,
      maxzoom: mx,
      filter: place(r),
      layout: {
        "text-field": k.caps
          ? ["upcase", ["get", "name_en"]]
          : ["get", "name_en"],
        // Mapbox's font server has no Noto Sans (404 blanks the labels); DIN Pro Bold it has.
        "text-font": k.caps
          ? ["DIN Pro Bold", "Arial Unicode MS Bold"]
          : ["DIN Pro Medium", "Arial Unicode MS Regular"],
        "text-size": k.caps ? 11.5 : zoom(3, 11, 8, 13, 13, 16),
        ...(k.caps
          ? {
              "text-letter-spacing": 0.2,
              "text-anchor": "top",
              "text-offset": [0, 0.55],
            }
          : {}),
        "text-padding": 12,
        "symbol-sort-key": ["get", "symbolrank"],
      },
      paint: {
        "text-color": k.label,
        "text-halo-color": k.caps ? rgba(k.halo, 0.9) : k.halo,
        "text-halo-width": k.caps ? 1.8 : 1.5,
        "text-halo-blur": 0.4,
      },
    });
}

type Light = {
  /** Terrain strength flat on the map and in 3D (Mapbox rejects values above 1). */
  flat?: number;
  tilted?: number;
  /** The shaded side's tint, and the soft light from the south. */
  accent?: string;
  fill?: string;
};

/** Mountain light from three directions, plus a wide soft relief at national zoom. */
function relief(L: Layer[], highlight: string, o: StyleOpts, k: Light = {}) {
  const ex = o.terrain ? (k.tilted ?? 0.55) : (k.flat ?? 0.75);
  if (!o.terrain)
    L.push({
      id: "relief-wide",
      type: "hillshade",
      source: "dem",
      maxzoom: 7,
      paint: {
        "hillshade-exaggeration": zoom(2, 1, 6.5, 0),
        "hillshade-illumination-direction": 300,
        "hillshade-illumination-anchor": "map",
        "hillshade-shadow-color": "rgba(0,0,0,0.85)",
        "hillshade-highlight-color": highlight,
        "hillshade-accent-color": "rgba(0,0,0,0)",
      },
    });
  const lights: [number, string, string, string, number][] = [
    [315, "rgba(0,0,0,0.80)", highlight, k.accent ?? "#121732", ex],
    [
      200,
      "rgba(0,0,0,0.30)",
      k.fill ?? "rgba(0,0,0,0)",
      "rgba(0,0,0,0)",
      ex * 0.6,
    ],
    [
      60,
      "rgba(0,0,0,0.18)",
      "rgba(255,255,255,0.05)",
      "rgba(0,0,0,0)",
      ex * 0.4,
    ],
  ];
  lights.forEach(([dir, shadow, hi, accent, e], i) =>
    L.push({
      id: `relief-${i}`,
      type: "hillshade",
      source: "dem",
      paint: {
        "hillshade-illumination-direction": dir,
        "hillshade-illumination-anchor": "map",
        "hillshade-shadow-color": shadow,
        "hillshade-highlight-color": hi,
        "hillshade-accent-color": accent,
        // Mapbox rejects values above 1.
        "hillshade-exaggeration": Math.min(1, e),
      },
    }),
  );
}

export function mapboxStyle(
  id: Exclude<StyleId, "classic">,
  colors: Colors | undefined,
  o: StyleOpts,
): Spec {
  const c = (key: string) => mapColor(colors, key, o.accent);
  const sources: Spec["sources"] = {
    mb: {
      type: "vector",
      url: "mapbox://mapbox.mapbox-streets-v8,mapbox.country-boundaries-v1,mapbox.mapbox-terrain-v2",
    },
    [TERRAIN_SOURCE]: dem3d,
  };
  const L: Layer[] = [];
  const bg = (color: string) =>
    L.push({
      id: "bg",
      type: "background",
      paint: { "background-color": color },
    });
  let fog: Spec["fog"] = {
    color: c("map:vip:fog"),
    "high-color": c("map:vip:fog-high"),
    "space-color": c("map:vip:space"),
    "horizon-blend": o.terrain ? 0.1 : 0.06,
    "star-intensity": 0.32,
  };

  if (id === "vip-gold") {
    sources.dem = { ...dem3d };
    sources.elev = {
      type: "raster",
      tiles: [TERRARIUM],
      tileSize: 256,
      maxzoom: 13,
    };
    bg(c("map:vip:land"));
    L.push({
      id: "hypso",
      type: "raster",
      source: "elev",
      paint: {
        "raster-color": [
          "interpolate",
          ["linear"],
          ["raster-value"],
          ...HYPSO_M.flatMap((m, i) => [m, c(`map:vip:hypso:${i}`)]),
        ],
        "raster-color-mix": [255 * 256, 255, 255 / 256, -32768],
        "raster-color-range": [HYPSO_M[0], HYPSO_M[HYPSO_M.length - 1]],
        "raster-resampling": "linear",
      },
    });
    relief(L, rgba(c("map:vip:highlight"), 0.3), o);
    L.push({
      id: "water",
      type: "fill",
      source: "mb",
      "source-layer": "water",
      paint: { "fill-color": c("map:vip:water") },
    });
    L.push({
      id: "mask",
      type: "fill",
      source: "mb",
      "source-layer": "country_boundaries",
      filter: NOT_US,
      paint: { "fill-color": c("map:vip:mask"), "fill-opacity": 0.5 },
    });
    if (o.terrain)
      L.push({
        id: "rivers3d",
        type: "line",
        source: "mb",
        "source-layer": "waterway",
        paint: {
          "line-color": c("map:vip:water"),
          "line-width": zoom(8, 1, 13, 3),
        },
      });
    topLayers(
      L,
      {
        accent: c("map:vip:accent"),
        state: c("map:vip:state"),
        stateAlpha: 0.62,
        nation: c("map:vip:nation"),
        glowAlpha: 0.55,
        label: c("map:vip:label"),
        halo: c("map:vip:halo"),
      },
      o,
    );
  } else if (id === "golden-slate") {
    // Land is one warm slate; all the character is sculpted light (Mapbox's 512 px terrain, to
    // zoom 14) on black water, so the relief, not a tint, reads as the ground.
    sources.dem = { ...dem3d };
    bg(c("map:slate:land"));
    relief(L, rgba(c("map:slate:highlight"), 0.5), o, {
      flat: 1,
      tilted: 0.8,
      accent: c("map:slate:shade"),
      fill: rgba(c("map:slate:glow"), 0.1),
    });
    L.push({
      id: "water",
      type: "fill",
      source: "mb",
      "source-layer": "water",
      paint: { "fill-color": c("map:slate:water") },
    });
    L.push({
      id: "mask",
      type: "fill",
      source: "mb",
      "source-layer": "country_boundaries",
      filter: NOT_US,
      paint: { "fill-color": c("map:slate:mask"), "fill-opacity": 0.5 },
    });
    if (o.terrain)
      L.push({
        id: "rivers3d",
        type: "line",
        source: "mb",
        "source-layer": "waterway",
        paint: {
          "line-color": c("map:slate:water"),
          "line-width": zoom(8, 1, 13, 3),
        },
      });
    topLayers(
      L,
      {
        accent: c("map:slate:accent"),
        state: c("map:slate:state"),
        stateAlpha: 0.7,
        nation: c("map:slate:nation"),
        glowAlpha: 0.6,
        label: c("map:slate:label"),
        halo: c("map:slate:halo"),
      },
      o,
    );
    fog = {
      color: c("map:slate:fog"),
      "high-color": c("map:slate:fog-high"),
      "space-color": c("map:slate:space"),
      "horizon-blend": o.terrain ? 0.1 : 0.06,
      "star-intensity": 0.3,
    };
  } else if (id === "data-glass") {
    // Near black glass: a whisper of terrain light, hairline state lines with a soft halo, roads
    // only once zoomed in and quiet labels, so the data on top is the brightest thing.
    sources.dem = { ...dem3d };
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
    L.push({
      id: "water",
      type: "fill",
      source: "mb",
      "source-layer": "water",
      paint: { "fill-color": c("map:glass:water") },
    });
    L.push({
      id: "mask",
      type: "fill",
      source: "mb",
      "source-layer": "country_boundaries",
      filter: NOT_US,
      paint: { "fill-color": c("map:glass:mask"), "fill-opacity": 0.55 },
    });
    L.push({
      id: "roads",
      type: "line",
      source: "mb",
      "source-layer": "road",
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
      source: "mb",
      "source-layer": "admin",
      filter: usAdmin(1),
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
        nation: c("map:glass:nation"),
        glowAlpha: 0.28,
        label: c("map:glass:label"),
        halo: c("map:glass:halo"),
      },
      o,
    );
    L.push({
      id: "region",
      type: "symbol",
      source: "mb",
      "source-layer": "place_label",
      maxzoom: 7,
      filter: [
        "all",
        ["==", ["get", "class"], "state"],
        ["==", ["get", "iso_3166_1"], "US"],
      ],
      layout: {
        "text-field": [
          "upcase",
          ["coalesce", ["get", "name_en"], ["get", "name"]],
        ],
        "text-font": ["DIN Pro Medium", "Arial Unicode MS Regular"],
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
    fog = {
      color: c("map:glass:fog"),
      "high-color": c("map:glass:fog-high"),
      "space-color": c("map:glass:space"),
      "horizon-blend": o.terrain ? 0.1 : 0.05,
      "star-intensity": 0.2,
    };
  } else if (id === "satellite-3d" || id === "satellite-night") {
    sources.sat = {
      type: "raster",
      url: "mapbox://mapbox.satellite",
      tileSize: 512,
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
              "raster-resampling": "linear",
            }
          : { "raster-resampling": "linear", "raster-contrast": 0.05 },
    });
    topLayers(
      L,
      {
        accent: c("map:sat:accent"),
        state: c("map:sat:state"),
        stateAlpha: 0.6,
        nation: c("map:sat:state"),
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
    L.push({
      id: "neighbors",
      type: "fill",
      source: "mb",
      "source-layer": "country_boundaries",
      filter: NOT_US,
      paint: { "fill-color": c("map:dots:land"), "fill-opacity": 0.35 },
    });
    L.push(
      ...dotLayers(
        [
          "interpolate",
          ["linear"],
          ["get", "e"],
          ...DOT_M.flatMap((m, i) => [m, c(`map:dots:dot:${i}`)]),
        ],
        c("map:dots:land"),
      ),
    );
    L.push({
      id: "water",
      type: "fill",
      source: "mb",
      "source-layer": "water",
      paint: { "fill-color": dbg },
    });
    if (o.terrain)
      L.push({
        id: "dots3d",
        type: "line",
        source: "mb",
        "source-layer": "contour",
        layout: { "line-cap": "round" },
        paint: {
          "line-color": c("map:dots:accent"),
          "line-opacity": 0.5,
          "line-width": 1.6,
          "line-dasharray": [0.1, 2.2],
        },
      });
    topLayers(
      L,
      {
        accent: c("map:dots:accent"),
        state: c("map:dots:state"),
        stateAlpha: 0.14,
        glowAlpha: 0.22,
        label: c("map:dots:label"),
        halo: dbg,
        rim: true,
        caps: true,
      },
      o,
    );
    fog = {
      color: dbg,
      "high-color": rgba(c("map:dots:accent"), 0.25),
      "space-color": "#020205",
      "horizon-blend": 0.08,
      "star-intensity": 0.3,
    };
  } else if (id === "night-lights") {
    sources.lights = {
      type: "raster",
      tiles: [BLACK_MARBLE],
      tileSize: 256,
      maxzoom: 8,
    };
    const lbg = c("map:lights:bg"),
      accent = c("map:lights:accent");
    bg(lbg);
    L.push({
      id: "neighbors",
      type: "fill",
      source: "mb",
      "source-layer": "country_boundaries",
      filter: NOT_US,
      paint: { "fill-color": c("map:lights:land"), "fill-opacity": 0.5 },
    });
    L.push({
      id: "land",
      type: "fill",
      source: "mb",
      "source-layer": "country_boundaries",
      filter: US_POLY,
      paint: { "fill-color": c("map:lights:land") },
    });
    L.push({
      id: "lights",
      type: "raster",
      source: "lights",
      paint: {
        "raster-color": [
          "interpolate",
          ["linear"],
          ["raster-value"],
          0,
          "rgba(0,0,0,0)",
          0.12,
          "rgba(0,0,0,0)",
          0.25,
          rgba(accent, 0.35),
          0.55,
          rgba(accent, 0.85),
          0.9,
          c("map:lights:core"),
        ],
        "raster-color-mix": [0.3, 0.59, 0.11, 0],
        "raster-color-range": [0, 1],
        "raster-resampling": "linear",
      },
    });
    L.push({
      id: "mask-out",
      type: "fill",
      source: "mb",
      "source-layer": "country_boundaries",
      filter: NOT_US,
      paint: { "fill-color": lbg, "fill-opacity": 0.72 },
    });
    L.push({
      id: "water",
      type: "fill",
      source: "mb",
      "source-layer": "water",
      paint: { "fill-color": lbg },
    });
    topLayers(
      L,
      {
        accent,
        state: c("map:lights:state"),
        stateAlpha: 0.2,
        glowAlpha: 0.22,
        label: c("map:lights:label"),
        halo: lbg,
        rim: true,
        caps: true,
      },
      o,
    );
    fog = {
      color: lbg,
      "high-color": rgba(accent, 0.25),
      "space-color": "#020205",
      "horizon-blend": 0.08,
      "star-intensity": 0.3,
    };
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
        nation: c("map:goes:state"),
        glowAlpha: 0.35,
        label: c("map:goes:label"),
        halo: c("map:goes:casing"),
      },
      o,
    );
  }
  return {
    version: 8,
    name: `sswx-${id}`,
    glyphs: "mapbox://fonts/mapbox/{fontstack}/{range}.pbf",
    sources,
    layers: L,
    fog,
  };
}
