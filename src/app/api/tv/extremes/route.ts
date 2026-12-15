import { liveExtremes, weekRecords } from "@/lib/extremes/data";

/**
 * GET /api/tv/extremes → the TV's Climate Extremes screen: the lower 48's hottest, coldest,
 * windiest, most humid and lowest-pressure stations right now, and the week's biggest records.
 */
export async function GET() {
  const [ex, recs] = await Promise.all([
    liveExtremes().catch(() => null),
    weekRecords(7).catch(() => []),
  ]);
  const year = new Date().getFullYear();
  // Bigger margins over older records rank first; ties last.
  const score = (r: (typeof recs)[number]) => {
    const v = parseFloat(r.value);
    const o = r.old ? parseFloat(r.old) : NaN;
    const margin =
      Number.isFinite(v) && Number.isFinite(o)
        ? Math.abs(v - o) * (r.unit === "in" ? 10 : 1)
        : 0;
    const age = r.oldYear ? Math.max(0, year - Number(r.oldYear)) : 0;
    return (r.tied ? 0 : 5) + margin * 2 + age / 15;
  };
  const top = (k: "hot" | "cold" | "gust" | "humid" | "pressure") =>
    ex?.scopes.lower48[k]?.[0] ?? null;
  return Response.json(
    {
      at: ex?.at ?? null,
      now: ex
        ? {
            hot: top("hot"),
            cold: top("cold"),
            gust: top("gust"),
            humid: top("humid"),
            pressure: top("pressure"),
          }
        : null,
      records: [...recs].sort((a, b) => score(b) - score(a)).slice(0, 5),
      /** How many records of each kind the week has had (the Heat Dome's ticker). */
      counts: recs.reduce<Record<string, number>>((a, r) => {
        a[r.type] = (a[r.type] ?? 0) + 1;
        return a;
      }, {}),
    },
    {
      headers: {
        "Cache-Control": "public, s-maxage=600, stale-while-revalidate=86400",
      },
    },
  );
}
