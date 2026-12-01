import { readCache } from "@/lib/patterns/data";

/** GET /api/tv/season → Weather Patterns' "Season so far" tiles (built daily by the patterns job). */
export async function GET() {
  const cache = (await readCache().catch(() => ({}))) as { season?: unknown };
  return Response.json(
    { season: cache.season ?? null },
    {
      headers: {
        "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=86400",
      },
    },
  );
}
