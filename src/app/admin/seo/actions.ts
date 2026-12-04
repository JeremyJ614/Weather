"use server";

import { revalidatePath, updateTag } from "next/cache";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { writeCopy } from "@/lib/seo/copy-job";
import { SEO_TAG } from "@/lib/seo/copy";

/** Rewrites one page's search copy now. */
export async function regenerate(
  path: string,
): Promise<{ ok?: string; error?: string }> {
  await requireAdmin("ops");
  if (!/^\/[a-z0-9/_-]{0,120}$/.test(path)) return { error: "Unknown page." };
  const row = await writeCopy(path);
  if (!row)
    return {
      error: "The AI couldn't write it just now. Try again in a minute.",
    };
  updateTag(SEO_TAG);
  revalidatePath("/admin/seo");
  return { ok: "Rewritten." };
}
