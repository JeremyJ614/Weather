import { cronAuthorized } from "@/lib/ops/cron-auth";
import { gradeDue, writeNotes } from "@/lib/chase/gradeRun";

export const maxDuration = 60;

/**
 * Daily at 17:25 UTC (the `chase-grade` database job), after the late morning's scan: grades yesterday
 * from the day's Local Storm Reports, settles any grade made too early, and fills gaps (a few
 * days a call). Then Gemini writes a note for the newest settled day, and a season note weekly.
 */
export async function GET(request: Request) {
  if (!(await cronAuthorized(request)))
    return new Response("Unauthorized", { status: 401 });
  try {
    const r = await gradeDue(30_000);
    const notes = await writeNotes().catch(() => []);
    return Response.json({ ...r, notes });
  } catch (e) {
    return Response.json(
      { error: e instanceof Error ? e.message : "failed" },
      { status: 500 },
    );
  }
}
