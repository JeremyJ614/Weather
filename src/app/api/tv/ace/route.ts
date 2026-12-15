import { liveRace, pastRace } from "@/lib/tropical/aceLive";
import { asVs } from "@/lib/tropical/aceRace";
import { LIMITS, limited } from "@/lib/ratelimit";

/**
 * GET /api/tv/ace → this Atlantic season's energy day by day against three rivals and the average.
 * `vs` picks the rivals (biggest, recent or near); `season` races a finished season instead.
 */
export async function GET(req: Request) {
  const slow = limited(req, "tv/ace", LIMITS.normal);
  if (slow) return slow;
  const q = new URL(req.url).searchParams;
  const vs = asVs(q.get("vs"));
  const year = Number(q.get("season"));
  const race =
    Number.isInteger(year) && year > 1900
      ? pastRace(year, vs)
      : await liveRace(new Date(), vs);
  if (!race)
    return Response.json(
      {
        error: year
          ? "That season is not in the history."
          : "The season's best tracks are not available.",
      },
      { status: year ? 404 : 502 },
    );
  return Response.json(race, {
    headers: {
      "Cache-Control": "public, s-maxage=10800, stale-while-revalidate=21600",
    },
  });
}
