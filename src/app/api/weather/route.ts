import { snap, validCoords } from "@/lib/weather/geo";
import { UpstreamError, getWeather } from "@/lib/weather/nws";
import { LIMITS, limited } from "@/lib/ratelimit";

/**
 * GET /api/weather?lat=..&lon=..[&hours=48..168] → WeatherBundle. Cached at the edge per grid
 * cell. `hours` lengthens the hourly list (the week-ahead video draws all of it); the default
 * stays 48, so every page that doesn't ask is unchanged.
 */
export async function GET(request: Request) {
  const slow = limited(request, "weather", LIMITS.normal);
  if (slow) return slow;
  const q = new URL(request.url).searchParams;
  const lat = Number(q.get("lat"));
  const lon = Number(q.get("lon"));
  if (!q.get("lat") || !q.get("lon") || !validCoords(lat, lon)) {
    return Response.json(
      { error: "lat and lon are required" },
      { status: 400 },
    );
  }
  const [sLat, sLon] = snap(lat, lon);
  const asked = Number(q.get("hours"));
  const hours =
    Number.isInteger(asked) && asked > 48 ? Math.min(asked, 168) : 48;
  try {
    const bundle = await getWeather(sLat, sLon, hours);
    return Response.json(bundle, {
      headers: {
        "Cache-Control": "public, s-maxage=600, stale-while-revalidate=1800",
      },
    });
  } catch (e) {
    const status = e instanceof UpstreamError ? e.status : 502;
    const message =
      e instanceof UpstreamError ? e.message : "Weather data is unavailable";
    return Response.json({ error: message }, { status });
  }
}
