"use server";

import { revalidatePath, updateTag } from "next/cache";
import { requireAdmin } from "@/lib/auth/admin-guard";
import {
  MAP_PAGES,
  NATIONAL_PAGES,
  cleanView,
  MAP_SETTINGS_TAG,
  cleanMapSettings,
  type MapSettings,
  type MapView,
} from "@/lib/map/settings";
import { STYLE_IDS, isStyleId } from "@/features/map/styles/types";

export type MapsState = { ok?: string; error?: string } | null;

/** Saves the app default, every page's choice ("default" = none) and the accent switches. */
export async function saveMaps(_: MapsState, fd: FormData): Promise<MapsState> {
  const { supabase } = await requireAdmin("maps");
  const def = fd.get("default");
  if (!isStyleId(def)) return { error: "Pick a default map." };
  const reset = fd.get("clear") === "1";
  const pages: MapSettings["pages"] = {};
  if (!reset)
    for (const p of MAP_PAGES) {
      const v = fd.get(`page:${p.id}`);
      if (isStyleId(v)) pages[p.id] = v;
    }
  const accent: MapSettings["accent"] = {};
  for (const id of STYLE_IDS)
    if (fd.get(`accent:${id}`) === "on") accent[id] = true;
  // Page views are saved by the view editor; keep them as they are.
  const { data: cur } = await supabase
    .from("app_config")
    .select("value")
    .eq("key", "map_settings")
    .maybeSingle();
  const views = cleanMapSettings(cur?.value).views;
  // National maps: the "*" look for all of them, then any page's own ("default" = none).
  const national: Record<string, unknown> = {};
  for (const id of ["*", ...NATIONAL_PAGES.map((p) => p.id)]) {
    const v = fd.get(`national:${id}`);
    if (v && v !== "default" && !(reset && id !== "*")) national[id] = v;
  }
  const value = cleanMapSettings({
    v: 1,
    default: def,
    pages,
    accent,
    views,
    national,
    replay: fd.get("replay"),
  });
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

/** Saves one page's view (3D, globe, cameras); `null` clears it back to the page's own. */
export async function savePageView(
  page: string,
  view: MapView | null,
): Promise<MapsState> {
  const { supabase } = await requireAdmin("maps");
  if (!MAP_PAGES.some((p) => p.id === page)) return { error: "Unknown page." };
  const { data: cur } = await supabase
    .from("app_config")
    .select("value")
    .eq("key", "map_settings")
    .maybeSingle();
  const s = cleanMapSettings(cur?.value);
  const views = { ...s.views };
  const v = view ? cleanView(view) : {};
  if (Object.keys(v).length) views[page] = v;
  else delete views[page];
  const { error } = await supabase
    .from("app_config")
    .update({ value: cleanMapSettings({ ...s, views }) })
    .eq("key", "map_settings");
  if (error) return { error: "The view couldn't be saved." };
  await supabase.rpc("log_admin", {
    p_action: "save_map_view",
    p_target: page,
  });
  updateTag(MAP_SETTINGS_TAG);
  revalidatePath("/", "layout");
  return { ok: view ? "Saved. The page opens this way now." : "Cleared." };
}
