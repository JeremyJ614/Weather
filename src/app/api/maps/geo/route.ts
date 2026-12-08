import { serviceLayer, type Geometry } from "@/lib/map/geo";
import { getColors } from "@/lib/colors/server";
import { pick } from "@/lib/colors/pick";
import { SPC_PALETTES } from "@/lib/colors/spc";
import { colorOf, isMarine, rankOf } from "@/lib/warnings/style";
import { LIMITS, limited } from "@/lib/ratelimit";

/**
 * GET /api/maps/geo?k=spc1|spc2|spc3|warnings|alerts → a GeoJSON overlay for any WeatherMap (Satellite
 * Studio, Panorama, TV): SPC categorical outlooks and active land warnings, each feature carrying
 * its admin color as `fill` (most dangerous last, so it draws on top).
 */
const SPC = (d: number) =>
  `https://www.spc.noaa.gov/products/outlook/day${d}otlk_cat.nolyr.geojson`;
const WWA =
  "https://mapservices.weather.noaa.gov/eventdriven/rest/services/WWA/watch_warn_adv/MapServer/1";
const LEVEL: Record<string, number> = {
  TSTM: 0,
  MRGL: 1,
  SLGT: 2,
  ENH: 3,
  MDT: 4,
  HIGH: 5,
};

/** Coordinates to 0.01° (about 1 km): plenty for an overlay, a fraction of the bytes. */
function round(g: Geometry): Geometry {
  const r = (c: unknown): unknown =>
    Array.isArray(c) && typeof c[0] === "number"
      ? [Math.round(c[0] * 100) / 100, Math.round(c[1] * 100) / 100]
      : Array.isArray(c)
        ? c.map(r)
        : c;
  return g.coordinates === undefined
    ? g
    : { ...g, coordinates: r(g.coordinates) };
}

export async function GET(req: Request) {
  const slow = limited(req, "maps/geo", LIMITS.normal);
  if (slow) return slow;
  const k = new URL(req.url).searchParams.get("k") ?? "";
  const day = /^spc([123])$/.exec(k)?.[1];
  if (!day && k !== "warnings" && k !== "alerts")
    return Response.json({ error: "Unknown overlay" }, { status: 400 });
  try {
    const colors = await getColors();
    let features: object[];
    if (day) {
      const feats = await serviceLayer<{ LABEL?: string }>(SPC(+day), 900);
      features = feats
        .map((f) => ({ f, i: LEVEL[String(f.properties.LABEL)] ?? -1 }))
        .filter((x) => x.i >= 0 && x.f.geometry)
        .sort((a, b) => a.i - b.i)
        .map(({ f, i }) => ({
          type: "Feature",
          properties: {
            label: String(f.properties.LABEL),
            level: i,
            fill: pick(colors, `spc:cat:${i}`, SPC_PALETTES.cat[i].color),
          },
          geometry: round(f.geometry),
        }));
    } else {
      const feats = await serviceLayer<{ prod_type?: string }>(
        WWA,
        120,
        false,
        k === "alerts"
          ? "prod_type LIKE '%Warning%' OR prod_type LIKE '%Watch%' OR prod_type LIKE '%Advisory%' OR prod_type LIKE '%Statement%'"
          : "prod_type LIKE '%Warning%'",
      );
      features = feats
        .map((f) => ({ f, ev: String(f.properties.prod_type ?? "") }))
        .filter((x) => x.ev && x.f.geometry && !isMarine(x.ev))
        .sort((a, b) => rankOf(b.ev) - rankOf(a.ev))
        .map(({ f, ev }) => ({
          type: "Feature",
          properties: {
            event: ev,
            fill: pick(colors, `warn:${ev}`, colorOf(ev)),
          },
          geometry: round(f.geometry),
        }));
    }
    return Response.json(
      { type: "FeatureCollection", features },
      {
        headers: {
          "Cache-Control": `public, s-maxage=${day ? 900 : 120}, stale-while-revalidate=600`,
        },
      },
    );
  } catch {
    return Response.json(
      { error: "The overlay is unavailable right now." },
      { status: 502 },
    );
  }
}
