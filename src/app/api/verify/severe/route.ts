import { geoPath } from "@/lib/map/geo";
import type { Geometry } from "@/lib/map/geo";
import { getColors } from "@/lib/colors/server";
import { pick, type Colors } from "@/lib/colors/registry";
import { SPC_PALETTES, levelIndex } from "@/lib/colors/spc";
import { LIMITS, limited } from "@/lib/ratelimit";
import {
  KINDS,
  catAt,
  completeDays,
  dayWeight,
  maxPct,
  parseReports,
  pctAt,
  scoreSevere,
  topCat,
  type Geom,
  type Kind,
  type OutlookFeat,
  type Placed,
  type SevereReport,
} from "@/lib/verify/severe";

const UA = { "User-Agent": "StormSync Weather (https://weather.sswx.space)" };
/** Outlook issue times (UTC) tried in turn: the afternoon update most people saw, then the others. */
const TIMES = ["1630", "1300", "2000", "0600"];
const PRODUCT: Record<Kind, string> = {
  tornado: "torn",
  wind: "wind",
  hail: "hail",
};

async function text(url: string): Promise<string | null> {
  try {
    const r = await fetch(url, {
      headers: UA,
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(15000),
    } as RequestInit);
    return r.ok ? await r.text() : null;
  } catch {
    return null;
  }
}

async function reportsFor(day: string): Promise<SevereReport[] | null> {
  const ymd = day.replaceAll("-", "").slice(2);
  const base = `https://www.spc.noaa.gov/climo/reports/${ymd}_rpts`;
  const csv =
    (await text(`${base}_filtered.csv`)) ?? (await text(`${base}.csv`));
  return csv == null ? null : parseReports(csv, day);
}

type Archive = { feats: OutlookFeat[]; issue?: string };
async function archive(
  day: string,
  hhmm: string,
  product: string,
): Promise<Archive | null> {
  const ymd = day.replaceAll("-", "");
  const t = await text(
    `https://www.spc.noaa.gov/products/outlook/archive/${ymd.slice(0, 4)}/day1otlk_${ymd}_${hhmm}_${product}.nolyr.geojson`,
  );
  if (t == null) return null;
  try {
    const feats =
      (
        JSON.parse(t) as {
          features?: (OutlookFeat & { properties: { ISSUE?: string } })[];
        }
      ).features ?? [];
    return { feats, issue: feats[0]?.properties.ISSUE as string | undefined };
  } catch {
    return null;
  }
}

function vertices(g: Geom | null, out: number[][] = []): number[][] {
  if (!g) return out;
  if (g.type === "GeometryCollection")
    for (const s of g.geometries ?? []) vertices(s, out);
  else {
    const walk = (c: unknown) => {
      if (!Array.isArray(c)) return;
      if (typeof c[0] === "number") out.push(c as number[]);
      else for (const x of c) walk(x);
    };
    walk(g.coordinates);
  }
  return out;
}

const thin = <T>(a: T[], max: number) =>
  a.length <= max ? a : a.filter((_, i) => i % Math.ceil(a.length / max) === 0);

const issueMs = (v?: string) =>
  v && /^\d{12}$/.test(v)
    ? Date.UTC(
        +v.slice(0, 4),
        +v.slice(4, 6) - 1,
        +v.slice(6, 8),
        +v.slice(8, 10),
        +v.slice(10, 12),
      )
    : null;

/**
 * GET /api/verify/severe → the Forecast vs Reality video's day: the Storm Prediction Center's
 * Day 1 outlook for a recent convective day, every severe report that followed, each report placed
 * in the outlook, and a verdict. `mode=busiest` (default) takes the most active of the last seven
 * finished days; `mode=latest` the newest. `day=YYYY-MM-DD` names one.
 */
