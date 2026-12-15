import { liveWall } from "@/lib/social/wallLive";
import { LIMITS, limited } from "@/lib/ratelimit";

/** GET /api/tv/wall → the Supporter Wall: names only for people who opted in, initials for the rest. */
export async function GET(req: Request) {
  const slow = limited(req, "tv/wall", LIMITS.normal);
  if (slow) return slow;
  const wall = await liveWall().catch((e) => {
    console.error(e);
    return null;
  });
  if (!wall)
    return Response.json({ error: "Wall unavailable." }, { status: 502 });
  return Response.json(wall, {
    headers: {
      "Cache-Control": "public, s-maxage=600, stale-while-revalidate=1800",
    },
  });
}
