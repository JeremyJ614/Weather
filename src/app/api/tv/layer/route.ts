import { serviceLayer, type Geometry } from "@/lib/map/geo";
import { getColors } from "@/lib/colors/server";
import { VECTOR, colorFor, legendFor, rank } from "@/lib/map/products";
import { LIMITS, limited } from "@/lib/ratelimit";

/** Coordinates to 0.02° (about 2 km): plenty for a national TV map, a fraction of the bytes. */
function round(g: Geometry): Geometry {
  const r = (c: unknown): unknown =>
    Array.isArray(c) && typeof c[0] === "number"
      ? [Math.round(c[0] * 50) / 50, Math.round(c[1] * 50) / 50]
      : Array.isArray(c)
        ? c.map(r)
        : c;
  return g.coordinates === undefined
    ? g
    : { ...g, coordinates: r(g.coordinates) };
}

/**
 * GET /api/tv/layer?p=<product id> → one national vector product (CPC outlooks, drought, WPC
 * rainfall and excessive rainfall) as colored GeoJSON for the TV's 3D map, with its legend.
 */
export async function GET(req: Request) {
  const slow = limited(req, "tv/layer", LIMITS.frames);
  if (slow) return slow;
  const id = new URL(req.url).searchParams.get("p") ?? "";
  const product = VECTOR.find((v) => v.id === id);
  if (!product) return Response.json({ error: "Unknown map" }, { status: 400 });
  try {
    const [feats, colors] = await Promise.all([
      serviceLayer<Record<string, unknown>>(product.url, 1800),
      getColors(),
    ]);
    const features = feats
      .map((f) => ({
        c: colorFor(product.kind, f.properties, colors),
        r: rank(product.kind, f.properties),
        g: f.geometry,
      }))
      .filter((p): p is { c: string; r: number; g: Geometry } => !!p.c && !!p.g)
      .sort((a, b) => a.r - b.r)
      .map((p) => ({
        type: "Feature",
        properties: { fill: p.c, i: p.r },
        geometry: round(p.g),
      }));
    return Response.json(
      {
        title: product.title,
        legend: legendFor(product.kind, colors),
        data: { type: "FeatureCollection", features },
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=3600",
        },
      },
    );
  } catch {
    return Response.json(
      { error: "NOAA's map service isn't answering right now." },
      { status: 502 },
    );
  }
}
