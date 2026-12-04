import { GAUGES } from "@/lib/flood/gauges.data";
import { nearestGauges, parseGauges, searchGauges } from "@/lib/flood/gauges";
import { PLACES } from "@/lib/geo/places.data";
import { parsePlaces, searchPlaces } from "@/lib/geo/search";
import { LIMITS, limited } from "@/lib/ratelimit";

let gauges: ReturnType<typeof parseGauges> | null = null;
let places: ReturnType<typeof parsePlaces> | null = null;

/**
 * GET /api/flood/rivers?q=ohio river → { gauges, places }: NWS river gauges whose name matches,
 * and US places (a place picks its nearest gauge).
 * GET /api/flood/rivers?lat=39.1&lon=-84.5 → { gauges }: the nearest gauges, closest first.
 */
export function GET(request: Request) {
  const slow = limited(request, "flood/rivers", LIMITS.normal);
  if (slow) return slow;
  const u = new URL(request.url).searchParams;
  gauges ??= parseGauges(GAUGES);
  const cache = {
    "Cache-Control": "public, s-maxage=2592000, max-age=86400",
  };
  const lat = Number(u.get("lat"));
  const lon = Number(u.get("lon"));
  if (u.has("lat") && Number.isFinite(lat) && Number.isFinite(lon))
    return Response.json(
      { gauges: nearestGauges(gauges, lat, lon) },
      { headers: cache },
    );
  const q = (u.get("q") ?? "").slice(0, 80);
  places ??= parsePlaces(PLACES);
  return Response.json(
    { gauges: searchGauges(gauges, q, 6), places: searchPlaces(places, q, 3) },
    { headers: cache },
  );
}
