import { pointAlerts, pointUrl } from "@/lib/nws/point";
import { LIMITS, limited } from "@/lib/ratelimit";
import { validCoords } from "@/lib/weather/geo";

/**
 * GET /api/warnings/point?lat=&lon= → the alerts in effect at one place, in short form.
 *
 * For the offline page's saved copy (W5-34), when the phone can't ask NWS itself.
 */
export async function GET(request: Request) {
  const slow = limited(request, "warnings/point", LIMITS.normal);
  if (slow) return slow;
  const q = new URL(request.url).searchParams;
  const lat = Number(q.get("lat"));
  const lon = Number(q.get("lon"));
  if (!q.get("lat") || !q.get("lon") || !validCoords(lat, lon))
    return Response.json(
      { error: "lat and lon are required" },
      { status: 400 },
    );
  try {
    const r = await fetch(pointUrl(lat, lon), {
      headers: {
        "User-Agent": "StormSync Weather (https://weather.sswx.space)",
        Accept: "application/geo+json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    });
    if (!r.ok) throw new Error(`NWS point alerts ${r.status}`);
    const { features } = await r.json();
    return Response.json(
      { alerts: pointAlerts(features, lat, lon) },
      { headers: { "Cache-Control": "public, s-maxage=60" } },
    );
  } catch {
    return Response.json({ alerts: [], error: "unavailable" }, { status: 502 });
  }
}
