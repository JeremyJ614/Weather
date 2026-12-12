import { loop } from "@/lib/lightning/data";
import { LIMITS, limited } from "@/lib/ratelimit";

/** GET /api/lightning/loop → the last few hours of lightning over the lower 48, frame by frame. */
export async function GET(request: Request) {
  const slow = limited(request, "lightning/loop", LIMITS.normal);
  if (slow) return slow;
  try {
    const data = await loop();
    if (!data)
      return Response.json(
        { error: "Lightning data unavailable." },
        { status: 502 },
      );
    return Response.json(data, {
      headers: {
        "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
      },
    });
  } catch {
    return Response.json(
      { error: "Lightning data unavailable." },
      { status: 502 },
    );
  }
}
