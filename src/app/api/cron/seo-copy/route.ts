import { revalidateTag } from "next/cache";
import { cronAuthorized } from "@/lib/ops/cron-auth";
import { seoTag } from "@/lib/seo/copy";
import { refreshSeoCopy } from "@/lib/seo/copy-job";

export const maxDuration = 60;

/**
 * Hourly (pg_cron "seo-copy"): writes search copy for up to four pages that have none or whose
 * copy is over 30 days old (F9). Runs on Vercel, which holds the AI keys.
 */
export async function GET(request: Request) {
  if (!(await cronAuthorized(request)))
    return new Response("Unauthorized", { status: 401 });
  try {
    const done = await refreshSeoCopy(4);
    for (const path of done.pages) revalidateTag(seoTag(path), "max");
    return Response.json(done);
  } catch (e) {
    return Response.json(
      { error: e instanceof Error ? e.message : "failed" },
      { status: 500 },
    );
  }
}
