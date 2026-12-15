import { activeAlerts, alertsAt } from "@/lib/nws/active";
import { inWarnedArea, type Geometry } from "@/lib/nws/area";
import { LIMITS, limited } from "@/lib/ratelimit";
import { validCoords } from "@/lib/weather/geo";

const SEV: Record<string, number> = {
  Extreme: 0,
  Severe: 1,
  Moderate: 2,
  Minor: 3,
};

/**
 * GET /api/warnings/point?lat=&lon= → the alerts in effect at one place, in short form.
 *
 * For the offline page's saved copy (W5-34). Storm based warnings count only when the place is in
 * the polygon (W5-20); zone based alerts count when NWS says the place is in the zone.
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
    const [ids, all] = await Promise.all([alertsAt(lat, lon), activeAlerts()]);
    const here = new Set(ids);
    const alerts = all
      .filter((f) => here.has(f.properties.id))
      .filter((f) => {
        const g = f.geometry;
        return !g || !(g.type === "Polygon" || g.type === "MultiPolygon")
          ? true
          : inWarnedArea(g as Geometry, lon, lat);
      })
      .sort(
        (a, b) =>
          (SEV[a.properties.severity ?? ""] ?? 4) -
          (SEV[b.properties.severity ?? ""] ?? 4),
      )
      .slice(0, 8)
      .map((f) => ({
        id: f.properties.id,
        event: f.properties.event,
        headline: (f.properties.headline ?? f.properties.event).slice(0, 200),
        severity: f.properties.severity ?? "Unknown",
        expires: f.properties.ends ?? f.properties.expires ?? null,
      }));
    return Response.json(
      { alerts },
      { headers: { "Cache-Control": "public, s-maxage=60" } },
    );
  } catch {
    return Response.json({ alerts: [], error: "unavailable" }, { status: 502 });
  }
}
