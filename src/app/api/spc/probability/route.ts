import { getColors } from "@/lib/colors/server";
import { probabilityLayer } from "@/lib/colors/spc-server";
import { LIMITS, limited } from "@/lib/ratelimit";

/** GET /api/spc/probability?day=1 → VIP's severe probability map for one day; ?set=all → all eight, keyed by day. */
const CACHE = {
  "Cache-Control": "public, s-maxage=600, stale-while-revalidate=1800",
};
export async function GET(request: Request) {
  const slow = limited(request, "spc/probability", LIMITS.normal);
  if (slow) return slow;
  const q = new URL(request.url).searchParams;
  if (q.get("set") === "all") {
    const colors = await getColors();
    const got = await Promise.all(
      [1, 2, 3, 4, 5, 6, 7, 8].map(async (d) => [
        String(d),
        await probabilityLayer(d, colors).catch(() => null),
      ]),
    );
    const maps = Object.fromEntries(got.filter(([, v]) => v));
    return Object.keys(maps).length
      ? Response.json({ maps }, { headers: CACHE })
      : Response.json(
          { error: "SPC isn't answering right now." },
          { status: 502 },
        );
  }
  const day = Number(q.get("day"));
  if (!Number.isInteger(day) || day < 1 || day > 8)
    return Response.json({ error: "Unknown day" }, { status: 400 });
  try {
    return Response.json(await probabilityLayer(day, await getColors()), {
      headers: CACHE,
    });
  } catch {
    return Response.json(
      { error: "SPC isn't answering right now." },
      { status: 502 },
    );
  }
}
