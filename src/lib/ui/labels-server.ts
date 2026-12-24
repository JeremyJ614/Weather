import "server-only";
import { UI_LABELS_TAG, cleanLabels, type UiLabels } from "./labels";
import { TAGGED } from "@/lib/cacheTimes";

/** The subtab names, read with the public key through the shared data cache (saves refresh it). */
export async function getUiLabels(): Promise<UiLabels> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return { tabs: {} };
  try {
    const r = await fetch(
      `${url}/rest/v1/app_config?select=value&key=eq.ui_labels`,
      {
        headers: { apikey: key },
        next: { revalidate: TAGGED, tags: [UI_LABELS_TAG] },
      },
    );
    if (!r.ok) return { tabs: {} };
    return cleanLabels(((await r.json()) as { value: unknown }[])[0]?.value);
  } catch {
    return { tabs: {} };
  }
}
