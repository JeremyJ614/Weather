"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { reviewSignup } from "@/lib/disaster/review";

const clean = (ids: string[]) =>
  [...new Set(ids)].filter((id) => /^[0-9a-f-]{36}$/.test(id)).slice(0, 200);

export async function markMessages(
  raw: string[],
  read: boolean,
): Promise<{ error?: string }> {
  const { supabase } = await requireAdmin("inbox");
  const ids = clean(raw);
  if (!ids.length) return { error: "That message couldn't be found." };
  const { error } = await supabase
    .from("contact_messages")
    .update({ read })
    .in("id", ids);
  if (error) return { error: "Couldn't save. Try again." };
  revalidatePath("/admin/inbox");
  return {};
}

export async function deleteMessages(
  raw: string[],
): Promise<{ error?: string }> {
  const { supabase } = await requireAdmin("inbox");
  const ids = clean(raw);
  if (!ids.length) return { error: "That message couldn't be found." };
  const { error } = await supabase
    .from("contact_messages")
    .delete()
    .in("id", ids);
  if (error) return { error: "Couldn't delete. Try again." };
  await supabase.rpc("log_admin", {
    p_action: "delete_message",
    p_target: ids.length > 1 ? `${ids.length} messages` : ids[0],
    p_detail: ids.length > 1 ? { ids } : {},
  });
  revalidatePath("/admin/inbox");
  return {};
}

/** Approve or decline a Disaster Response organization from its inbox message. */
export async function reviewFromInbox(
  id: string,
  status: "approved" | "declined",
) {
  const { supabase } = await requireAdmin("inbox");
  return reviewSignup(supabase, id, status);
}
