"use server";

import { revalidatePath, updateTag } from "next/cache";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { GLOBES_TAG, GLOBE_SLOTS, cleanGlobes } from "@/lib/map/globes";

export type GlobesState = { ok?: string; error?: string } | null;

export async function saveGlobes(
  _: GlobesState,
  fd: FormData,
): Promise<GlobesState> {
  const { supabase } = await requireAdmin("maps");
  const slots = cleanGlobes({
    slots: Object.fromEntries(
      GLOBE_SLOTS.map((s) => [
        s.id,
        { globe: fd.get(`g:${s.id}`), look: fd.get(`l:${s.id}`) },
      ]),
    ),
  });
  const { error } = await supabase
    .from("app_config")
    .update({ value: { v: 1, slots } })
    .eq("key", "globe_settings");
  if (error) return { error: "The globes couldn't be saved." };
  await supabase.rpc("log_admin", {
    p_action: "save_globes",
    p_target: "slots",
  });
  updateTag(GLOBES_TAG);
  revalidatePath("/", "layout");
  return { ok: "Saved." };
}
