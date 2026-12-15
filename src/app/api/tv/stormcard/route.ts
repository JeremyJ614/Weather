import { cardFor, latestCard } from "@/lib/stormcard/data";
import { LIMITS, limited } from "@/lib/ratelimit";

/** GET /api/tv/stormcard?day=YYYY-MM-DD → that day's Storm of the Day card; no day: the latest one. */
export async function GET(req: Request) {
  const slow = limited(req, "tv/stormcard", LIMITS.normal);
  if (slow) return slow;
  const day = new URL(req.url).searchParams.get("day") ?? "";
  if (day && !/^\d{4}-\d{2}-\d{2}$/.test(day))
    return Response.json(
      { error: "Pick a day like 2026-05-06." },
      { status: 400 },
    );
  const card = day ? await cardFor(day) : await latestCard();
  return Response.json(
    { card },
    {
      headers: {
        "Cache-Control": `public, s-maxage=${day && Date.now() - Date.parse(day) > 4 * 86400_000 ? 86400 : 900}, stale-while-revalidate=3600`,
      },
    },
  );
}
