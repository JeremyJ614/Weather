import { cronAuthorized } from "@/lib/ops/cron-auth";
import { gameDate } from "@/lib/game/score";
import { ensureMonth } from "@/lib/trivia/generate";

export const maxDuration = 60;

/**
 * Just after midnight Eastern (database scheduler): fills every missing
 * question from today to the end of the month in a few batched AI calls (W7).
 */
export async function GET(request: Request) {
  if (!(await cronAuthorized(request)))
    return new Response("Unauthorized", { status: 401 });
  return Response.json(await ensureMonth(gameDate()));
}
