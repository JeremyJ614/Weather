import { getFallReport } from "@/lib/weather/foliage";
import { LIMITS, limited } from "@/lib/ratelimit";

/**
 * GET /api/tv/fall → this season's first-color reports from the USA National Phenology Network
 * (every site's date, species, state and elevation). The Fall screens of Jay's Social Corner
 * draw the map and its playback, and the season's numbers, from it. Cached an hour here; the
 * report itself is fetched at most every six hours.
 */
export async function GET(req: Request) {
  const slow = limited(req, "tv/fall", LIMITS.frames);
  if (slow) return slow;
  const report = await getFallReport();
  if (!report) return Response.json({ error: "unavailable" }, { status: 503 });
  return Response.json(report, {
    headers: {
      "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=21600",
    },
  });
}
