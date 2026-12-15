import {
  LAKES,
  ALL_BOX,
  daylightWindow,
  topTowns,
  type LakeTemp,
} from "@/lib/lakefx/core";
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
 * CO-OPS harbor sensors) against the air at 850 mb over it now (Open-Meteo, GFS), the towns with
 * the most snow in the last two days (IEM storm reports) and the visible satellite window.
 */
export async function GET() {
  const now = Date.now();
  const sts = new Date(now - 48 * 3600_000).toISOString().slice(0, 16) + "Z";
  const ets = new Date(now).toISOString().slice(0, 16) + "Z";
  const [waters, air, lsr] = await Promise.all([
    Promise.all(LAKES.map((l) => water(l.station))),
    meteoFetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${LAKES.map((l) => l.at[0]).join(",")}&longitude=${LAKES.map((l) => l.at[1]).join(",")}&current=temperature_850hPa&models=gfs_seamless`,
      { next: { revalidate: 3600 }, signal: AbortSignal.timeout(15000) },
    )
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null) as Promise<
      { current?: { temperature_850hPa?: number } }[] | null
    >,
    fetch(
      `https://mesonet.agron.iastate.edu/geojson/lsr.geojson?sts=${sts}&ets=${ets}`,
      {
        headers: UA,
        next: { revalidate: 1800 },
        signal: AbortSignal.timeout(15000),
      },
    )
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null) as Promise<{
      features?: { properties: Record<string, unknown> }[];
    } | null>,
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
  const reports = (lsr?.features ?? []).map(
    (f) => f.properties as Parameters<typeof topTowns>[0][number],
  );
  return Response.json(
    {
      lakes,
      towns: topTowns(reports, ALL_BOX, 40),
      sat: daylightWindow(now),
      radarEnd: Math.floor((now - 8 * 60_000) / 300_000) * 300_000,
      since: sts,
    },
    {
      headers: {
        "Cache-Control": "public, s-maxage=900, stale-while-revalidate=1800",
      },
    },
  );
}
