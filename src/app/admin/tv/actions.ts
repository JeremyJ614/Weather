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
  // The brand kit is edited in the Social Corner: this page's copy of it may be older.
  const { data: was } = await supabase
    .from("app_config")
    .select("value")
    .eq("key", "tv_settings")
    .maybeSingle();
  const brand = cleanTv(was?.value).brand;
  if (brand) value.brand = brand;
  else delete value.brand;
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

/** Stores a partner logo (already resized in the browser) in the public "tv" bucket. */
export async function uploadLogo(
  fd: FormData,
): Promise<{ src?: string; error?: string }> {
  const { supabase } = await requireAdmin("tv");
  const file = fd.get("file");
  if (!(file instanceof Blob) || file.size > 1_000_000)
    return { error: "That logo is too big. Try a smaller image." };
  const type = file.type === "image/webp" ? "image/webp" : "image/png";
  const path = `logos/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${type === "image/webp" ? "webp" : "png"}`;
  const { error } = await supabase.storage.from("tv").upload(path, file, {
    contentType: type,
    cacheControl: "31536000",
  });
  if (error) return { error: "Upload failed. Try again." };
  return { src: supabase.storage.from("tv").getPublicUrl(path).data.publicUrl };
}
