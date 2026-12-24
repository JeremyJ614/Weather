import "server-only";
import { gunzipSync } from "node:zlib";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { KEEP_DAYS } from "@/lib/history/rollover";
import { stormReportsBetween } from "@/lib/warnings/feed";
import { warnTier } from "@/lib/warnings/tier";
import type { Report } from "@/lib/warnings/reports";
import type { ChaseDay } from "./engine";
import { evidenceAt, type Warning } from "./evidence";
import { chaseWindow, gradeDay, isFinal, type DayGrade } from "./grading";
import { looksOf } from "./looks";
import { tracksBetween } from "./surveys";
import { parseRpts } from "@/lib/stormcard/core";
import {
  becameOf,
  lastFinished,
  legAt,
  thinLine,
  verdictOf,
  type VReport,
  type VTarget,
  type VTrack,
  type VWarn,
  type VerifyDay,
} from "./verify";

/**
 * Loads one past chase day for the "How close was it?" video (N1): the outlook's own record
 * (one row of `chase_days`, or that year's file in the private `history` bucket once the row has
 * rolled out of the table), then that SPC day's storm reports, warnings and damage surveys from
 * the public feeds. Nothing is stored: a finished day is cached at the edge instead.
 */

const UA = { "User-Agent": "StormSync Weather (https://weather.sswx.space)" };
const BUCKET = "history";

/** One day out of a rolled year file (gzipped JSON of rows), or null. */
export function dayFromYear(gz: Uint8Array, day: string): ChaseDay | null {
  const rows = JSON.parse(gunzipSync(gz).toString()) as {
    day: string;
    data?: unknown;
  }[];
  const row = rows.find((r) => r.day === day);
  return (row?.data as ChaseDay | undefined) ?? null;
}

/** The outlook's record for a day: the table first, then the year's archive file. */
export async function loadChaseDay(day: string): Promise<ChaseDay | null> {
  const db = supabaseAdmin();
  const { data, error } = await db
    .from("chase_days")
    .select("data")
    .eq("day", day)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (data?.data) return data.data as ChaseDay;
  const cutoff = new Date(Date.now() - KEEP_DAYS * 86_400_000)
    .toISOString()
    .slice(0, 10);
  // Only days old enough to have rolled out are looked for in the archive.
  if (day >= cutoff) return null;
  const file = await db.storage
    .from(BUCKET)
    .download(`chase_days/${day.slice(0, 4)}.json.gz`);
  if (!file.data) return null;
  return dayFromYear(new Uint8Array(await file.data.arrayBuffer()), day);
}

/** Every day with a saved outlook (newest first): its target count, quiet flag, score and retargets. */
export async function chaseDayList(): Promise<{
  days: [
    day: string,
    targets: number,
    quiet: 0 | 1,
    score: number,
    moved: number,
  ][];
  years: string[];
}> {
  const db = supabaseAdmin();
  const [{ data, error }, files] = await Promise.all([
    db
      .from("chase_days")
      .select(
        "day, top_score, quiet:data->quiet, m:data->moved, a:data->targets->0->>place, b:data->targets->1->>place, e:data->earlier->targets->0->>place, f:data->earlier->targets->1->>place",
      )
      .order("day", { ascending: false })
      .limit(1200),
    db.storage.from(BUCKET).list("chase_days", { limit: 100 }),
  ]);
  if (error) throw new Error(error.message);
  type Row = {
    day: string;
    top_score: number;
    quiet: boolean | null;
    m: number | null;
    a: string | null;
    b: string | null;
    e: string | null;
    f: string | null;
  };
  return {
    days: ((data ?? []) as unknown as Row[]).map((r) => [
      r.day,
      // A retarget adds its morning picks (more than two means the day moved its targets).
      (r.a ? 1 : 0) + (r.b ? 1 : 0) + (r.e ? 1 : 0) + (r.f ? 1 : 0),
      r.quiet ? 1 : 0,
      r.top_score,
      // Before the log only the first and the last targets were kept: one move is all it can tell.
      r.m ?? (r.e || r.f ? 1 : 0),
    ]),
    // Years that live only in the archive (the picker lets any day of them be asked for).
    years: (files.data ?? [])
      .map((f) => f.name.match(/^(\d{4})\.json\.gz$/)?.[1])
      .filter((y): y is string => !!y)
      .sort(),
  };
}

/** The latest finished day that has an outlook. */
export async function latestFinished(now = Date.now()): Promise<string | null> {
  const { data, error } = await supabaseAdmin()
    .from("chase_days")
    .select("day")
    .order("day", { ascending: false })
    .limit(4);
  if (error) throw new Error(error.message);
  return lastFinished(
    (data ?? []).map((r) => r.day as string),
    now,
  );
}

