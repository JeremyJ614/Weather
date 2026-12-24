import { allPlaces } from "@/lib/geo/allPlaces";
import { project } from "@/lib/map/usAlbers";
import { LIMITS, limited } from "@/lib/ratelimit";

/**
 * GET /api/maps/cities → the 3,000 largest places as [name, x, y] in map canvas coordinates,
 * biggest first; ?n=12000 adds small towns for maps that zoom far in (tornado tracks).
 * ?sq=34,-98 → every town in that 2° square as [name, state, lat, lon, people], for the storm
 * tracker's arrival times. There are only so many squares, so the edge keeps them all.
 */
export function GET(req: Request) {
  const slow = limited(req, "maps/cities", LIMITS.normal);
  if (slow) return slow;
  const q = new URL(req.url).searchParams;
  const headers = {
    "Cache-Control": "public, max-age=86400, s-maxage=604800",
  };
  const sq = q.get("sq");
  if (sq !== null) {
    const m = /^(\d{2}),(-\d{2,3})$/.exec(sq);
    const [lat, lon] = m ? [+m[1], +m[2]] : [1, 1];
    if (lat % 2 || lon % 2 || lat < 16 || lat > 72 || lon < -180 || lon > -60)
      return Response.json({ error: "Not a square." }, { status: 400 });
    return Response.json(
      allPlaces()
        .filter(
          (p) =>
            p.lat >= lat && p.lat < lat + 2 && p.lon >= lon && p.lon < lon + 2,
        )
        .sort((a, b) => b.pop - a.pop)
        .map((p) => [p.name, p.st, p.lat, p.lon, p.pop]),
      { headers },
    );
  }
  const n = q.get("n") === "12000" ? 12000 : 3000;
  const rows = allPlaces()
    .sort((a, b) => b.pop - a.pop)
    .slice(0, n)
    .map((p) => {
      const { x, y } = project(p.lon, p.lat);
      return [p.name, Math.round(x * 10) / 10, Math.round(y * 10) / 10];
    });
  return Response.json(rows, { headers });
}
