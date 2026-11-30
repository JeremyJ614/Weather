import type { Colors } from "@/lib/colors/pick";
import type { MapSettings } from "@/lib/map/settings";

/**
 * Admin → Maps settings and the basemap colors. The root layout writes them into the page as
 * JSON (no JavaScript for pages without a map); a map reads them when it starts.
 */
export type MapConfigValue = { settings: MapSettings; colors: Colors };
export const MAP_CONFIG_ID = "sswx-map-config";

let memo: MapConfigValue | null = null;
export function readMapConfig(): MapConfigValue {
  if (memo) return memo;
  try {
    const el = document.getElementById(MAP_CONFIG_ID);
    if (el?.textContent) memo = JSON.parse(el.textContent) as MapConfigValue;
  } catch {
    /* fall through to the defaults */
  }
  return (
    memo ?? {
      settings: { v: 1, default: "vip-gold", pages: {}, accent: {} },
      colors: {},
    }
  );
}
