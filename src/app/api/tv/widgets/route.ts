import { citySnow } from "@/lib/winter/data";
import { regionalOutlook } from "@/lib/patterns/data";
import { recentSnaps } from "@/lib/sswxcon/live";
import { supabaseAdmin } from "@/lib/supabase/admin";

/**
 * GET /api/tv/widgets?w=snow|trend|regions → the data behind the TV's pinned widgets that no
 * public endpoint serves yet: City Snowfall (Winter Center), the SSWXCon 48-hour trend, and
 * Weather Patterns' 7-day outlook by region. Open to guests, so widgets play after plan locks.
 */
export async function GET(req: Request) {
  const w = new URL(req.url).searchParams.get("w");
  const cache = {
    "Cache-Control": "public, s-maxage=900, stale-while-revalidate=1800",
  };
  try {
    if (w === "snow")
      return Response.json({ cities: await citySnow() }, { headers: cache });
    if (w === "trend")
      return Response.json(
        { snaps: await recentSnaps(supabaseAdmin() as never) },
        { headers: cache },
      );
    if (w === "regions")
      return Response.json(
        { days: await regionalOutlook() },
        { headers: cache },
      );
  } catch {
    return Response.json(
      { error: "Not available right now." },
      { status: 502 },
    );
  }
  return Response.json({ error: "Unknown widget" }, { status: 400 });
}
