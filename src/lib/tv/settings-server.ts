import "server-only";
import { TV_SETTINGS_TAG, cleanTv, type TvSettings } from "./settings";
import { TAGGED } from "@/lib/cacheTimes";

/** The TV settings, read with the public key through the shared data cache (admin saves refresh it). */
export async function getTvSettings(): Promise<TvSettings> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return cleanTv(null);
  try {
    const r = await fetch(
      `${url}/rest/v1/app_config?select=value&key=eq.tv_settings`,
      {
        headers: { apikey: key },
        next: { revalidate: TAGGED, tags: [TV_SETTINGS_TAG] },
      },
    );
    if (!r.ok) return cleanTv(null);
    const rows = (await r.json()) as { value: unknown }[];
    return cleanTv(rows[0]?.value);
  } catch {
    return cleanTv(null);
  }
}
