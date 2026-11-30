import { LIMITS, limited } from "@/lib/ratelimit";

type Reading = {
  primary?: number;
  primaryUnit?: string;
  secondary?: number;
  secondaryUnit?: string;
  floodCategory?: string;
  validTime?: string;
};
const reading = (r?: Reading) =>
  r && typeof r.primary === "number" && r.primary > -900
    ? {
        stage: r.primary,
        unit: r.primaryUnit || "ft",
        // m³/s, from the gauge's kcfs or cfs (stage-only gauges have none).
        flow:
          typeof r.secondary === "number" && r.secondary > 0
            ? Math.round(
                (r.secondary *
                  (/^kcfs$/i.test(r.secondaryUnit ?? "") ? 1000 : 1)) /
                  35.3147,
              )
            : null,
        cat: r.floodCategory ?? "",
        at: r.validTime ?? "",
      }
    : null;

/**
 * GET /api/flood/gauge?lid=EADM7 → the NWS gauge's latest reading, its forecast crest, and its
 * flood stages (NOAA National Water Prediction Service), cached 15 minutes.
 */
export async function GET(request: Request) {
  const slow = limited(request, "flood/gauge", LIMITS.normal);
  if (slow) return slow;
  const lid = (
    new URL(request.url).searchParams.get("lid") ?? ""
  ).toUpperCase();
  if (!/^[A-Z0-9]{3,6}$/.test(lid))
    return Response.json({ error: "Unknown gauge" }, { status: 400 });
  try {
    const r = await fetch(`https://api.water.noaa.gov/nwps/v1/gauges/${lid}`, {
      next: { revalidate: 900 },
      signal: AbortSignal.timeout(10000),
    });
    if (!r.ok) throw new Error(String(r.status));
    const g = (await r.json()) as {
      name?: string;
      status?: { observed?: Reading; forecast?: Reading };
      flood?: {
        stageUnits?: string;
        categories?: Record<string, { stage?: number }>;
      };
    };
    const cats = g.flood?.categories ?? {};
    const stage = (k: string) => {
      const v = cats[k]?.stage;
      return typeof v === "number" && v > -900 ? v : null;
    };
    return Response.json(
      {
        name: g.name ?? lid,
        now: reading(g.status?.observed),
        next: reading(g.status?.forecast),
        flood: {
          action: stage("action"),
          minor: stage("minor"),
          moderate: stage("moderate"),
          major: stage("major"),
        },
        url: `https://water.noaa.gov/gauges/${lid.toLowerCase()}`,
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=900, stale-while-revalidate=1800",
        },
      },
    );
  } catch {
    return Response.json(
      { error: "The NWS gauge isn't answering right now." },
      { status: 502 },
    );
  }
}
