import { liveRace } from "@/lib/tropical/aceLive";
import { LIMITS, limited } from "@/lib/ratelimit";

/** GET /api/tv/ace → this Atlantic season's energy day by day against the biggest and the average. */
export async function GET(req: Request) {
  const slow = limited(req, "tv/ace", LIMITS.normal);
  if (slow) return slow;
  const race = await liveRace();
  if (!race)
    return Response.json(
      { error: "The season's best tracks are not available." },
      { status: 502 },
    );
  return Response.json(race, {
    headers: {
      "Cache-Control": "public, s-maxage=10800, stale-while-revalidate=21600",
    },
  });
}
