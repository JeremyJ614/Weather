import { cronAuthorized } from "@/lib/ops/cron-auth";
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
    return Response.json(await refreshSeoCopy(4));
  } catch (e) {
    return Response.json(
      { error: e instanceof Error ? e.message : "failed" },
      { status: 500 },
    );
  }
}
