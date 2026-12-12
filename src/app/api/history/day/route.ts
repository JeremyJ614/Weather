import { clipOf } from "@/lib/history/clip";
import { readDay, todayMd, validMd } from "@/lib/history/days";
import { LIMITS, limited } from "@/lib/ratelimit";

/**
 * GET /api/history/day?md=12-12 → the date's featured storm as a small clip payload (tracks,
 * reports, storm path, the year-by-year timeline and the words). Today's date by default.
 * Read from the stored `history_days` row; the morning job fills it, so this never builds one.
 */
export async function GET(request: Request) {
  const slow = limited(request, "history/day", LIMITS.normal);
  if (slow) return slow;
  const asked = new URL(request.url).searchParams.get("md");
  const md = validMd(asked) ? asked! : todayMd();
  try {
    const day = await readDay(md);
    const clip = day ? clipOf(day) : null;
    if (!clip)
      return Response.json(
        { error: "That date's storm is not ready yet." },
        { status: 404 },
      );
    return Response.json(clip, {
      headers: {
        "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=7200",
      },
    });
  } catch {
    return Response.json(
      { error: "On This Day is unavailable." },
      { status: 502 },
    );
  }
}
