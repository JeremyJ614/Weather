"use server";

import { updateTag } from "next/cache";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { cleanDesigns, designById, startOf } from "@/lib/designs";
import { SITE_DEFAULTS_TAG } from "@/lib/settings";

/** Puts one design on for everyone (Admin → Designs). */
export async function setDesign(
  id: string,
  choice: string,
): Promise<{ error?: string }> {
  const { supabase } = await requireAdmin("menus");
  const d = designById(id);
  if (!d?.choices.some((c) => c.id === choice))
    return { error: "That design doesn't exist any more. Reload the page." };
  const { data, error } = await supabase
    .from("app_config")
    .select("value")
    .eq("key", "designs")
    .maybeSingle();
  if (error || !data)
    return { error: "The designs couldn't be read. Try again." };
  const value = cleanDesigns(data.value);
  if (choice === startOf(d)) delete value[id];
  else value[id] = choice;
  const { data: done, error: no } = await supabase
    .from("app_config")
    .update({ value, updated_at: new Date().toISOString() })
    .eq("key", "designs")
    .select("key");
  if (no || !done?.length)
    return { error: "That design couldn't be saved. Try again." };
  await supabase.rpc("log_admin", {
    p_action: "set_design",
    p_target: d.name,
    p_detail: { design: id, choice },
  });
  updateTag(SITE_DEFAULTS_TAG);
  return {};
}
