import { riNow } from "@/lib/engines/ri-live";
import { isLive } from "@/lib/extras/items";
import { getSiteDefaults } from "@/lib/settings";
import { LIMITS, limited } from "@/lib/ratelimit";

/** GET (?example=1) → Rapid Intensification odds for every active tropical cyclone. */
export async function GET(req: Request) {
  const slow = limited(req, "engines/ri", LIMITS.normal);
  if (slow) return slow;
  if (!isLive((await getSiteDefaults()).extras, "ri"))
    return new Response("Not found", { status: 404 });
  try {
    return Response.json(
      await riNow(new URL(req.url).searchParams.has("example")),
      {
        headers: {
          "Cache-Control": "public, s-maxage=600, stale-while-revalidate=1800",
        },
      },
    );
  } catch (e) {
    return Response.json(
      { error: e instanceof Error ? e.message : "failed" },
      { status: 502 },
    );
  }
}
