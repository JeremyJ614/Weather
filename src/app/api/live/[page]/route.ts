import { shared } from "@/lib/net/shared";
import { LIVE, type LivePage } from "@/lib/pages/live";
import { LIMITS, limited } from "@/lib/ratelimit";
import { getSiteDefaults } from "@/lib/settings";

export const maxDuration = 60;

/** GET /api/live/winter-center → that page's newest numbers, held at the edge (lib/pages/live). */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ page: string }> },
) {
  const slow = limited(request, "live", LIMITS.normal);
  if (slow) return slow;
  const { page } = await params;
  const feed = Object.hasOwn(LIVE, page) ? LIVE[page as LivePage] : null;
  if (!feed || (await getSiteDefaults()).disabled.includes(feed.off))
    return Response.json({ error: "Not found" }, { status: 404 });
  const answer = await shared(
    `live:${page}:${"day" in feed ? feed.day() : ""}`,
    // Just under the edge's own hold, so a region asking again gets a new one.
    feed.ttl * 950,
    async () => {
      const data = await feed.load();
      return data ? { at: Date.now(), data } : null;
    },
  ).catch(() => null);
  return answer
    ? Response.json(answer, {
        headers: {
          "Cache-Control": `public, s-maxage=${feed.ttl}, stale-while-revalidate=${feed.ttl}`,
        },
      })
    : Response.json(
        { error: "The source isn't answering right now." },
        { status: 502 },
      );
}
