import { cronAuthorized } from "@/lib/ops/cron-auth";
import { saveChase } from "@/lib/chase/engine";

export const maxDuration = 60;

/**
 * Looks at the day again: 14:10, 17:10, 20:10 and 22:10 UTC (the `chase-scan` database job),
 * each just after SPC's 13Z, 1630Z and 20Z Day 1 outlooks and, in the long days, once more before
 * the evening's storms. Picks the two best chase targets, files the look in the day's log with
 * every move, and saves the day to chase_days. A look that would come too late, or a second one
 * on a quiet day, is skipped before it reads any model.
 */
export async function GET(request: Request) {
  if (!(await cronAuthorized(request)))
    return new Response("Unauthorized", { status: 401 });
  try {
    const d = await saveChase(false, true);
    return Response.json({
      day: d.day,
      ...(d.skipped ? { skipped: d.skipped } : {}),
      targets: d.targets.map((t) => [t.place, t.score]),
      candidates: d.candidates,
      looks: (d.scans ?? []).map((x) => ({
        at: x.at,
        moved: x.moves.filter((m) => m.moved).map((m) => m.why),
      })),
    });
  } catch (e) {
    return Response.json(
      { error: e instanceof Error ? e.message : "failed" },
      { status: 500 },
    );
  }
}
