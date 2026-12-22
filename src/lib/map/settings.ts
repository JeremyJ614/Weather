import {
  DEFAULT_STYLE,
  STYLE_IDS,
  savedStyle,
  type StyleId,
} from "@/features/map/styles/types";

/**
 * Admin → Maps (docs/13 §2.8): one app default basemap, an override per page, and which styles
 * follow the active theme's accent. Stored in app_config "map_settings".
 */
export type MapCamera = {
  center: [number, number];
  zoom: number;
  pitch: number;
  bearing: number;
};
/** How a page's map opens: 3D terrain, globe view, and the camera for each (owner-set). */
export type MapView = {
  terrain?: boolean;
  globe?: boolean;
  camera?: MapCamera;
  globeCamera?: MapCamera;
};
export type MapSettings = {
  v: 1;
  default: StyleId;
  pages: Record<string, StyleId>;
  accent: Partial<Record<StyleId, boolean>>;
  views?: Record<string, MapView>;
  /**
   * The national maps (UsMap, fix list 9): "flat" (the app's own drawing) or a basemap, per page,
   * with "*" for every national map without its own. Viewers no longer pick; the owner does.
   */
  national?: Record<string, NationalLook>;
  /** The Storm Replay maps' basemap (Chasing Log, tornado archive), set by the owner. */
  replay?: ReplayBase;
};
export type NationalLook = "flat" | StyleId;
export const REPLAY_BASES = [
  "dark",
  "black",
  "white",
  "topo",
  "satellite",
  "plain",
] as const;
export type ReplayBase = (typeof REPLAY_BASES)[number];
const isReplayBase = (v: unknown): v is ReplayBase =>
  (REPLAY_BASES as readonly unknown[]).includes(v);
const savedLook = (v: unknown): NationalLook | null =>
  v === "flat" ? v : savedStyle(v);

/** The pages with a national (US) map, for Admin → Maps. */
export const NATIONAL_PAGES: { id: string; label: string }[] = [
  { id: "spc-probability", label: "SPC Probability" },
  { id: "storm-chasing-outlook", label: "Storm Chasing Outlook" },
  { id: "mesoscale-discussions", label: "Mesoscale Discussions" },
  { id: "warnings-reports", label: "Warnings & Reports" },
  { id: "flooding-outlook", label: "Flooding Outlook" },
  { id: "winter-center", label: "Winter Center" },
  { id: "hazards-droughts", label: "Hazards & Droughts" },
  { id: "river-flood-gauges", label: "River Flood Gauges" },
  { id: "climatology", label: "Climatology" },
  { id: "climate-extremes", label: "Climate Extremes" },
  { id: "severe-weather-history", label: "Severe Weather History" },
  { id: "on-this-day", label: "On This Day" },
  { id: "star-gazing", label: "Star Gazing" },
  { id: "extras", label: "Extras and Weather Engines" },
  { id: "wx-games", label: "Weather Games" },
];

/** A national map's look: its page's own, else the "*" setting, else the flat map. */
export const nationalFor = (s: MapSettings, page: string): NationalLook =>
  s.national?.[page] ?? s.national?.["*"] ?? "flat";

export const MAP_SETTINGS_TAG = "map-settings";

export const DEFAULT_MAP_SETTINGS: MapSettings = {
  v: 1,
  default: DEFAULT_STYLE,
  pages: {},
  accent: {},
};

/**
 * Every page that draws a map. A page's id is the first part of its address (a map works it
 * out itself); add a row here when a page gets its first map.
 */
export const MAP_PAGES: {
  id: string;
  label: string;
  /** Where the page's map opens before the owner saves a view: [[lon, lat], zoom]. */
  at: [[number, number], number];
}[] = [
  { id: "home", label: "Homepage (Panorama)", at: [[-93.5, 36.4], 4.05] },
  { id: "radar-model-runs", label: "Radar & Model Runs", at: [[-96, 38], 3.4] },
  { id: "satellite-studio", label: "Satellite Studio", at: [[-91, 36.5], 3.2] },
  { id: "tropical-outlook", label: "Tropical Outlook", at: [[-62, 24], 2.6] },
  {
    id: "hazards-droughts",
    label: "Hazards & Droughts",
    at: [[-97, 38.5], 2.9],
  },
  { id: "flooding-outlook", label: "Flooding Outlook", at: [[-97, 38.5], 2.9] },
  { id: "fire-weather", label: "Fire Weather", at: [[-110, 40], 3] },
  { id: "winter-center", label: "Winter Center", at: [[-97, 39], 2.9] },
  { id: "earth-watch", label: "Earth Watch", at: [[0, 20], 1.4] },
  {
    id: "lightning-monitoring",
    label: "Lightning Monitoring",
    at: [[-96, 37], 3.3],
  },
  { id: "aurora-center", label: "Aurora Center", at: [[-100, 52], 2.4] },
  { id: "3d-soundings", label: "3D Soundings", at: [[-97, 38], 3.1] },
  { id: "climatology", label: "Climatology", at: [[-85, 25], 2.4] },
  { id: "chasing-log", label: "Chasing Log", at: [[-97.5, 37.5], 3.6] },
  {
    id: "disaster-response",
    label: "Disaster Response",
    at: [[-97.5, 36.5], 5.6],
  },
  { id: "extras", label: "Extras and Weather Engines", at: [[-96, 38.5], 3.2] },
  {
    id: "hazards-droughts:outages",
    label: "Hazards & Droughts · Power Outages",
    at: [[-96.5, 38.5], 3.2],
  },
];

