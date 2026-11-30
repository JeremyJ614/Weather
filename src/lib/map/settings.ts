import {
  DEFAULT_STYLE,
  STYLE_IDS,
  isStyleId,
  type StyleId,
} from "@/features/map/styles/types";

/**
 * Admin → Maps (docs/13 §2.8): one app default basemap, an override per page, and which styles
 * follow the active theme's accent. Stored in app_config "map_settings".
 */
export type MapSettings = {
  v: 1;
  default: StyleId;
  pages: Record<string, StyleId>;
  accent: Partial<Record<StyleId, boolean>>;
};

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
export const MAP_PAGES: { id: string; label: string }[] = [
  { id: "radar-model-runs", label: "Radar & Model Runs" },
  { id: "satellite-studio", label: "Satellite Studio" },
  { id: "tropical-outlook", label: "Tropical Outlook" },
  { id: "hazards-droughts", label: "Hazards & Droughts" },
  { id: "flooding-outlook", label: "Flooding Outlook" },
  { id: "fire-weather", label: "Fire Weather" },
  { id: "winter-center", label: "Winter Center" },
  { id: "earth-watch", label: "Earth Watch" },
  { id: "lightning-monitoring", label: "Lightning Monitoring" },
  { id: "aurora-center", label: "Aurora Center" },
  { id: "3d-soundings", label: "3D Soundings" },
  { id: "traffic-cameras", label: "Traffic Cameras" },
  { id: "climatology", label: "Climatology" },
  { id: "chasing-log", label: "Chasing Log" },
  { id: "disaster-response", label: "Disaster Response" },
  { id: "extras", label: "Extras and Weather Engines" },
];

const PAGE_ID = /^[a-z0-9-]{1,60}(:[a-z0-9-]{1,40})?$/;

/** Keeps only known styles and well-formed page ids. */
export function cleanMapSettings(raw: unknown): MapSettings {
  const r = (raw ?? {}) as Record<string, unknown>;
  const pages: Record<string, StyleId> = {};
  if (r.pages && typeof r.pages === "object")
    for (const [k, v] of Object.entries(r.pages as Record<string, unknown>))
      if (PAGE_ID.test(k) && isStyleId(v)) pages[k] = v;
  const accent: MapSettings["accent"] = {};
  if (r.accent && typeof r.accent === "object")
    for (const id of STYLE_IDS)
      if ((r.accent as Record<string, unknown>)[id] === true) accent[id] = true;
  return {
    v: 1,
    default: isStyleId(r.default) ? r.default : DEFAULT_STYLE,
    pages,
    accent,
  };
}

/** The style a page starts with: the page's own setting, else the app default. */
export const styleFor = (s: MapSettings, page: string): StyleId =>
  s.pages[page] ?? s.pages[page.split(":")[0]] ?? s.default;
