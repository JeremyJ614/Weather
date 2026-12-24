import "server-only";
import { createHash } from "node:crypto";
import { cleanColors, type Colors } from "@/lib/colors/registry";
import { COLORS_TAG } from "@/lib/colors/server";
import {
  DEFAULT_MAP_SETTINGS,
  MAP_SETTINGS_TAG,
  cleanMapSettings,
  type MapSettings,
} from "./settings";
import { TAGGED } from "@/lib/cacheTimes";

export type MapConfig = {
  settings: MapSettings;
  colors: Colors;
  /** Fingerprints of the saved colors, and of the model maps' alone (`@/lib/colors/cv`). */
  cv?: string;
  mv?: string;
};

const mark = (all: Colors, models: boolean) => {
  const own = Object.keys(all)
    .filter((k) => k.startsWith("model:") === models)
    .sort()
    .map((k) => `${k}=${all[k]}`);
  return own.length
    ? createHash("sha1").update(own.join()).digest("base64url").slice(0, 7)
    : undefined;
};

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
        next: { revalidate: TAGGED, tags: [MAP_SETTINGS_TAG, COLORS_TAG] },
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
      cv: mark(all, false),
      mv: mark(all, true),
    };
  } catch {
    return fallback;
  }
}
