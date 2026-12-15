import { currentRows } from "@/lib/extremes/data";
import {
  cityTemps,
  extremePair,
  farthest,
  oneCity,
  type CityTemp,
} from "@/lib/extremes/cities";
import { LIMITS, limited } from "@/lib/ratelimit";

/**
 * GET /api/tv/cities?a=Miami, FL&b=Fargo, ND → two cities and the gap between them. With no
 * query it picks the hottest and coldest of the 200 biggest cities in the lower 48 right now;
 * with one city, that city against whichever extreme is furthest from it.
 */
export async function GET(req: Request) {
  const slow = limited(req, "tv/cities", LIMITS.normal);
  if (slow) return slow;
  const q = new URL(req.url).searchParams;
  const a = (q.get("a") ?? "").slice(0, 60).trim();
  const b = (q.get("b") ?? "").slice(0, 60).trim();
  const rows = await currentRows();
  if (!rows)
    return Response.json(
      { error: "Weather stations unavailable." },
      { status: 502 },
    );
  let pair: { hot: CityTemp; cold: CityTemp } | null = null;
  const custom = !!(a && b);
  const one = !!(a || b) && !custom;
  if (custom) {
    const x = oneCity(rows, a);
    const y = oneCity(rows, b);
    if (x && y && (x.name !== y.name || x.st !== y.st))
      pair = x.f >= y.f ? { hot: x, cold: y } : { hot: y, cold: x };
  } else if (one) {
    // One city typed: it takes on whichever extreme is furthest from it.
    const x = oneCity(rows, a || b);
    if (x) pair = farthest(cityTemps(rows), x);
  } else pair = extremePair(cityTemps(rows));
  if (!pair)
    return Response.json(
      {
        error:
          custom || one
            ? "One of those cities has no recent weather station reading."
            : "No pair right now.",
      },
      { status: custom || one ? 404 : 502 },
    );
  return Response.json(
    {
      hot: pair.hot,
      cold: pair.cold,
      gap: pair.hot.f - pair.cold.f,
      auto: !custom && !one,
      one,
      at: new Date().toISOString(),
    },
    {
      headers: {
        "Cache-Control": "public, s-maxage=600, stale-while-revalidate=1800",
      },
    },
  );
}
