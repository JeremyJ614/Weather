import { LAKES, daylightWindow, type LakeTemp } from "@/lib/lakefx/core";
import { meteoFetch } from "@/lib/meteo/fetch";

const UA = { "User-Agent": "StormSync Weather (https://weather.sswx.space)" };

async function water(station: string): Promise<number | null> {
  const r = await fetch(
    `https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?product=water_temperature&station=${station}&date=latest&units=metric&format=json&time_zone=gmt`,
    {
      headers: UA,
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(12000),
    },
  ).catch(() => null);
  if (!r?.ok) return null;
  const j = (await r.json().catch(() => null)) as {
    data?: { v: string }[];
  } | null;
  const v = Number(j?.data?.[0]?.v);
  return Number.isFinite(v) ? v : null;
}

/**
 * GET /api/tv/lakefx → Lake Effect From Space (W4-14): each Great Lake's water temperature (NOAA
 * CO-OPS harbor sensors) against the air at 850 mb over it now (Open-Meteo, GFS), and the visible
 * satellite window. The snow itself is NOHRSC's analysis on the data branch (scripts/lakefx_snow.py).
 */
export async function GET() {
  const now = Date.now();
  const [waters, air] = await Promise.all([
    Promise.all(LAKES.map((l) => water(l.station))),
    meteoFetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${LAKES.map((l) => l.at[0]).join(",")}&longitude=${LAKES.map((l) => l.at[1]).join(",")}&current=temperature_850hPa&models=gfs_seamless`,
      { next: { revalidate: 3600 }, signal: AbortSignal.timeout(15000) },
    )
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null) as Promise<
      { current?: { temperature_850hPa?: number } }[] | null
    >,
  ]);
  const lakes: LakeTemp[] = LAKES.map((l, i) => {
    const a = Array.isArray(air)
      ? air[i]?.current?.temperature_850hPa
      : undefined;
    return {
      id: l.id,
      name: l.name,
      water: waters[i] ?? null,
      air: typeof a === "number" ? a : null,
    };
  });
  return Response.json(
    {
      lakes,
      sat: daylightWindow(now),
    },
    {
      headers: {
        "Cache-Control": "public, s-maxage=900, stale-while-revalidate=1800",
      },
    },
  );
}
