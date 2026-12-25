"use server";

import { revalidatePath, updateTag } from "next/cache";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { cleanTv, TV_SETTINGS_TAG } from "@/lib/tv/settings";
import { LOOKS } from "@/lib/tv/share-pages";
import { cleanKit, type BrandKit } from "@/lib/social/kit";

/**
 * Saves the design a screen uses everywhere: the Social Corner and the TV. `asBuilt` is how the
 * screen plays when nothing is saved for it, so picking a design never takes it off the TV.
 */
export async function saveLook(
  id: string,
  look: string,
  asBuilt: { on: boolean; secs: number } = { on: false, secs: 14 },
) {
  const { supabase } = await requireAdmin("tv");
  if (!LOOKS[id]?.some((l) => l.id === look))
    return { error: "Unknown design." };
  const { data } = await supabase
    .from("app_config")
    .select("value")
    .eq("key", "tv_settings")
    .maybeSingle();
  const tv = cleanTv(data?.value);
  const cur = tv.scenes.find((s) => s.id === id);
  if (cur) cur.opt = { ...cur.opt, look };
  else
    tv.scenes.push({
      id,
      on: asBuilt.on === true,
      secs: Number(asBuilt.secs) || 14,
      opt: { look },
    });
  const { error } = await supabase
    .from("app_config")
    .update({ value: cleanTv(tv) })
    .eq("key", "tv_settings");
  if (error) return { error: "Couldn't save the design." };
  await supabase.rpc("log_admin", { p_action: "save_look", p_target: id });
  updateTag(TV_SETTINGS_TAG);
  revalidatePath("/tv");
  return { ok: true };
}

/** Saves the brand kit: every picture, GIF and video made after this carries it, on the phone and the server. */
export async function saveKit(
  raw: unknown,
): Promise<{ kit?: BrandKit; error?: string }> {
  const { supabase } = await requireAdmin("tv");
  const { data } = await supabase
    .from("app_config")
    .select("value")
    .eq("key", "tv_settings")
    .maybeSingle();
  const brand = cleanKit(raw);
  const { error } = await supabase
    .from("app_config")
    .update({ value: { ...cleanTv(data?.value), brand } })
    .eq("key", "tv_settings");
  if (error) return { error: "The brand kit couldn't be saved. Try again." };
  await supabase.rpc("log_admin", {
    p_action: "save_brand_kit",
    p_target: "social",
  });
  updateTag(TV_SETTINGS_TAG);
  revalidatePath("/tv");
  return { kit: brand };
}

const RECIPE_CALLS = [
  "social_recipes_mine",
  "social_recipe_used",
  "social_recipe_set",
];
/** The favorites and recents, when the browser's own sign-in is too old to ask the database itself. */
export async function recipeCall(fn: string, args: Record<string, unknown>) {
  const { supabase } = await requireAdmin("tv");
  if (!RECIPE_CALLS.includes(fn)) return { error: "Unknown request." };
  const { data, error } = await supabase.rpc(fn, args);
  return error ? { error: "That didn't save. Try again." } : { data };
}

export async function dropRecipe(id: string) {
  const { supabase } = await requireAdmin("tv");
  const { error } = await supabase.from("social_recipes").delete().eq("id", id);
  return error ? { error: "It couldn't be removed. Try again." } : {};
}
