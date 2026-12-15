import { liveWind } from "@/lib/wind/windLive";
import { LIMITS, limited } from "@/lib/ratelimit";

/** GET /api/tv/wind → the lower 48's wind field (east and north mph on a 1.75 degree grid) and the strongest gusts. */
export async function GET(req: Request) {
  const slow = limited(req, "tv/wind", LIMITS.normal);
  if (slow) return slow;
  const wind = await liveWind().catch(() => null);
  if (!wind)
    return Response.json({ error: "Wind unavailable." }, { status: 502 });
  return Response.json(wind, {
    headers: {
      "Cache-Control": "public, s-maxage=900, stale-while-revalidate=1800",
    },
  });
}
