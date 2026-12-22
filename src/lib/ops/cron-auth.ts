import "server-only";
import { isJobsToken } from "@/lib/jobs/oidc";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { track } from "./usage";

/**
 * Tokens the database just turned away, so one that keeps calling (an old project's timer does,
 * every few minutes) is answered from memory. Short, so a token saved after a try works soon.
 */
const refused = new Map<string, number>();
const REFUSED_MS = 15 * 60_000;

/**
 * Vercel cron (CRON_SECRET), the database scheduler (a token kept in Supabase Vault), or this
 * repository's jobs workflow on GitHub Actions (its OIDC token, the one the database relay
 * already trusts), so a job can be re-run by hand: `jobs.yml` job `cron` with the route.
 */
export async function cronAuthorized(request: Request): Promise<boolean> {
  const auth = request.headers.get("authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return false;
  const token = auth.slice(7);
  if ((refused.get(token) ?? 0) > Date.now()) return false;
  track(`cron${new URL(request.url).pathname.replace("/api/cron", "")}`);
  if (process.env.CRON_SECRET && token === process.env.CRON_SECRET) return true;
  if (token.split(".").length === 3 && (await isJobsToken(token))) return true;
  try {
    const { data } = await supabaseAdmin().rpc("cron_token_ok", { t: token });
    if (data === false) {
      if (refused.size > 50) refused.clear();
      refused.set(token, Date.now() + REFUSED_MS);
    }
    return data === true;
  } catch {
    return false;
  }
}
