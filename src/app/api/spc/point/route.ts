import { stepsAt } from "@/lib/colors/spc-server";
import { LIMITS, limited } from "@/lib/ratelimit";

/** GET /api/spc/point?lat=&lon= → one place's probability step (0–5) and outlook level for Days 1–8. */
export async function GET(request: Request) {
  const slow = limited(request, "spc/point", LIMITS.normal);
  if (slow) return slow;
  const q = new URL(request.url).searchParams;
  const lat = Number(q.get("lat"));
  const lon = Number(q.get("lon"));
  if (!Number.isFinite(lat) || !Number.isFinite(lon))
    return Response.json(
      { error: "lat and lon are required" },
      { status: 400 },
    );
  return Response.json(
    { days: await stepsAt(lat, lon) },
    { headers: { "Cache-Control": "public, s-maxage=600" } },
  );
}
