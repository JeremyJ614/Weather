"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { supabaseAdmin } from "@/lib/supabase/admin";

/** Clears errors that are dealt with; one that happens again comes back. */
export async function clearErrors(raw: string[]): Promise<{ error?: string }> {
  const { supabase } = await requireAdmin("errors");
  const fps = [...new Set(raw)]
    .filter((x) => x.length > 0 && x.length <= 64)
    .slice(0, 100);
  if (!fps.length) return { error: "Pick at least one." };
  const { error } = await supabaseAdmin()
    .from("client_errors")
    .delete()
    .in("fingerprint", fps);
  if (error) return { error: "Couldn't clear. Try again." };
  await supabase.rpc("log_admin", {
    p_action: "clear_errors",
    p_target: `${fps.length} error${fps.length === 1 ? "" : "s"}`,
    p_detail: {},
  });
  revalidatePath("/admin/errors");
  return {};
}
