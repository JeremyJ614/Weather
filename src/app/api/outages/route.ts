import { getColors } from "@/lib/colors/server";
import { pick } from "@/lib/colors/pick";
import { bandOf } from "@/lib/hazards/outages";

/**
 * GET /api/outages → { updated, areas } county outage polygons from DOE ODIN (Oak Ridge), each
 * with customers out, served (when the utility reports it), utilities and its band color.
 */
type Raw = {
  id: string;
  countyName: string;
  stateName: string;
  metersOut: number;
  precisionLabel?: string;
  feature?: { type: string; coordinates: unknown };
  outages?: {
    utilityName?: string;
    metersOut?: number;
    metersServed?: number | null;
  }[];
};
const r3 = (c: unknown): unknown =>
  Array.isArray(c) && typeof c[0] === "number"
    ? [Math.round(c[0] * 1000) / 1000, Math.round(c[1] * 1000) / 1000]
    : Array.isArray(c)
      ? c.map(r3)
      : c;

export async function GET() {
  try {
    const [r, colors] = await Promise.all([
      fetch("https://odin.ornl.gov/odi/map?scale=COUNTY", {
        next: { revalidate: 600 },
        signal: AbortSignal.timeout(20000),
      }),
      getColors(),
    ]);
    if (!r.ok) throw new Error(String(r.status));
    const rows = (await r.json()) as Raw[];
    const features = rows
      .filter((x) => x.feature && x.metersOut > 0)
      .sort((a, b) => a.metersOut - b.metersOut)
      .map((x) => {
        const utils = new Map<string, { out: number; served: number | null }>();
        for (const o of x.outages ?? []) {
          const u = utils.get(o.utilityName ?? "Utility") ?? {
            out: 0,
            served: null,
          };
          u.out += o.metersOut ?? 0;
          if (o.metersServed) u.served = (u.served ?? 0) + o.metersServed;
          utils.set(o.utilityName ?? "Utility", u);
        }
        const b = bandOf(x.metersOut);
        return {
          type: "Feature",
          properties: {
            id: x.id,
            name: `${x.countyName} County, ${x.stateName}`,
            out: x.metersOut,
            utilities: JSON.stringify(
              [...utils].map(([name, v]) => ({ name, ...v })),
            ),
            precision: x.precisionLabel ?? "",
            fill: pick(colors, `outage:${b.key}`, b.def),
          },
          geometry: {
            type: x.feature!.type,
            coordinates: r3(x.feature!.coordinates),
          },
        };
      });
    return Response.json(
      {
        updated: new Date().toISOString(),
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
