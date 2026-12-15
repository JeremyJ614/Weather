import { STYLE_META } from "./styles/meta";
import { styleFor, type MapSettings } from "@/lib/map/settings";
export { viewFor } from "@/lib/map/settings";
import type { StyleId, StyleOpts } from "./styles/types";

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

/**
 * Golden Hour's light follows the real sun for this place and time (by day); at night it keeps
 * its sunset default. Loaded with the basemap code so the astronomy stays out of the map bundle.
 */
export async function liveSun(
  lng: number,
  lat: number,
  now = new Date(),
): Promise<StyleOpts["sun"]> {
  const { sunPosition } = await import("@/lib/sky/astro");
  const p = sunPosition(now, lat, lng);
  if (p.altitude < 2) return undefined;
  return { azimuth: p.azimuth, altitude: Math.min(35, p.altitude) };
}
