"use server";

import { revalidatePath, updateTag } from "next/cache";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { cleanTv, TV_SETTINGS_TAG } from "@/lib/tv/settings";
import { LOOKS } from "@/lib/tv/share-pages";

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
