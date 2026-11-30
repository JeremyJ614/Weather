import { styleFor, type MapSettings } from "@/lib/map/settings";
import { STYLE_META, isStyleId, type StyleId } from "./styles/types";

/** Basemap code loaded only once a map starts (keeps it out of every page's first bundle). */
export { buildStyle } from "./styles";
export { setGlobe, setTerrain, startBasemap, swapBasemap } from "./basemap";

const KEY = "sswx-map-style:";

/** The style a map starts with: forced, else the viewer's pick here, else Admin → Maps. */
export function firstStyle(
  page: string,
  forced: StyleId | undefined,
  settings: MapSettings,
): StyleId {
  if (forced) return forced;
  try {
    const v = localStorage.getItem(KEY + page);
    if (isStyleId(v)) return v;
  } catch {
    /* private mode */
  }
  return styleFor(settings, page);
}

export function rememberStyle(page: string, s: StyleId) {
  try {
    localStorage.setItem(KEY + page, s);
  } catch {
    /* private mode */
  }
}

export const terrainByDefault = (s: StyleId) => STYLE_META[s].terrain;

/** The theme's accent as #rrggbb, when a style follows it. */
export function themeAccent(): string | undefined {
  const v = getComputedStyle(document.documentElement)
    .getPropertyValue("--accent")
    .trim();
  return /^#[0-9a-f]{6}$/i.test(v) ? v : undefined;
}
