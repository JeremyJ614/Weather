import "server-only";
import { cleanColors, type Colors } from "@/lib/colors/registry";
import { COLORS_TAG } from "@/lib/colors/server";
import {
  DEFAULT_MAP_SETTINGS,
  MAP_SETTINGS_TAG,
  cleanMapSettings,
  type MapSettings,
} from "./settings";

export type MapConfig = { settings: MapSettings; colors: Colors };

/**
 * The map settings and the basemap color overrides (only `map:` keys, so the layout stays
 * small), read with the public key through the shared data cache. Admin saves refresh it.
 */
export async function getMapConfig(): Promise<MapConfig> {
  const fallback = { settings: DEFAULT_MAP_SETTINGS, colors: {} };
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return fallback;
  try {
    const r = await fetch(
      `${url}/rest/v1/app_config?select=key,value&key=in.(map_settings,color_overrides)`,
      {
        headers: { apikey: key },
        next: { revalidate: 3600, tags: [MAP_SETTINGS_TAG, COLORS_TAG] },
      },
    );
    if (!r.ok) return fallback;
    const rows = (await r.json()) as { key: string; value: unknown }[];
    const all = cleanColors(
      rows.find((x) => x.key === "color_overrides")?.value,
    );
    const colors: Colors = {};
    for (const [k, v] of Object.entries(all))
      if (k.startsWith("map:")) colors[k] = v;
    return {
      settings: cleanMapSettings(
        rows.find((x) => x.key === "map_settings")?.value,
      ),
      colors,
    };
  } catch {
    return fallback;
  }
}
