import type { Geometry } from "@/lib/map/geo";
import { activeAlerts } from "@/lib/nws/active";
import { ON_LAND, zones } from "@/lib/warnings/layer";
import { colorOf, isMarine } from "@/lib/warnings/style";
import { inside } from "@/lib/colors/spc-server";
import { LIMITS, limited } from "@/lib/ratelimit";

/**
 * GET /api/ar/cells?lat&lon → storm cells within 150 km for AR Storm View (docs/13 §19): IEM's
 * NEXRAD storm attributes (one per storm, the newest scan when two radars see it), with distance,
 * bearing, motion, tops, hail and rotation, and the warning a cell sits in. Cached two minutes.
 */
const IEM = "https://mesonet.agron.iastate.edu/geojson/nexrad_attr.geojson";
const R = 6371;
const rad = (d: number) => (d * Math.PI) / 180;

function km(a: [number, number], b: [number, number]) {
  const h =
    Math.sin(rad(b[1] - a[1]) / 2) ** 2 +
    Math.cos(rad(a[1])) *
      Math.cos(rad(b[1])) *
      Math.sin(rad(b[0] - a[0]) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function bearing(a: [number, number], b: [number, number]) {
  const y = Math.sin(rad(b[0] - a[0])) * Math.cos(rad(b[1]));
  const x =
    Math.cos(rad(a[1])) * Math.sin(rad(b[1])) -
    Math.sin(rad(a[1])) * Math.cos(rad(b[1])) * Math.cos(rad(b[0] - a[0]));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

type Attr = {
  nexrad: string;
  storm_id: string;
  tvs: string;
  meso: string;
  posh: number;
  poh: number;
  max_size: number;
  max_dbz: number;
  top: number;
  drct: number;
  sknt: number;
  valid: string;
};

/** Land warnings within reach of the view; the storm-based ones alone while NOAA rebuilds its map. */
async function warningsNear(lat: number, lon: number) {
  const up = 1.4;
  const side = up / Math.cos(rad(lat));
  const near = await zones(`prod_type LIKE '%Warning%' AND ${ON_LAND}`, {
    shapes: 0.01,
    near: [lon - side, lat - up, lon + side, lat + up],
  }).then(
    (list) =>
      list.map((z) => ({
        event: String(z.properties.prod_type ?? ""),
        geometry: z.geometry,
      })),
    async () =>
      (await activeAlerts()).map((a) => ({
        event: a.properties.event,
        geometry: a.geometry as Geometry | null,
      })),
  );
  return near.filter(
    (w): w is { event: string; geometry: Geometry } =>
      Boolean(w.geometry) && w.event.endsWith("Warning") && !isMarine(w.event),
  );
}

export async function GET(req: Request) {
  const slow = limited(req, "ar/cells", LIMITS.normal);
  if (slow) return slow;
  const q = new URL(req.url).searchParams;
  const lat = Number(q.get("lat"));
  const lon = Number(q.get("lon"));
  if (!(lat > 15 && lat < 72 && lon > -170 && lon < -60))
    return Response.json({ error: "Pick a place in the US." }, { status: 400 });
  const me: [number, number] = [lon, lat];
  try {
    const [attr, warns] = await Promise.all([
      fetch(IEM, {
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      }).then((r) => (r.ok ? r.json() : { features: [] })),
      warningsNear(lat, lon).catch(() => []),
    ]);
    const near = (
      attr.features as {
        geometry: { coordinates: [number, number] };
        properties: Attr;
      }[]
    )
      .map((f) => ({ f, d: km(me, f.geometry.coordinates) }))
      .filter((x) => x.d <= 150)
      .sort(
        (a, b) =>
          Date.parse(b.f.properties.valid) - Date.parse(a.f.properties.valid),
      );
    const kept: typeof near = [];
    for (const x of near)
      if (
        !kept.some(
          (k) => km(k.f.geometry.coordinates, x.f.geometry.coordinates) < 5,
        )
      )
        kept.push(x);
    const cells = kept.map(({ f, d }) => {
      const [clon, clat] = f.geometry.coordinates;
      const p = f.properties;
      const w = warns.find((x) => inside(x.geometry, clon, clat));
      return {
        id: `${p.nexrad}-${p.storm_id}`,
        lat: clat,
        lon: clon,
        km: Math.round(d * 10) / 10,
        brg: Math.round(bearing(me, [clon, clat])),
        drct: p.drct,
        mph: Math.round(p.sknt * 1.151),
        dbz: p.max_dbz,
        topKft: p.top,
        meso: p.meso !== "NONE" && !!p.meso,
        tvs: p.tvs !== "NONE" && !!p.tvs,
        posh: p.posh,
        hailIn: p.max_size,
        valid: p.valid,
        ...(w
          ? {
              warn: {
                event: w.event,
                color: colorOf(w.event),
              },
            }
          : {}),
      };
    });
    return Response.json(
      { at: new Date().toISOString(), cells },
      {
        headers: {
          "Cache-Control": "public, s-maxage=120, stale-while-revalidate=120",
        },
      },
    );
  } catch {
    return Response.json(
      { error: "Storm data isn't answering right now." },
      { status: 502 },
    );
  }
}
