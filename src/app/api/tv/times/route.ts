import { edition } from "@/lib/times/edition";
import { LIMITS, limited } from "@/lib/ratelimit";

export const maxDuration = 60;

/** GET /api/tv/times → yesterday's front page of The SSWX Times (W3-11). */
export async function GET(req: Request) {
  const slow = limited(req, "tv/times", LIMITS.normal);
  if (slow) return slow;
  try {
    return Response.json(await edition(), {
      headers: {
        "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=3600",
      },
    });
  } catch {
    return Response.json(
      { error: "The presses are down right now." },
      { status: 502 },
    );
  }
}
