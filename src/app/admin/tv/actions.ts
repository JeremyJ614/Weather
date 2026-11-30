"use server";

import { revalidatePath, updateTag } from "next/cache";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { TV_SETTINGS_TAG, cleanTv } from "@/lib/tv/settings";

export type TvSaveState = { ok?: string; error?: string } | null;

/** Saves the whole TV setup (screens, transitions, tickers, partners, widgets, warning filter). */
export async function saveTv(
  _: TvSaveState,
  fd: FormData,
): Promise<TvSaveState> {
  const { supabase } = await requireAdmin("tv");
  let raw: unknown;
  try {
    raw = JSON.parse(String(fd.get("json") ?? "{}"));
  } catch {
    return { error: "The settings couldn't be read. Reload and try again." };
  }
  const value = cleanTv(raw);
  const { error } = await supabase
    .from("app_config")
    .update({ value })
    .eq("key", "tv_settings");
  if (error) return { error: "The TV settings couldn't be saved." };
  await supabase.rpc("log_admin", {
    p_action: "save_tv",
    p_target: "tv_settings",
  });
  updateTag(TV_SETTINGS_TAG);
  revalidatePath("/tv");
  revalidatePath("/");
  return { ok: "Saved. The TV picks it up on its next load." };
}
