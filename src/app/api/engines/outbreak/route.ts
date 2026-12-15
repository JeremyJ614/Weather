import { outbreakNow } from "@/lib/engines/outbreak-live";
import { isLive } from "@/lib/extras/items";
import { getSiteDefaults } from "@/lib/settings";
import { LIMITS, limited } from "@/lib/ratelimit";

/** GET ?day=1|2 → Outbreak Size Forecast for SPC's current Day 1 or Day 2 tornado outlook. */
export async function GET(req: Request) {
  const slow = limited(req, "engines/outbreak", LIMITS.normal);
  if (slow) return slow;
  if (!isLive((await getSiteDefaults()).extras, "outbreak"))
    return new Response("Not found", { status: 404 });
  const day = new URL(req.url).searchParams.get("day") === "2" ? 2 : 1;
  try {
    return Response.json(await outbreakNow(day), {
      headers: {
        "Cache-Control": "public, s-maxage=600, stale-while-revalidate=1800",
      },
    });
  } catch (e) {
    return Response.json(
      { error: e instanceof Error ? e.message : "failed" },
      { status: 502 },
    );
  }
}
