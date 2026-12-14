import { stormReports, stormReportsBetween } from "@/lib/warnings/feed";
import { LIMITS, limited } from "@/lib/ratelimit";

const HOURS = new Set([6, 12, 24, 48]);

/**
 * GET /api/reports?hours=24 → IEM Local Storm Reports, newest first. Or a past stretch of up to
 * 49 hours with `from` and `to` (ISO times), which the Yesterday video reads.
 */
export async function GET(request: Request) {
  const slow = limited(request, "reports", LIMITS.normal);
  if (slow) return slow;
  const q = new URL(request.url).searchParams;
  const from = Date.parse(q.get("from") ?? "");
  const to = Date.parse(q.get("to") ?? "");
  if (Number.isFinite(from) && Number.isFinite(to)) {
    if (to <= from || to - from > 49 * 3_600_000 || to > Date.now() + 3_600_000)
      return Response.json({ error: "Pick up to 49 hours." }, { status: 400 });
    try {
      return Response.json(
        {
          from,
          to,
          // The CDN keeps this answer (below); any range is its own key, so no runtime cache.
          reports: await stormReportsBetween(new Date(from), new Date(to)),
        },
        {
          headers: {
            "Cache-Control":
              "public, s-maxage=600, stale-while-revalidate=1800",
          },
        },
      );
    } catch {
      return Response.json(
        { error: "The storm report feed isn't answering right now." },
        { status: 502 },
      );
    }
  }
  const h = Number(q.get("hours") ?? 24);
  if (!HOURS.has(h))
    return Response.json(
      { error: "hours must be 6, 12, 24 or 48" },
      { status: 400 },
    );
  try {
    return Response.json(
      { hours: h, reports: await stormReports(h) },
      {
        headers: {
          "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
        },
      },
    );
  } catch {
    return Response.json(
      { error: "The storm report feed isn't answering right now." },
      { status: 502 },
    );
  }
}
