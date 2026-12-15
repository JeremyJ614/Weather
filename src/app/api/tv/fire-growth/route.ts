import { activeFires } from "@/lib/fire/data";
import { boxOf, within, type Hot } from "@/lib/firegrow/core";
import { meteoFetch } from "@/lib/meteo/fetch";

const WFIGS =
  "https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services";
const FIRMS = "https://firms.modaps.eosdis.nasa.gov/data/active_fire";
const FEEDS = [
  "noaa-20-viirs-c2/csv/J1_VIIRS_C2_USA_contiguous_and_Hawaii_7d.csv",
  "noaa-21-viirs-c2/csv/J2_VIIRS_C2_USA_contiguous_and_Hawaii_7d.csv",
  "suomi-npp-viirs-c2/csv/SUOMI_VIIRS_C2_USA_contiguous_and_Hawaii_7d.csv",
];
const UA = { "User-Agent": "StormSync Weather (https://weather.sswx.space)" };

async function week(): Promise<Hot[]> {
  const all = await Promise.all(
    FEEDS.map(async (f) => {
      const r = await fetch(`${FIRMS}/${f}`, {
        headers: UA,
        cache: "no-store",
        signal: AbortSignal.timeout(25000),
      }).catch(() => null);
      if (!r?.ok) return [];
      const [head, ...rows] = (await r.text()).trim().split("\n");
      const c = head.split(",");
      const [la, lo, d, t, fr] = [
        "latitude",
        "longitude",
        "acq_date",
        "acq_time",
        "frp",
      ].map((k) => c.indexOf(k));
      return rows.flatMap((row): Hot[] => {
        const v = row.split(",");
        const hhmm = (v[t] ?? "").padStart(4, "0");
        const at = Date.parse(
          `${v[d]}T${hhmm.slice(0, 2)}:${hhmm.slice(2)}:00Z`,
        );
        return Number.isFinite(at) ? [[+v[la], +v[lo], at, +v[fr] || 0]] : [];
      });
    }),
  );
  return all.flat();
}

/**
 * GET /api/tv/fire-growth?pick=largest|newest[&name=] → Wildfire Growth Map (W4-24): one active
 * fire (NIFC WFIGS), its official perimeter, the last week of VIIRS fire detections over it
 * (NASA FIRMS) and each day's wind there (Open-Meteo). Cached 30 minutes at the CDN.
 */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const name = (q.get("name") ?? "").trim().toLowerCase();
  const fires = (await activeFires()).filter((f) => f.acres >= 300);
  const week7 = Date.now() - 10 * 864e5;
  const fire =
    (name && fires.find((f) => f.name.toLowerCase().includes(name))) ||
    (q.get("pick") === "newest"
      ? fires
          .filter((f) => f.started && Date.parse(f.started) > week7)
          .sort((a, b) => b.acres - a.acres)[0]
      : undefined) ||
    fires[0];
  const headers = {
    "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=3600",
  };
  if (!fire) return Response.json({ fire: null }, { headers });
  const [perim, hot, wind] = await Promise.all([
    fetch(
      `${WFIGS}/WFIGS_Interagency_Perimeters_Current/FeatureServer/0/query?where=${encodeURIComponent(`attr_UniqueFireIdentifier='${fire.id.replace(/'/g, "")}'`)}&outFields=poly_GISAcres&returnGeometry=true&maxAllowableOffset=0.0008&geometryPrecision=5&outSR=4326&f=geojson`,
      {
        headers: UA,
        next: { revalidate: 1800 },
        signal: AbortSignal.timeout(20000),
      },
    )
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null) as Promise<{
      features?: { geometry: { type: string; coordinates: unknown } }[];
    } | null>,
    week(),
    meteoFetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${fire.lat.toFixed(3)}&longitude=${fire.lon.toFixed(3)}&daily=wind_direction_10m_dominant,wind_speed_10m_max&past_days=7&forecast_days=1&wind_speed_unit=mph&timezone=GMT`,
      { next: { revalidate: 3600 }, signal: AbortSignal.timeout(15000) },
    )
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null) as Promise<{
      daily?: {
        time: string[];
        wind_direction_10m_dominant: (number | null)[];
        wind_speed_10m_max: (number | null)[];
      };
    } | null>,
  ]);
  const geom = perim?.features?.[0]?.geometry ?? null;
  const rings: [number, number][][] =
    geom?.type === "Polygon"
      ? (geom.coordinates as [number, number][][])
      : geom?.type === "MultiPolygon"
        ? (geom.coordinates as [number, number][][][]).flat()
        : [];
  const box = boxOf(rings, fire.lat, fire.lon, fire.acres);
  const mine = within(hot, box).slice(-8000);
  const wd = wind?.daily;
  return Response.json(
    {
      fire,
      perimeter: geom,
      box,
      hot: mine.map((h) => [
        +h[0].toFixed(4),
        +h[1].toFixed(4),
        h[2],
        Math.round(h[3]),
      ]),
      wind: wd
        ? wd.time.map((d, i) => ({
            day: d,
            from: wd.wind_direction_10m_dominant[i],
            mph: wd.wind_speed_10m_max[i],
          }))
        : [],
    },
    { headers },
  );
}