export async function GET(request: Request) {
  const slow = limited(request, "verify/severe", LIMITS.normal);
  if (slow) return slow;
  const q = new URL(request.url).searchParams;
  const now = Date.now();
  const recent = completeDays(now, 7);
  const asked = q.get("day");
  let order: { day: string; reports: SevereReport[] }[];
  if (asked) {
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(asked) ||
      asked > recent[0] ||
      asked < "2019-01-01"
    )
      return Response.json({ error: "Pick a finished day." }, { status: 400 });
    const reports = await reportsFor(asked);
    order = reports ? [{ day: asked, reports }] : [];
  } else {
    const all = await Promise.all(
      (q.get("mode") === "latest" ? recent.slice(0, 1) : recent).map(
        async (day) => ({ day, reports: await reportsFor(day) }),
      ),
    );
    order = all
      .filter((d): d is { day: string; reports: SevereReport[] } => !!d.reports)
      .sort(
        (a, b) =>
          dayWeight(b.reports) - dayWeight(a.reports) ||
          (a.day < b.day ? 1 : -1),
      );
  }
  // The admin's palette when it can be read; the built-in colors when it can't.
  const colors = await getColors().catch(() => ({}) as Colors);
  const pal = SPC_PALETTES.cat.map((l, i) => ({
    ...l,
    color: pick(colors, `spc:cat:${i}`, l.color),
  }));
  for (const { day, reports } of order) {
    let cat: Archive | null = null;
    let time = "";
    for (const hhmm of TIMES) {
      cat = await archive(day, hhmm, "cat");
      if (cat) {
        time = hhmm;
        break;
      }
    }
    if (!cat) continue;
    const hz = Object.fromEntries(
      await Promise.all(
        KINDS.map(async (k) => [
          k,
          (await archive(day, time, PRODUCT[k]))?.feats ?? [],
        ]),
      ),
    ) as Record<Kind, OutlookFeat[]>;
    // The picture is the lower 48, so a report from Alaska or Hawaii stays out.
    const placed: Placed[] = reports
      .filter(
        (r) => r.lat >= 24 && r.lat <= 50 && r.lon >= -125 && r.lon <= -66,
      )
      .map((r) => ({
        ...r,
        cat: catAt(r.lon, r.lat, cat!.feats),
        pct: pctAt(r.lon, r.lat, hz[r.k]),
      }));
    const top = topCat(cat.feats);
    const maxes = Object.fromEntries(
      KINDS.map((k) => [k, maxPct(hz[k])]),
    ) as Record<Kind, number>;
    const polys: { c: string; d: string; rank: number }[] = [];
    for (const f of cat.feats) {
      const rank = levelIndex("cat", false, String(f.properties.LABEL ?? ""));
      if (rank === null) continue;
      const d = geoPath(f.geometry as Geometry);
      if (d) polys.push({ c: pal[rank]?.color ?? "#888888", d, rank });
    }
    polys.sort((a, b) => a.rank - b.rank);
    // The points the picture should frame: every report, and the corners of the areas that matter.
    const keep = Math.max(1, Math.min(top, 2));
    const focus = [
      ...thin(placed, 300).map((r) => [r.lon, r.lat]),
      ...thin(
        cat.feats
          .filter((f) => {
            const i = levelIndex(
              "cat",
              false,
              String(f.properties.LABEL ?? ""),
            );
            return i !== null && i >= keep;
          })
          .flatMap((f) => vertices(f.geometry)),
        160,
      ),
    ];
    const [y, m, d] = day.split("-").map(Number);
    return Response.json(
      {
        day,
        label: new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString("en-US", {
          weekday: "long",
          month: "short",
          day: "numeric",
          timeZone: "UTC",
        }),
        issued:
          issueMs(cat.issue) ??
          Date.UTC(y, m - 1, d, +time.slice(0, 2), +time.slice(2)),
        legend: pal.map((l) => ({ label: l.label, color: l.color })),
        polys,
        top: top >= 0 ? pal[top].label : null,
        reports: placed,
        verdict: scoreSevere(placed, top, maxes),
        focus,
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=7200",
        },
      },
    );
  }
  return Response.json(
    {
      error: "The Storm Prediction Center's archive isn't answering right now.",
    },
    { status: 502 },
  );
}
