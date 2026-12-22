import { liveBoard } from "@/lib/lightning/boardLive";
import { shared } from "@/lib/net/shared";
import { LIMITS, limited } from "@/lib/ratelimit";

export const maxDuration = 30;

/** GET /api/tv/lightning-board → the states and counties with the most lightning in the last few hours. */
export async function GET(req: Request) {
  const slow = limited(req, "tv/lightning-board", LIMITS.normal);
  if (slow) return slow;
  try {
    const b = await shared("lightning:board", 580_000, liveBoard);
    if (!b)
      return Response.json(
        { error: "Lightning data unavailable." },
        { status: 502 },
      );
    return Response.json(b, {
      headers: {
        "Cache-Control": "public, s-maxage=600, stale-while-revalidate=900",
      },
    });
  } catch {
    return Response.json(
      { error: "Lightning data unavailable." },
      { status: 502 },
    );
  }
}