const iso = (d: Date) => d.toISOString().slice(0, 16) + "Z";

/** Tornado, severe thunderstorm and flash flood warnings issued in the window, as first drawn. */
async function warningsIssued(start: Date, end: Date, keep: number) {
  const r = await fetch(
    `https://mesonet.agron.iastate.edu/geojson/sbw.geojson?sts=${iso(start)}&ets=${iso(end)}`,
    {
      headers: UA,
      next: { revalidate: keep },
      signal: AbortSignal.timeout(15000),
    },
  );
  if (!r.ok) throw new Error(`warnings ${r.status}`);
  const j = (await r.json()) as {
    features?: {
      geometry?: { type: string; coordinates: unknown } | null;
      properties: Record<string, unknown>;
    }[];
  };
  const seen = new Map<string, VWarn>();
  for (const f of j.features ?? []) {
    const p = f.properties;
    const k = String(p.phenomena);
    if (p.significance !== "W" || (k !== "TO" && k !== "SV" && k !== "FF"))
      continue;
    const t = Date.parse(String(p.issue ?? ""));
    if (!Number.isFinite(t) || t < start.getTime() || t >= end.getTime())
      continue;
    const id = `${p.wfo}-${p.year}-${k}-${p.eventid}`;
    const had = seen.get(id);
    const e = Date.parse(String(p.expire ?? p.polygon_end ?? ""));
    if (had) {
      had.r = Math.max(had.r, warnTier(p));
      if (e > (had.e ?? 0)) had.e = e;
      continue;
    }
    const g = f.geometry;
    const ring = (
      g?.type === "MultiPolygon"
        ? (g.coordinates as number[][][][])[0]?.[0]
        : g?.type === "Polygon"
          ? (g.coordinates as number[][][])[0]
          : undefined
    ) as [number, number][] | undefined;
    if (!ring || ring.length < 4) continue;
    seen.set(id, {
      t,
      ...(e > t ? { e } : {}),
      k,
      r: warnTier(p),
      ring: thinLine(ring, 24),
    });
  }
  return [...seen.values()].sort((a, b) => a.t - b.t);
}

const KIND: Partial<Record<Report["kind"], VReport["k"]>> = {
  tornado: "t",
  wind: "w",
  hail: "h",
};

/** Tornado, thunderstorm wind and hail reports, oldest first. */
export function trimReports(list: Report[]): VReport[] {
  return list
    .flatMap((r): VReport[] => {
      const k = KIND[r.kind];
      if (!k || /NON-TSTM|NON TSTM|HIGH SUST/i.test(r.type)) return [];
      const t = Date.parse(r.valid);
      if (!Number.isFinite(t)) return [];
      return [
        {
          t,
          la: Math.round(r.lat * 1000) / 1000,
          lo: Math.round(r.lon * 1000) / 1000,
          k,
          m: r.mag,
          p: [r.city || r.county, r.st].filter(Boolean).join(", "),
        },
      ];
    })
    .sort((a, b) => a.t - b.t);
}

/** Tries a feed again after a short wait: IEM sometimes stalls a request. */
async function again<T>(f: () => Promise<T>, tries = 3): Promise<T> {
  for (let k = 1; ; k++)
    try {
      return await f();
    } catch (e) {
      if (k >= tries) throw e;
      await new Promise((r) => setTimeout(r, 1500 * k));
    }
}

/**
 * The day's reports from SPC's own filtered file (the same 12Z to 12Z day) when IEM won't
 * answer: tornado, wind and hail, in the shape the video draws.
 */
