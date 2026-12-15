import { latestSystems } from "@/lib/systems/data";
import { LIMITS, limited } from "@/lib/ratelimit";

/** GET /api/storm-systems → the tracker's latest run (fronts, centers, named systems). */
export async function GET(req: Request) {
  const slow = limited(req, "storm-systems", LIMITS.normal);
  if (slow) return slow;
  const d = await latestSystems();
  if (!d)
    return Response.json(
      { error: "The first run hasn't finished yet." },
      { status: 404 },
    );
  const { registry: _r, next: _n, ...pub } = d;
  void _r;
  void _n;
  return Response.json(pub, {
    headers: {
      "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=3600",
    },
  });
}
