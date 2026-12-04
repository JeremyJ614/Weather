"use server";

import { revalidatePath, updateTag } from "next/cache";
import { requireAdmin } from "@/lib/auth/admin-guard";
import {
  UI_LABELS_TAG,
  cleanLabels,
  cleanName,
  isTabKey,
} from "@/lib/ui/labels";

/** Renames one subtab for everyone ("" puts the built-in name back). */
export async function renameTab(
  key: string,
  name: string,
): Promise<{ ok?: boolean; error?: string }> {
  const { supabase } = await requireAdmin("menus");
  if (!isTabKey(key)) return { error: "That tab can't be renamed." };
  const { data } = await supabase
    .from("app_config")
    .select("value")
    .eq("key", "ui_labels")
    .maybeSingle();
  const labels = cleanLabels(data?.value);
  const n = cleanName(name);
  if (n) labels.tabs[key] = n;
  else delete labels.tabs[key];
  const { error } = await supabase
    .from("app_config")
    .update({ value: labels })
    .eq("key", "ui_labels");
  if (error) return { error: "It couldn't be saved. Try again." };
  await supabase.rpc("log_admin", { p_action: "rename_tab", p_target: key });
  updateTag(UI_LABELS_TAG);
  revalidatePath("/", "layout");
  return { ok: true };
}
