import { cronAuthorized } from "@/lib/ops/cron-auth";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { runFeedChecks } from "@/lib/ops/feedchecks";
import { advance, fresh, type Health } from "@/lib/ops/feedwatch";
import { alertOwner } from "@/lib/ops/owner-alert";

export const maxDuration = 60;

/**
 * Every few minutes (jobs.yml, signed with the workflow's OIDC token): checks the radar and
 * model feeds from our own server, stores the verdict and two days of history (admin → System
 * health), and tells the owner when a feed stays down (lib/ops/feedwatch.ts) and when it's back.
 * Answers from the stored verdict if it is under four minutes old (`?force=1` checks anyway).
 */
export async function GET(request: Request) {
  if (!(await cronAuthorized(request)))
    return new Response("Unauthorized", { status: 401 });
  const db = supabaseAdmin();
  const { data } = await db
    .from("app_config")
    .select("value")
    .eq("key", "feed_health")
    .maybeSingle();
  const prev = (data?.value ?? null) as Health | null;
  const force = new URL(request.url).searchParams.has("force");
  if (!force && fresh(prev, Date.now()))
    return Response.json({ cached: true, at: prev!.at });

  const checks = await runFeedChecks();
  const { next, alertNow, recovered } = advance(prev, checks, new Date());
  const saved = await db
    .from("app_config")
    .upsert({ key: "feed_health", value: next }, { onConflict: "key" });
  if (alertNow.length)
    await alertOwner({
      title: `${alertNow.map((c) => c.label).join(", ")}: down`,
      lines: [
        ...alertNow.map(
          (c) =>
            `${c.label}: ${c.detail} (${next.fails[c.id]} checks in a row)`,
        ),
        "",
        "Radar and the model pages switch to backup sources and saved copies by themselves; this is to tell you the source is the problem.",
      ],
      url: "/admin/health",
      tag: "feeds",
    });
  if (recovered.length)
    await alertOwner({
      title: `${recovered.map((c) => c.label).join(", ")}: back up`,
      lines: recovered.map((c) => `${c.label}: ${c.detail}`),
      url: "/admin/health",
      tag: "feeds",
      level: "info",
    });
  return Response.json({
    ok: checks.every((c) => c.ok),
    down: checks.filter((c) => !c.ok).map((c) => `${c.id}: ${c.detail}`),
    alerted: alertNow.map((c) => c.id),
    recovered: recovered.map((c) => c.id),
    saved: !saved.error,
  });
}
