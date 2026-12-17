import { getColors } from "@/lib/colors/server";
import { pick } from "@/lib/colors/pick";
import {
  adaptOdin,
  ODIN_DATASET,
  ODIN_EXPORT,
  STALE_MS,
  type OdinRow,
} from "@/lib/hazards/outages";

/**
 * GET /api/outages → { scale, updated, stale, reporting, total, areas } from DOE ODIN's county feed
 * on ORNL's open data portal (one row per utility per county, summed per county by `adaptOdin`).
 * One fetch per 10 minutes at the edge. When the source fails, the last good answer this server
 * holds is served with its own time and `stale: true`; with none, an honest 502. Never invented.
 */
type Body = {
  scale: "COUNTY";
  updated: string;
  stale: boolean;
  /** Why the numbers may be old, in words for the page. */
  note?: string;
  reporting: number;
  total: number;
  areas: { type: "FeatureCollection"; features: unknown[] };
};
let last: Body | null = null;

const HEAD = {
  "Cache-Control":
    "public, s-maxage=600, stale-while-revalidate=1200, stale-if-error=86400",
};

export async function GET() {
  try {
    const [r, meta, colors] = await Promise.all([
      fetch(ODIN_EXPORT, {
        cache: "no-store",
        signal: AbortSignal.timeout(20000),
      }),
      fetch(ODIN_DATASET, {
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      })
        .then((x) => (x.ok ? x.json() : null))
        .catch(() => null),
      getColors(),
    ]);
    if (!r.ok) throw new Error(`ODIN ${r.status}`);
    const fc = (await r.json()) as { features?: OdinRow[] };
    if (!Array.isArray(fc.features)) throw new Error("ODIN shape");
    const res = adaptOdin(fc.features, (k, d) => pick(colors, k, d));
    const m = (meta as { metas?: { default?: Record<string, unknown> } } | null)
      ?.metas?.default;
    const updated =
      (typeof m?.data_processed === "string" && m.data_processed) ||
      res.newest ||
      new Date().toISOString();
    const stale = Date.now() - Date.parse(updated) > STALE_MS;
    const body: Body = {
      scale: "COUNTY",
      updated,
      stale,
      note: !stale
        ? undefined
        : Date.now() - Date.parse(updated) > 2 * 86_400_000
          ? "The Department of Energy's ODIN outage feed has sent nothing new since then; it's down on their end, not ours. These are its last numbers, and the map updates by itself when the feed comes back."
          : "ODIN hasn't sent new numbers since this time, so these may be out of date.",
      reporting: res.reporting,
      total: res.total,
      areas: { type: "FeatureCollection", features: res.features },
    };
    last = body;
    return Response.json(body, { headers: HEAD });
  } catch {
    if (last)
      return Response.json(
        {
          ...last,
          stale: true,
          note: "ODIN isn't answering right now; these are the last numbers it sent.",
        },
        { headers: { "Cache-Control": "public, s-maxage=60" } },
      );
    return Response.json(
      { error: "DOE's outage feed (ODIN) isn't answering right now." },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
