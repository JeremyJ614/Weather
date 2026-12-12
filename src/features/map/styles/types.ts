/** The basemaps a map can use (Fix list #43; docs/13-FIX-LIST-43-SPEC.md §2). */
export const STYLE_IDS = [
  "vip-gold",
  "golden-slate",
  "satellite-3d",
  "satellite-night",
  "dot-matrix",
  "night-lights",
  "goes",
  "classic",
] as const;
export type StyleId = (typeof STYLE_IDS)[number];
export const DEFAULT_STYLE: StyleId = "vip-gold";

export const isStyleId = (v: unknown): v is StyleId =>
  typeof v === "string" && (STYLE_IDS as readonly string[]).includes(v);

export const STYLE_META: Record<
  StyleId,
  { label: string; desc: string; terrain: boolean }
> = {
  "vip-gold": {
    label: "VIP Gold",
    desc: "Elevation tint, mountain light and a gold coast glow",
    terrain: false,
  },
  "golden-slate": {
    label: "Golden Slate",
    desc: "Warm dark slate, strongly sculpted relief, black water and a gold coast glow",
    terrain: false,
  },
  "satellite-3d": {
    label: "Satellite 3D",
    desc: "Aerial imagery draped on 3D terrain",
    terrain: true,
  },
  "satellite-night": {
    label: "Satellite (night tint)",
    desc: "Satellite imagery dimmed to sit under weather data",
    terrain: false,
  },
  "dot-matrix": {
    label: "Dot Matrix",
    desc: "An even grid of dots colored by elevation",
    terrain: false,
  },
  "night-lights": {
    label: "Night Lights",
    desc: "NASA city lights glowing over a dark land",
    terrain: false,
  },
  goes: {
    label: "GOES-19 satellite",
    desc: "Live clouds from GOES-East, updated every 10 minutes",
    terrain: false,
  },
  classic: {
    label: "Classic dark",
    desc: "The plain dark map",
    terrain: false,
  },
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
  /** Narrow screens get a smaller label set. */
  phone?: boolean;
};

/**
 * Page layers without their own `beforeId` that aren't symbols or circles go right under this
 * (hidden) layer, so borders, the coast glow and town names stay on top of weather data.
 */
export const DATA_ANCHOR = "sswx-data-anchor";
/** Raster DEM source the map uses for 3D terrain (styles that offer it). */
export const TERRAIN_SOURCE = "sswx-dem3d";
