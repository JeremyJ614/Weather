import { earthNow } from "@/lib/earth/watch";
import { shared } from "@/lib/net/shared";

/** Earth Watch's events (B10), held at the edge for 5 minutes (no cache write on Vercel). */
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return Response.json(await shared("earth-watch", 285_000, earthNow), {
      headers: {
        "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
      },
    });
  } catch {
    return Response.json(
      { error: "The global feeds aren't answering right now." },
      { status: 502 },
    );
  }
}
