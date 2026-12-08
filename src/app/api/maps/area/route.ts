import { PLACES } from "@/lib/geo/places.data";
import { parsePlaces } from "@/lib/geo/search";
import { serviceLayer, type Geometry } from "@/lib/map/geo";
import { STATE_FIPS, STATE_NAME, areaBounds, parseArea } from "@/lib/map/areas";
import { LIMITS, limited } from "@/lib/ratelimit";

export const maxDuration = 30;

const TIGER =
  "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/State_County/MapServer";

type Poly = { type: "Polygon" | "MultiPolygon"; coordinates: unknown };
const isPoly = (g: Geometry): g is Poly =>
  g.type === "Polygon" || g.type === "MultiPolygon";

/**
 * GET /api/maps/area?s=OH,PA (or a region such as `midwest`) → the shapes a video spotlights:
 * each state's outline, every county in them, the bounding box and the biggest cities (name,
 * state, place, population). Census boundaries (TIGERweb), generalized to about 300 m, so a
 * single state stays sharp; they never change in a day, so the answer is cached for a month.
 */
export async function GET(req: Request) {
  const slow = limited(req, "maps/area", LIMITS.normal);
  if (slow) return slow;
  const codes = parseArea(new URL(req.url).searchParams.get("s"));
  const bounds = areaBounds(codes);
  if (!codes.length || !bounds)
    return Response.json({ error: "Unknown area" }, { status: 400 });
  const where = `STATE IN (${codes.map((c) => `'${STATE_FIPS[c]}'`).join(",")})`;
  const abbr = new Map(Object.entries(STATE_FIPS).map(([a, f]) => [f, a]));
  try {
    const [states, counties] = await Promise.all([
      serviceLayer<{ STATE: string }>(
        `${TIGER}/4`,
        2_592_000,
        false,
        where,
        0.003,
      ),
      // The big states have hundreds of counties: a coarser line is still a county line.
      serviceLayer<{ STATE: string; BASENAME: string }>(
        `${TIGER}/5`,
        2_592_000,
        false,
        where,
        codes.length > 6 ? 0.008 : codes.length > 2 ? 0.005 : 0.003,
      ),
    ]);
    const cities = parsePlaces(PLACES)
      .filter((p) => codes.includes(p.st) && p.pop > 0)
      .sort((a, b) => b.pop - a.pop)
      .slice(0, 40)
      .map((p) => ({
        n: p.name,
        st: p.st,
        lat: p.lat,
        lon: p.lon,
        pop: p.pop,
      }));
    return Response.json(
      {
        codes,
        names: codes.map((c) => STATE_NAME[c]),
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
        counties: {
          type: "FeatureCollection",
          features: counties
            .filter((f) => isPoly(f.geometry))
            .map((f) => ({
              type: "Feature",
              properties: {
                s: abbr.get(f.properties.STATE) ?? "",
                n: f.properties.BASENAME,
              },
              geometry: f.geometry,
            })),
        },
        cities,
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