async function spcReports(day: string, keep: number): Promise<Report[]> {
  const file = `${day.slice(2, 4)}${day.slice(5, 7)}${day.slice(8, 10)}_rpts_filtered.csv`;
  const r = await fetch(`https://www.spc.noaa.gov/climo/reports/${file}`, {
    headers: UA,
    next: { revalidate: keep },
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw new Error(`SPC reports ${r.status}`);
  const kind = { torn: "tornado", wind: "wind", hail: "hail" } as const;
  return parseRpts(day, await r.text()).map((x) => ({
    kind: kind[x.kind],
    type:
      x.kind === "torn"
        ? "TORNADO"
        : x.kind === "wind"
          ? "TSTM WND GST"
          : "HAIL",
    mag: x.kind === "torn" ? null : x.mag || null,
    unit: x.kind === "hail" ? "INCH" : x.kind === "wind" ? "MPH" : "",
    city: x.place,
    county: "",
    st: x.st,
    lat: x.lat,
    lon: x.lon,
    valid: new Date(x.t).toISOString(),
    remark: "",
    source: "SPC",
  }));
}

/** Everything the video draws for one day, or null when the outlook has no record of it. */
export async function verifyDay(
  day: string,
  now = Date.now(),
): Promise<VerifyDay | null> {
  const cd = await loadChaseDay(day);
  if (!cd) return null;
  const { start, end } = chaseWindow(day);
  const final = isFinal(day, now);
  const keep = final ? 86_400 : 600;
  const begun = start.getTime() <= now;
  const [reportsRaw, warnings, tracksRaw, stored] = await Promise.all([
    begun
      ? again(
          () =>
            stormReportsBetween(start, end, { revalidate: keep, wait: 15000 }),
          2,
        )
          .catch(() => spcReports(day, keep))
          .catch(() => null)
      : Promise.resolve([] as Report[]),
    begun
      ? again(() => warningsIssued(start, end, keep), 2).catch(() => null)
      : Promise.resolve([] as VWarn[]),
    begun
      ? tracksBetween(start, end).catch(() => null)
      : Promise.resolve([] as never[]),
    supabaseAdmin()
      .from("chase_grades")
      .select("data")
      .eq("day", day)
      .maybeSingle()
      .then(
        (r) => (r.data?.data as DayGrade | undefined) ?? null,
        () => null,
      ),
  ]);
  const reports = reportsRaw ? trimReports(reportsRaw) : [];
  const tracks: VTrack[] = (tracksRaw ?? []).map((tr) => ({
    ef: tr[0]?.ef ?? "EFU",
    ...(tr[0]?.t ? { t: tr[0].t } : {}),
    pts: thinLine(
      tr.map((p) => [p.lon, p.lat] as [number, number]),
      40,
      3,
    ),
  }));
  const slim = (t: (typeof cd.targets)[number]): VTarget => ({
    place: t.place,
    lat: t.lat,
    lon: t.lon,
    score: Math.round(t.score),
    peak: t.peak,
    mode: {
      mode: t.mode.mode,
      flavor: t.mode.flavor,
      hailIn: t.mode.hailIn,
    },
    bust: { pct: Math.round(t.bust.pct), reasons: t.bust.reasons.slice(0, 2) },
    spc: { cat: t.spc.cat, torn: t.spc.torn },
    why: t.why.slice(0, 3),
  });
  const targets: VTarget[] = (cd.targets ?? []).map(slim);
  const seen = { reports, warnings: warnings ?? [], tracks };
  const { looks, paths } = looksOf(cd, seen, reportsRaw ?? []);
  const early = (cd.earlier?.targets ?? []).slice(0, 2).map(slim);
  const became = becameOf(early, paths);
  const earlier = early
    .map((t, i) => ({ ...t, to: became[i] }))
    .sort((a, b) => a.to - b.to);
  // The outlook's own grade: the stored one once it has settled, else graded here the same way
  // (warnings and surveys as evidence; radar cells only come with the stored grade).
  let grade: Pick<DayGrade, "grade" | "letter" | "tag" | "parts"> | null = null;
  if (stored && (stored.final || !final)) grade = stored;
  else if (reportsRaw && cd.targets?.length && end.getTime() <= now) {
    const ev: Warning[] = (warnings ?? []).flatMap((w) =>
      w.k === "FF" ? [] : [{ ph: w.k, ring: w.ring, t: w.t }],
    );
    const evidence = Object.fromEntries(
      cd.targets.slice(0, 2).map((t, i) => [
        t.rank,
        evidenceAt((ms) => (paths[i]?.length ? legAt(paths[i], ms) : t), {
          warnings: warnings ? ev : null,
          cells: null,
          tracks: tracksRaw,
        }),
      ]),
    );
    grade = gradeDay(cd, reportsRaw, final, evidence);
  }
  const body = { quiet: !!cd.quiet, targets, ...seen, paths };
  return {
    day,
    spcTop: cd.spcTop ?? 0,
    backfill: !!cd.backfill,
    final,
    ...body,
    missing: [
      ...(reportsRaw ? [] : (["reports"] as const)),
      ...(warnings ? [] : (["warnings"] as const)),
      ...(tracksRaw ? [] : (["surveys"] as const)),
    ],
    verdict: verdictOf(body, grade),
    looks,
    parts: (grade?.parts ?? []).map(({ id, label, score, weight, note }) => ({
      id,
      label,
      score,
      weight,
      note,
    })),
    ...(earlier.length
      ? {
          earlier,
          retarget: (() => {
            const p = grade?.parts?.find((x) => x.id === "adjust");
            return p ? { score: p.score, note: p.note } : null;
          })(),
        }
      : {}),
  };
}