const PAGE_ID = /^[a-z0-9-]{1,60}(:[a-z0-9-]{1,40})?$/;

const num = (v: unknown, lo: number, hi: number) =>
  typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : null;
function cleanCamera(raw: unknown): MapCamera | undefined {
  const r = (raw ?? {}) as Record<string, unknown>;
  const c = Array.isArray(r.center) ? r.center : [];
  const lon = num(c[0], -180, 180);
  const lat = num(c[1], -85, 85);
  const zoom = num(r.zoom, 0, 22);
  if (lon === null || lat === null || zoom === null) return undefined;
  return {
    center: [Math.round(lon * 1e4) / 1e4, Math.round(lat * 1e4) / 1e4],
    zoom: Math.round(zoom * 100) / 100,
    pitch: num(r.pitch, 0, 85) ?? 0,
    bearing: num(r.bearing, -180, 180) ?? 0,
  };
}
export function cleanView(raw: unknown): MapView {
  const r = (raw ?? {}) as Record<string, unknown>;
  const v: MapView = {};
  if (typeof r.terrain === "boolean") v.terrain = r.terrain;
  if (typeof r.globe === "boolean") v.globe = r.globe;
  const c = cleanCamera(r.camera);
  if (c) v.camera = c;
  const g = cleanCamera(r.globeCamera);
  if (g) v.globeCamera = g;
  return v;
}

/** Keeps only known styles and well-formed page ids. */
export function cleanMapSettings(raw: unknown): MapSettings {
  const r = (raw ?? {}) as Record<string, unknown>;
  const pages: Record<string, StyleId> = {};
  if (r.pages && typeof r.pages === "object")
    for (const [k, v] of Object.entries(r.pages as Record<string, unknown>)) {
      const id = savedStyle(v);
      if (id && PAGE_ID.test(k)) pages[k] = id;
    }
  const accent: MapSettings["accent"] = {};
  if (r.accent && typeof r.accent === "object")
    for (const id of STYLE_IDS)
      if ((r.accent as Record<string, unknown>)[id] === true) accent[id] = true;
  const views: Record<string, MapView> = {};
  if (r.views && typeof r.views === "object")
    for (const [k, v] of Object.entries(r.views as Record<string, unknown>)) {
      if (!PAGE_ID.test(k)) continue;
      const cv = cleanView(v);
      if (Object.keys(cv).length) views[k] = cv;
    }
  const national: Record<string, NationalLook> = {};
  if (r.national && typeof r.national === "object")
    for (const [k, v] of Object.entries(
      r.national as Record<string, unknown>,
    )) {
      const look = savedLook(v);
      if (look && (k === "*" || PAGE_ID.test(k))) national[k] = look;
    }
  return {
    v: 1,
    default: savedStyle(r.default) ?? DEFAULT_STYLE,
    pages,
    accent,
    ...(Object.keys(views).length ? { views } : {}),
    ...(Object.keys(national).length ? { national } : {}),
    ...(isReplayBase(r.replay) ? { replay: r.replay } : {}),
  };
}

/** The view a page opens with (its own, else its parent page's). */
export const viewFor = (s: MapSettings, page: string): MapView =>
  s.views?.[page] ?? s.views?.[page.split(":")[0]] ?? {};

/** The look of a page's map, national or full: what the color editor draws its previews on. */
export const lookFor = (s: MapSettings, page: string): NationalLook =>
  NATIONAL_PAGES.some((p) => p.id === page)
    ? nationalFor(s, page)
    : styleFor(s, page);

/** The style a page starts with: the page's own setting, else the app default. */
export const styleFor = (s: MapSettings, page: string): StyleId =>
  s.pages[page] ?? s.pages[page.split(":")[0]] ?? s.default;
