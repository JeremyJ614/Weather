import { getColors } from "@/lib/colors/server";
import { snowDayLayers, snowIndex } from "@/lib/winter/verify";
import { LIMITS, limited } from "@/lib/ratelimit";

/** GET /api/winter/verify → recent graded snow days; ?date=YYYY-MM-DD → that day's two maps. */
export async function GET(req: Request) {
  const slow = limited(req, "winter/verify", LIMITS.normal);
  if (slow) return slow;
  const q = new URL(req.url).searchParams;
  const date = q.get("date");
  const part = q.get("part");
  const headers = {
    "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
  };
  if (!date) return Response.json(await snowIndex(), { headers });
  const d = await snowDayLayers(date, await getColors());
  if (!d)
    return Response.json(
      { error: "No snapshot for that day." },
      { status: 404 },
    );
  if (part === "forecast" || part === "observed")
    return Response.json(d[part], { headers });
  return Response.json(
    { date: d.date, grade: d.grade, verified: d.verified },
    { headers },
  );
}
