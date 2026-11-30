"use server";

import { revalidatePath, updateTag } from "next/cache";
import { requireAdmin } from "@/lib/auth/admin-guard";
import {
  MAP_PAGES,
  MAP_SETTINGS_TAG,
  cleanMapSettings,
  type MapSettings,
} from "@/lib/map/settings";
import { STYLE_IDS, isStyleId } from "@/features/map/styles/types";

export type MapsState = { ok?: string; error?: string } | null;

/** Saves the app default, every page's choice ("default" = none) and the accent switches. */
export async function saveMaps(_: MapsState, fd: FormData): Promise<MapsState> {
  const { supabase } = await requireAdmin("maps");
  const def = fd.get("default");
  if (!isStyleId(def)) return { error: "Pick a default map." };
  const reset = fd.get("reset") === "1";
  const pages: MapSettings["pages"] = {};
  if (!reset)
    for (const p of MAP_PAGES) {
      const v = fd.get(`page:${p.id}`);
      if (isStyleId(v)) pages[p.id] = v;
    }
  const accent: MapSettings["accent"] = {};
  for (const id of STYLE_IDS)
    if (fd.get(`accent:${id}`) === "on") accent[id] = true;
  const value = cleanMapSettings({ v: 1, default: def, pages, accent });
  const { error } = await supabase
    .from("app_config")
    .update({ value })
    .eq("key", "map_settings");
  if (error) return { error: "The map settings couldn't be saved." };
  await supabase.rpc("log_admin", {
    p_action: "save_maps",
    p_target: reset ? "reset pages" : def,
  });
  updateTag(MAP_SETTINGS_TAG);
  revalidatePath("/", "layout");
  return {
    ok: reset
      ? "Every page now uses the default map."
      : "Saved. Maps use it on their next load.",
  };
}
