import { getColors } from "@/lib/colors/server";
import { outlookLayer } from "@/lib/colors/spc-server";
import type { Hazard } from "@/lib/colors/spc";
import { LIMITS, limited } from "@/lib/ratelimit";

const HAZ = new Set(["cat", "torn", "hail", "wind"]);

/** Every map the SPC page offers: seven types for Days 1 and 2, one for Days 3 to 8. */
const ALL = [
  ...[1, 2].flatMap((day) => [
    { day, hazard: "cat" as Hazard, intensity: false },
    ...(["torn", "hail", "wind"] as Hazard[]).flatMap((hazard) => [
      { day, hazard, intensity: false },
      { day, hazard, intensity: true },
    ]),
  ]),
  ...[3, 4, 5, 6, 7, 8].map((day) => ({
    day,
    hazard: "cat" as Hazard,
    intensity: false,
  })),
];
const CACHE = {
  "Cache-Control": "public, s-maxage=600, stale-while-revalidate=1800",
};

/**
 * GET /api/spc/outlook?day=1&hazard=torn&intensity=1 → one outlook map in VIP's palette;
 * ?set=all → every one of them in a single answer, keyed "day|hazard|intensity" (the page used
 * to ask 20 times).
 */
export async function GET(request: Request) {
  const slow = limited(request, "spc/outlook", LIMITS.normal);
  if (slow) return slow;
  const q = new URL(request.url).searchParams;
  if (q.get("set") === "all") {
    const colors = await getColors();
    const got = await Promise.all(
      ALL.map(async ({ day, hazard, intensity }) => [
        `${day}|${hazard}|${intensity ? 1 : 0}`,
        await outlookLayer(day, hazard, intensity, colors).catch(() => null),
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
  const hazard = q.get("hazard") ?? "cat";
  if (!Number.isInteger(day) || day < 1 || day > 8 || !HAZ.has(hazard))
    return Response.json({ error: "Unknown outlook" }, { status: 400 });
  try {
    const layer = await outlookLayer(
      day,
      hazard as Hazard,
      q.get("intensity") === "1",
      await getColors(),
    );
    return Response.json(layer, { headers: CACHE });
  } catch {
    return Response.json(
      { error: "SPC isn't answering right now." },
      { status: 502 },
    );
  }
}
