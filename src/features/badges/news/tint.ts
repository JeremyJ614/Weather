import { publicEnv } from "@/lib/env";
import { RARITY } from "@/lib/badges";
import type { Colors } from "@/lib/colors/pick";

/** The badge colors out of whatever is stored; anything that isn't a color is left out. */
export const tiersOf = (saved: unknown): Colors =>
  Object.fromEntries(
    Object.keys(RARITY)
      .map((r) => [
        `badge:${r}`,
        (saved as Record<string, unknown> | null)?.[`badge:${r}`],
      ])
      .filter(([, c]) => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c)),
  ) as Colors;

/**
 * The owner's tier colors (admin → Map & data colors), read by the browser itself and only when
 * a badge is about to be shown: the page around it doesn't carry them.
 */
export async function tierColors(): Promise<Colors> {
  try {
    const { supabaseUrl, supabaseAnonKey } = publicEnv();
    const r = await fetch(
      `${supabaseUrl}/rest/v1/app_config?select=value&key=eq.color_overrides`,
      {
        headers: { apikey: supabaseAnonKey },
        signal: AbortSignal.timeout(5000),
      },
    );
    if (!r.ok) return {};
    const rows = (await r.json()) as { value?: unknown }[];
    return tiersOf(rows[0]?.value);
  } catch {
    return {};
  }
}
