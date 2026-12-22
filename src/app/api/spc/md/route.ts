import { inside } from "@/lib/nws/area";
import { LIMITS, limited } from "@/lib/ratelimit";
import { mesoscale } from "@/lib/spc/md";

/**
 * GET /api/spc/md → active SPC mesoscale discussions (or the last 72 h if none), the same answer
 * for everyone. `?lat=&lon=` (an app opened before 2026-12-22) also marks the ones over a place.
 */
export async function GET(request: Request) {
  const slow = limited(request, "spc/md", LIMITS.normal);
  if (slow) return slow;
  const q = new URL(request.url).searchParams;
  const lat = q.has("lat") ? Number(q.get("lat")) : NaN;
  const lon = q.has("lon") ? Number(q.get("lon")) : NaN;
  try {
    const d = await mesoscale();
    return Response.json(
      Number.isFinite(lat) && Number.isFinite(lon)
        ? {
            ...d,
            mds: d.mds.map((m) => ({
              ...m,
              here: m.area ? inside(m.area, lon, lat) : false,
            })),
          }
        : d,
      {
        headers: {
          "Cache-Control": "public, s-maxage=120, stale-while-revalidate=300",
        },
      },
    );
  } catch {
    return Response.json(
      { error: "The SPC mesoscale feed isn't answering right now." },
      { status: 502 },
    );
  }
}
