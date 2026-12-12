import { serviceLayer, type Geometry } from "@/lib/map/geo";
import { CONUS, STATE_FIPS, areaBounds } from "@/lib/map/areas";
import { LIMITS, limited } from "@/lib/ratelimit";

export const maxDuration = 30;

const TIGER =
  "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/State_County/MapServer";

type Poly = { type: "Polygon" | "MultiPolygon"; coordinates: unknown };
const isPoly = (g: Geometry): g is Poly =>
  g.type === "Polygon" || g.type === "MultiPolygon";

/**
 * GET /api/maps/conus → the lower 48's state outlines in the shape `/api/maps/area` answers with
 * (no counties or cities: a video over the whole country spotlights the land and nothing finer).
 * Census boundaries (TIGERweb), generalized to about 2 km, cached for a month.
 */
export async function GET(req: Request) {
  const slow = limited(req, "maps/area", LIMITS.normal);
  if (slow) return slow;
  const bounds = areaBounds(CONUS);
  if (!bounds) return Response.json({ error: "Unknown area" }, { status: 400 });
  const abbr = new Map(Object.entries(STATE_FIPS).map(([a, f]) => [f, a]));
  try {
    const states = await serviceLayer<{ STATE: string }>(
      `${TIGER}/4`,
      2_592_000,
      false,
      `STATE IN (${CONUS.map((c) => `'${STATE_FIPS[c]}'`).join(",")})`,
      0.02,
    );
    return Response.json(
      {
        codes: CONUS,
        names: CONUS,
        bounds,
        states: {
          type: "FeatureCollection",
          features: states
            .filter((f) => isPoly(f.geometry))
            .map((f) => ({
              type: "Feature",
              properties: { id: abbr.get(f.properties.STATE) ?? "" },
              geometry: f.geometry,
            })),
        },
        counties: { type: "FeatureCollection", features: [] },
        cities: [],
      },
      {
        headers: {
          "Cache-Control":
            "public, max-age=86400, s-maxage=2592000, stale-while-revalidate=86400",
        },
      },
    );
  } catch {
    return Response.json({ error: "Boundaries unavailable" }, { status: 502 });
  }
}
