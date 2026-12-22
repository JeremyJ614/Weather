import { allPlaces } from "@/lib/geo/allPlaces";
import { searchPlaces } from "@/lib/geo/search";
import { LIMITS, limited } from "@/lib/ratelimit";

let rows: ReturnType<typeof allPlaces> | null = null;

/** GET /api/geo/search?q=dayton oh → up to 8 US places, best match first. */
export function GET(request: Request) {
  const slow = limited(request, "geo/search", LIMITS.normal);
  if (slow) return slow;
  const q = (new URL(request.url).searchParams.get("q") ?? "").slice(0, 80);
  rows ??= allPlaces();
  return Response.json(
    { places: searchPlaces(rows, q) },
    { headers: { "Cache-Control": "public, s-maxage=2592000, max-age=86400" } },
  );
}
