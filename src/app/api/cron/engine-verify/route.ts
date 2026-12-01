import { cronAuthorized } from "@/lib/ops/cron-auth";
import { verifyChecks } from "@/lib/engines/verify";
import { forecastVerify } from "@/lib/engines/forecast-verify";

export const maxDuration = 60;

/**
 * Hourly (pg_cron "engine-verify"): checks engine flags against what really happened, then the
 * forecast engines report card (tomorrow's picks and finished days' scores, once a day each).
 */
export async function GET(request: Request) {
  if (!(await cronAuthorized(request)))
    return new Response("Unauthorized", { status: 401 });
  // Run by GitHub Actions instead (scripts/jobs/run.ts), so Vercel does no work.
  if (process.env.JOBS_ON_ACTIONS === "1")
    return Response.json({ skipped: "runs on GitHub Actions" });
  try {
    const checks = await verifyChecks();
    const card = await forecastVerify().catch((e: Error) => ({
      error: e.message,
    }));
    return Response.json({ checks, card });
  } catch (e) {
    return Response.json(
      { error: e instanceof Error ? e.message : "failed" },
      { status: 500 },
    );
  }
}
