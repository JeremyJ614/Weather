import { parseStormList } from "@/lib/tropical/spaghetti";
import { LIMITS, limited } from "@/lib/ratelimit";

/**
 * GET /api/tropical/archive → named Atlantic and Pacific storms from this season and the two
 * before it (NHC's storm list), for Model Tracks when nothing is active. Cached for 6 hours.
 */
export async function GET(req: Request) {
  const slow = limited(req, "tropical/archive", LIMITS.normal);
  if (slow) return slow;
  try {
    const r = await fetch(
      "https://ftp.nhc.noaa.gov/atcf/index/storm_list.txt",
      { cache: "no-store", signal: AbortSignal.timeout(15000) },
    );
    if (!r.ok) throw new Error();
    const since = new Date().getUTCFullYear() - 2;
    return Response.json(
      { storms: parseStormList(await r.text(), since) },
      {
        headers: {
          "Cache-Control":
            "public, s-maxage=21600, stale-while-revalidate=86400",
        },
      },
    );
  } catch {
    return Response.json(
      { error: "NHC's storm list isn't answering right now." },
      { status: 502 },
    );
  }
}
