import { getColors } from "@/lib/colors/server";
import { pick } from "@/lib/colors/pick";
import { bandOf, OUT_SCALES, type OutScale } from "@/lib/hazards/outages";

/**
 * GET /api/outages?scale=COUNTY|H3_MEDIUM|H3_HIGH → { updated, reporting, total, areas } from DOE
 * ODIN (Oak Ridge): every area with power out, customers out, each utility's numbers (with how
 * many customers it serves in all, when it says) and the band color. H3 scales are finer hexagons where utilities report them
 * (counties elsewhere). Cached 10 minutes at the edge.
 */
type Raw = {
  id: string;
  countyName?: string | null;
  stateName?: string | null;
  metersOut: number;
  precisionLabel?: string;
  feature?: { type: string; coordinates: unknown };
  outages?: {
    utilityName?: string;
    metersOut?: number;
    metersServed?: number | null;
  }[];
};
type Status = { hasError?: boolean; receivedDate?: string };
const r3 = (c: unknown): unknown =>
  Array.isArray(c) && typeof c[0] === "number"
    ? [Math.round(c[0] * 1000) / 1000, Math.round(c[1] * 1000) / 1000]
    : Array.isArray(c)
      ? c.map(r3)
      : c;
const ODIN = "https://odin.ornl.gov/odi";

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get("scale") ?? "COUNTY";
  const scale: OutScale = (OUT_SCALES as readonly string[]).includes(q)
    ? (q as OutScale)
    : "COUNTY";
  try {
    const [r, st, colors] = await Promise.all([
      fetch(`${ODIN}/map?scale=${scale}`, {
        next: { revalidate: 600 },
        signal: AbortSignal.timeout(20000),
      }),
      fetch(`${ODIN}/status`, {
        next: { revalidate: 600 },
        signal: AbortSignal.timeout(15000),
      }).catch(() => null),
      getColors(),
    ]);
    if (!r.ok) throw new Error(String(r.status));
    const rows = (await r.json()) as Raw[];
    const status = (st?.ok ? ((await st.json()) as Status[]) : []).filter(
      (u) => !u.hasError,
    );
    const updated =
      status
        .map((u) => u.receivedDate ?? "")
        .sort()
        .at(-1) || new Date().toISOString();
    let total = 0;
    const features = rows
      .filter((x) => x.feature && x.metersOut > 0)
      .map((x) => {
        const utils = new Map<string, { out: number; served: number | null }>();
        for (const o of x.outages ?? []) {
          const name = o.utilityName ?? "Utility";
          const u = utils.get(name) ?? { out: 0, served: null };
          u.out += o.metersOut ?? 0;
          // A utility's whole service area, not this county's.
          if (o.metersServed)
            u.served = Math.max(u.served ?? 0, o.metersServed);
          utils.set(name, u);
        }
        const b = bandOf(x.metersOut);
        total += x.metersOut;
        return {
          type: "Feature",
          properties: {
            id: x.id,
            name: x.countyName
              ? `${x.countyName} County, ${x.stateName ?? ""}`.replace(
                  /, $/,
                  "",
                )
              : `Part of ${x.stateName ?? "the area"}`,
            out: x.metersOut,
            utilities: JSON.stringify(
              [...utils].map(([name, v]) => ({ name, ...v })),
            ),
            precision: x.precisionLabel ?? "",
            fill: pick(colors, `outage:${b.key}`, b.def),
            a: b.a,
          },
          geometry: {
            type: x.feature!.type,
            coordinates: r3(x.feature!.coordinates),
          },
        };
      })
      // The worst drawn last, on top.
      .sort((a, b) => a.properties.out - b.properties.out);
    return Response.json(
      {
        scale,
        updated,
        reporting: status.length,
        total,
        areas: { type: "FeatureCollection", features },
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=600, stale-while-revalidate=1200",
        },
      },
    );
  } catch {
    return Response.json(
      { error: "DOE ODIN isn't answering right now." },
      { status: 502 },
    );
  }
}
