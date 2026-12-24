/** The basemaps a map can use (Fix list #43; docs/archive/13-FIX-LIST-43-SPEC.md §2). */
export const STYLE_IDS = [
  "vip-gold",
  "golden-slate",
  "data-glass",
  "satellite-3d",
  "satellite-night",
  "dot-matrix",
  "night-lights",
  "goes",
  "storm-gray",
  "titanium",
  "true-earth",
  "paper-relief",
  "golden-hour",
] as const;
export type StyleId = (typeof STYLE_IDS)[number];
export const DEFAULT_STYLE: StyleId = "vip-gold";

export const isStyleId = (v: unknown): v is StyleId =>
  typeof v === "string" && (STYLE_IDS as readonly string[]).includes(v);

/** Basemaps taken out on 2026-12-22 and the one that took each one's place (W1). */
const MOVED: Record<string, StyleId> = {
  classic: "storm-gray",
  "storm-glass": "storm-gray",
  blueprint: "titanium",
};
/** A saved basemap choice as it stands today: a retired one becomes its successor, else null. */
export const savedStyle = (v: unknown): StyleId | null =>
  isStyleId(v) ? v : typeof v === "string" ? (MOVED[v] ?? null) : null;

/** The name each basemap goes by in pickers (the descriptions live in ./meta). */
export const STYLE_LABEL: Record<StyleId, string> = {
  "vip-gold": "VIP Gold",
  "golden-slate": "Golden Slate",
  "data-glass": "Data Glass",
  "satellite-3d": "Satellite 3D",
  "satellite-night": "Satellite (night tint)",
  "dot-matrix": "Dot Matrix",
  "night-lights": "Night Lights",
  goes: "GOES-19 satellite",
  "storm-gray": "Storm Gray",
  titanium: "Titanium",
  "true-earth": "True Earth",
  "paper-relief": "Paper Relief",
  "golden-hour": "Golden Hour",
};

/**
 * The open basemaps (session 2, Z1): built only from free data (OpenFreeMap vectors, AWS
 * Terrarium elevation, EOX and USGS imagery), identical on MapLibre and Mapbox, so choosing one
 * never spends a Mapbox load.
 */
export const OPEN_STYLES = [
  "storm-gray",
  "titanium",
  "true-earth",
  "paper-relief",
  "golden-hour",
] as const;
export type OpenStyleId = (typeof OPEN_STYLES)[number];
export const isOpenStyle = (v: unknown): v is OpenStyleId =>
  typeof v === "string" && (OPEN_STYLES as readonly string[]).includes(v);

/** How far 3D terrain stretches each basemap (the default is 1.45). */
export const TERRAIN_STRETCH: Partial<Record<StyleId, number>> = {
  "storm-gray": 1.5,
  titanium: 1.6,
  "true-earth": 1.25,
  "paper-relief": 1.3,
  "golden-hour": 1.2,
};

/** A style document either map library accepts (cast at the call site). */
export type Layer = { id: string; type: string; [k: string]: unknown };
export type Spec = {
  version: 8;
  name?: string;
  glyphs?: string;
  sources: Record<string, Record<string, unknown>>;
  layers: Layer[];
  fog?: Record<string, unknown>;
  sky?: Record<string, unknown>;
  light?: Record<string, unknown>;
};

export type StyleOpts = {
  /** 3D terrain (set by the map after load; the style only carries its source). */
  terrain?: boolean;
  /** GOES: dim the clouds so weather data reads on top. */
  readable?: boolean;
  /** The theme accent, when this style follows it (Admin → Maps). */
  accent?: string;
  /** GOES frame time (ISO, on a 10-minute step) or "default" for the newest. */
  time?: string;
  /** Golden Hour: the sun's compass bearing and height (degrees), for its raking light. */
  sun?: { azimuth: number; altitude: number };
  /** Narrow screens get a smaller label set. */
  phone?: boolean;
  /** No hills: not one elevation file is loaded (a film that crosses whole states). */
  flat?: boolean;
};

/**
 * Page layers without their own `beforeId` that aren't symbols or circles go right under this
 * (hidden) layer, so borders, the coast glow and town names stay on top of weather data.
 */
export const DATA_ANCHOR = "sswx-data-anchor";
/** Raster DEM source the map uses for 3D terrain (styles that offer it). */
export const TERRAIN_SOURCE = "sswx-dem3d";
