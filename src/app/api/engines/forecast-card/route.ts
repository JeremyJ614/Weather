import { ENGINES, VERIFY_TOWNS } from "@/lib/engines/verify-towns";

/**
 * GET /api/engines/forecast-card → the forecast engines' last 30 days: per engine the average
 * miss on highs and lows, how often rain was called right, the average wind miss, the bias, an
 * overall score, and the same per town. From forecast_scores (public), cached an hour.
 */
type Row = {
  day: string;
  town: string;
  engine: string;
  hi_err: number | null;
  lo_err: number | null;
  rain_hit: boolean | null;
  wind_err: number | null;
};

function grade(rows: Row[]) {
  const nums = (k: "hi_err" | "lo_err" | "wind_err") =>
    rows.map((r) => r[k]).filter((v): v is number => v != null);
  const mae = (a: number[]) =>
    a.length
      ? Math.round((a.reduce((t, v) => t + Math.abs(v), 0) / a.length) * 10) /
        10
      : null;
  const bias = (a: number[]) =>
    a.length
      ? Math.round((a.reduce((t, v) => t + v, 0) / a.length) * 10) / 10
      : null;
  const rain = rows
    .map((r) => r.rain_hit)
    .filter((v): v is boolean => v != null);
  const hi = mae(nums("hi_err"));
  const lo = mae(nums("lo_err"));
  const wind = mae(nums("wind_err"));
  const rainPct = rain.length
    ? Math.round((rain.filter(Boolean).length / rain.length) * 100)
    : null;
  // 100 is perfect: each degree of average miss on highs or lows costs 6, each 10% of rain calls
  // missed costs 5, each mph of wind miss costs 2.
  const score =
    hi == null || lo == null
      ? null
      : Math.max(
          0,
          Math.round(
            100 -
              (hi + lo) * 3 -
              (rainPct == null ? 0 : (100 - rainPct) / 2) -
              (wind ?? 0) * 2,
          ),
        );
  return {
    n: rows.length,
    hi,
    lo,
    rainPct,
    wind,
    hiBias: bias(nums("hi_err")),
    loBias: bias(nums("lo_err")),
    score,
  };
}

export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return Response.json({ engines: [] });
  const since = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  try {
    const r = await fetch(
      `${url}/rest/v1/forecast_scores?select=day,town,engine,hi_err,lo_err,rain_hit,wind_err&day=gte.${since}&limit=10000`,
      { headers: { apikey: key }, next: { revalidate: 3600 } },
    );
    const rows = r.ok ? ((await r.json()) as Row[]) : [];
    const days = new Set(rows.map((x) => x.day)).size;
    const engines = ENGINES.map((e) => {
      const mine = rows.filter((x) => x.engine === e.id);
      return {
        id: e.id,
        label: e.label,
        ...grade(mine),
        towns: VERIFY_TOWNS.map((t) => ({
          id: t.id,
          name: `${t.name}, ${t.st}`,
          ...grade(mine.filter((x) => x.town === t.id)),
        })).filter((t) => t.n > 0),
      };
    }).filter((e) => e.n > 0);
    engines.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
    return Response.json(
      { days, engines },
      {
        headers: {
          "Cache-Control":
            "public, s-maxage=3600, stale-while-revalidate=86400",
        },
      },
    );
  } catch {
    return Response.json({ days: 0, engines: [] });
  }
}
