import "server-only";
import { cleanSite, type SiteFx, SITE_DEFAULT } from "./warnfx";
import { TAGGED } from "@/lib/cacheTimes";

export const WARNFX_TAG = "warn-fx";

/** The owner's warning effect settings (cached; saving in the admin panel refreshes it). */
export async function getWarnFx(): Promise<SiteFx> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return SITE_DEFAULT;
  try {
    const r = await fetch(
      `${url}/rest/v1/app_config?select=value&key=eq.warn_fx`,
      {
        headers: { apikey: key },
        next: { revalidate: TAGGED, tags: [WARNFX_TAG] },
      },
    );
    if (!r.ok) return SITE_DEFAULT;
    const rows = (await r.json()) as { value: unknown }[];
    return cleanSite(rows[0]?.value);
  } catch {
    return SITE_DEFAULT;
  }
}
