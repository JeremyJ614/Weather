import { latestScorecard } from "@/lib/cow/data";
import { LIMITS, limited } from "@/lib/ratelimit";

/** GET /api/warning-scorecard → tornado warning verification by office, county and year. */
export async function GET(req: Request) {
  const slow = limited(req, "warning-scorecard", LIMITS.normal);
  if (slow) return slow;
  const d = await latestScorecard();
  if (!d)
    return Response.json(
      { error: "The first run hasn't finished yet." },
      { status: 404 },
    );
  return Response.json(d, {
    headers: {
      "Cache-Control": "public, s-maxage=21600, stale-while-revalidate=86400",
    },
  });
}
