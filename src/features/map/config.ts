import type { Colors } from "@/lib/colors/pick";
import type { MapSettings } from "@/lib/map/settings";

/**
 * Admin → Maps settings and the basemap colors. The root layout writes them into the page as
 * JSON (no JavaScript for pages without a map); a map reads them when it starts.
 */
export type MapConfigValue = {
  settings: MapSettings;
  colors: Colors;
  /** Fingerprints of the saved colors (`@/lib/colors/cv`). */
  cv?: string;
  mv?: string;
};
export const MAP_CONFIG_ID = "sswx-map-config";

// A save in the admin panel refreshes the page's copy in place, so the text is checked each time.
let memo: { text: string; value: MapConfigValue } | null = null;
export function readMapConfig(): MapConfigValue {
  try {
    const text = document.getElementById(MAP_CONFIG_ID)?.textContent;
    if (text && text !== memo?.text)
      memo = { text, value: JSON.parse(text) as MapConfigValue };
  } catch {
    /* fall through to the defaults */
  }
  return (
    memo?.value ?? {
      settings: { v: 1, default: "vip-gold", pages: {}, accent: {} },
      colors: {},
    }
  );
}
