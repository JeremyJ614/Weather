import { cronAuthorized } from "@/lib/ops/cron-auth";
import { dispatchCheck } from "@/lib/jobs/dispatch";

/**
 * Can this site start its GitHub jobs the moment they're asked for? Answers with GitHub's own
 * reply to each way in, never the token. Run by hand: jobs workflow, job `cron`, `dispatch-check`.
 */
export async function GET(request: Request) {
  if (!(await cronAuthorized(request)))
    return new Response("Unauthorized", { status: 401 });
  return Response.json(await dispatchCheck());
}
