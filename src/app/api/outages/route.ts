import { after } from "next/server";
import { getColors } from "@/lib/colors/server";
import { pick } from "@/lib/colors/pick";
import { dispatch } from "@/lib/jobs/dispatch";
import {
  adaptOdin,
  ODIN_DATASET,
  ODIN_EXPORT,
  odinGaps,
  STALE_MS,
  UTILITY_FILE,
  utilityRows,
  type OdinRow,
  type UtilityFile,
} from "@/lib/hazards/outages";

/**
 * GET /api/outages → customers out per county, from the utilities' own outage maps (the file
 * .github/workflows/outages.yml replaces every 30 minutes). DOE's ODIN feed fills counties no
 * utility file covers while it's fresh, and stands in when the file can't be read. One read per
 * 10 minutes at the edge. With no source at all, the last good answer this server holds is served
 * with its own time and `stale: true`; with none, an honest 502. Never invented.
 */
type Body = {
  scale: "COUNTY";
  source: "utilities" | "odin";
  updated: string;
  stale: boolean;
  /** Why the numbers may be old, in words for the page. */
  note?: string;
  reporting: number;
  total: number;
  /** What the map covers: utilities read, counties they report on and customers they serve. */
  covers?: {
    utilities: string[];
    counties: number;
    served: number;
    missing: string[];
  };
  areas: { type: "FeatureCollection"; features: unknown[] };
};
let last: Body | null = null;

/** A missed half-hourly read is asked for again by whoever looks next (at most every 10 minutes). */
const LATE_MS = 45 * 60_000;
let asked = 0;
function askAgain(built: string | undefined) {
  if (built && Date.now() - Date.parse(built) < LATE_MS) return;
  if (Date.now() - asked < 10 * 60_000) return;
  asked = Date.now();
  after(() => dispatch("outages"));
}

const HEAD = {
  "Cache-Control":
    "public, s-maxage=600, stale-while-revalidate=1200, stale-if-error=86400",
};

async function read<T>(url: string, ms: number): Promise<T> {
  const r = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(ms),
  });
  if (!r.ok) throw new Error(`${url} ${r.status}`);
  return r.json() as Promise<T>;
}

const utilityFile = () =>
  read<UtilityFile>(UTILITY_FILE, 8000)
    .catch(() => read<UtilityFile>(UTILITY_FILE, 8000))
    .then((f) => (Array.isArray(f?.rows) && f.built ? f : null))
    .catch(() => null);

const old = (iso: string) => Date.now() - Date.parse(iso) > STALE_MS;

export async function GET() {
  try {
    const [file, meta, colors] = await Promise.all([
      utilityFile(),
      read<{ metas?: { default?: Record<string, unknown> } }>(
        ODIN_DATASET,
        8000,
      ).catch(() => null),
      getColors(),
    ]);
    askAgain(file?.built);
    const sent = meta?.metas?.default?.data_processed;
    const odinAt = typeof sent === "string" ? sent : null;
    // The 3 MB export is only read when it can add something: it's fresh, or it's all we have.
    const wantOdin = !file || (odinAt !== null && !old(odinAt));
    const odin = wantOdin
      ? await read<{ features?: OdinRow[] }>(ODIN_EXPORT, 20000)
          .then((x) => (Array.isArray(x.features) ? x.features : null))
          .catch(() => null)
      : null;
    if (!file && !odin) throw new Error("no outage source");
    const res = adaptOdin(
      file
        ? [...utilityRows(file), ...(odin ? odinGaps(odin, file) : [])]
        : odin!,
      (k, d) => pick(colors, k, d),
    );
    const updated =
      file?.built ?? odinAt ?? res.newest ?? new Date().toISOString();
    const stale = old(updated);
    const body: Body = {
      scale: "COUNTY",
      source: file ? "utilities" : "odin",
      updated,
      stale,
      note: stale
        ? "New numbers haven't come in since this time, so these may be out of date. The map updates by itself when they do."
        : undefined,
      reporting: res.reporting,
      total: res.total,
      covers: file
        ? {
            utilities: file.utilities.map((u) => u.name),
            counties: Object.keys(file.counties).length,
            served: file.utilities.reduce((t, u) => t + (u.served ?? 0), 0),
            missing: file.missing,
          }
        : undefined,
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
          note: "The outage sources aren't answering right now; these are the last numbers they sent.",
        },
        { headers: { "Cache-Control": "public, s-maxage=60" } },
      );
    return Response.json(
      { error: "The outage sources aren't answering right now." },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
