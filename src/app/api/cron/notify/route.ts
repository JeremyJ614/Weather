import { revalidateTag } from "next/cache";
import { after } from "next/server";
import { dispatch } from "@/lib/jobs/dispatch";
import { runNotify } from "@/lib/notify/deliver";
import { scheduledPostsDue } from "@/lib/news/posts";
import { cronAuthorized } from "@/lib/ops/cron-auth";

export const maxDuration = 60;

/**
 * Every 10 minutes. The database scheduler (pg_cron + pg_net, job "notify-10min") calls this
 * with a token from Supabase Vault; Vercel's free plan only runs daily jobs. On the hour and
 * the half hour it also starts the outage read on GitHub, whose own schedule can't be relied on.
 */
export async function GET(request: Request) {
  if (!(await cronAuthorized(request)))
    return new Response("Unauthorized", { status: 401 });
  if (new Date().getUTCMinutes() % 30 < 10) after(() => dispatch("outages"));
  try {
    if (await scheduledPostsDue()) revalidateTag("news", "max");
    return Response.json(await runNotify());
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}
