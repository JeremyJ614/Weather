import { getColors } from "@/lib/colors/server";
import { pick } from "@/lib/colors/pick";
import { GLOBES_TAG, PULSE, cleanGlobes } from "@/lib/map/globes";
import { GlobeView } from "./GlobeView";

/** A globe placed by Admin → Globes (nothing when the slot is set to "No globe"). */
export async function GlobeSlot({ slot }: { slot: string }) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  let raw: unknown = null;
  if (url && key)
    try {
      const r = await fetch(
        `${url}/rest/v1/app_config?select=value&key=eq.globe_settings`,
        {
          headers: { apikey: key },
          next: { revalidate: 86400, tags: [GLOBES_TAG] },
        },
      );
      if (r.ok) raw = ((await r.json()) as { value: unknown }[])[0]?.value;
    } catch {
      /* defaults */
    }
  const choice = cleanGlobes(raw)[slot];
  if (!choice || choice.globe === "none") return null;
  const colors = await getColors();
  const pulse = Object.fromEntries(
    PULSE.map((p) => [p.k, pick(colors, `globe:pulse:${p.k}`, p.def)]),
  );
  return <GlobeView globe={choice.globe} look={choice.look} pulse={pulse} />;
}
