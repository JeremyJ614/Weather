import { STYLE_META } from "./styles/meta";
import { styleFor, type MapSettings } from "@/lib/map/settings";
export { viewFor } from "@/lib/map/settings";
import type { StyleId } from "./styles/types";

/** Basemap code loaded only once a map starts (keeps it out of every page's first bundle). */
export { buildStyle } from "./styles";
export { setGlobe, setTerrain, startBasemap, swapBasemap } from "./basemap";

/** The style a map starts with: forced (previews, Satellite Studio), else Admin → Maps. */
export function firstStyle(
  page: string,
  forced: StyleId | undefined,
  settings: MapSettings,
): StyleId {
  return forced ?? styleFor(settings, page);
}

export const terrainByDefault = (s: StyleId) => STYLE_META[s].terrain;

/** The theme's accent as #rrggbb, when a style follows it. */
export function themeAccent(): string | undefined {
  const v = getComputedStyle(document.documentElement)
    .getPropertyValue("--accent")
    .trim();
  return /^#[0-9a-f]{6}$/i.test(v) ? v : undefined;
}
