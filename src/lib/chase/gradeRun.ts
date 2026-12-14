import "server-only";
import { parseJson } from "@/lib/ai/gemini";
import { askFrom } from "@/lib/ai/router";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { stormReportsBetween } from "@/lib/warnings/feed";
import { feedComplete, spcReportCount } from "./feedCheck";
import { nearestSites } from "@/features/replay/radar/level2/sites";
import { DAT_TORNADOES } from "@/lib/dat/tornado";
import {
  evidenceAt,
  type Cell,
  type Evidence,
  type Track,
  type Warning,
} from "./evidence";
import { chaseDay, type ChaseDay } from "./engine";
import {
  chaseWindow,
  gradeDay,
  isFinal,
  summarize,
  type DayGrade,
  type Season,
} from "./grading";
import { CAT_NAMES } from "./score";

/**
 * The graders' side of the Outlook accuracy tracker (A4): read the chase day we saved that
 * morning, read what was reported over the next 24 hours, save the grade. Runs once a day from
 * the database scheduler (/api/cron/chase-grade) and on demand from the admin page. Light on
 * purpose: one report fetch per day graded, a few days a call, nothing on a page view.
 */
const db = () => supabaseAdmin();

/** Grades one day (replacing an earlier grade, keeping its Gemini note) and saves it. */
export async function gradeOne(day: string): Promise<DayGrade> {
  const sb = db();
  const [{ data: row, error }, { data: old }] = await Promise.all([
    sb.from("chase_days").select("data").eq("day", day).maybeSingle(),
    sb.from("chase_grades").select("data").eq("day", day).maybeSingle(),
  ]);
  if (error) throw new Error(error.message);
  const cd = row?.data as ChaseDay | undefined;
  if (!cd?.targets?.length) throw new Error(`No chase day saved for ${day}`);
  const { start, end } = chaseWindow(day);
  if (end.getTime() > Date.now())
    throw new Error(`${day} is still in progress`);
  const final = isFinal(day);
  const reports = await stormReportsBetween(start, end, {
    revalidate: final ? 86400 : 600,
    wait: 30000,
  });
  // A whole day with no report anywhere in the country means the feed failed, not a quiet day.
  if (!reports.length)
    throw new Error(`The storm report feed had nothing for ${day}`);
  // A settled day is graded only when the feed carries about what SPC's own list does; a
  // partial answer would read as a quiet or missed day and overwrite a good grade.
  if (final) {
    const spc = await spcReportCount(day);
    const check = feedComplete(reports, spc);
    if (!check.ok)
      throw new Error(
        `The storm report feed looks incomplete for ${day} (${check.iem} convective reports against SPC's ${check.spc}); not graded`,
      );
  }
  const evidence = await evidenceFor(cd, start, end, final);
  const g = gradeDay(cd, reports, final, evidence);
  const keep = (old?.data as DayGrade | undefined)?.debrief;
  if (keep) g.debrief = keep;
  const { error: e2 } = await sb.from("chase_grades").upsert({
    day,
    graded_at: new Date().toISOString(),
    final,
    grade: g.grade,
    data: g,
  });
  if (e2) throw new Error(e2.message);
  return g;
}

/** Days that need grading, most recent first: never graded, or graded early and now settled. */
export async function dueDays(limit = 400): Promise<string[]> {
  const sb = db();
  const today = chaseDay();
  const [{ data: days }, { data: graded }] = await Promise.all([
    sb
      .from("chase_days")
      .select("day")
      .lt("day", today)
      .gte("day", `${today.slice(0, 4)}-01-01`)
      .order("day", { ascending: false }),
    sb
      .from("chase_grades")
      .select("day, final")
      .order("day", { ascending: false }),
  ]);
  const have = new Map(
    (graded ?? []).map((g) => [g.day as string, g.final as boolean]),
  );
  const now = Date.now();
  return (days ?? [])
    .map((d) => d.day as string)
    .filter((d) => chaseWindow(d).end.getTime() <= now)
    .filter((d) => !have.has(d) || (!have.get(d) && isFinal(d)))
    .slice(0, limit);
}

/**
 * Grades what is due, three at a time, stopping after `ms` (a new day only starts before then
 * so each finishes inside the function's minute).
 */
export async function gradeDue(ms = 30_000) {
  const queue = await dueDays();
  const until = Date.now() + ms;
  const done: { day: string; grade: number; final: boolean }[] = [];
  const failed: { day: string; error: string }[] = [];
  const worker = async () => {
    while (queue.length && Date.now() < until) {
      const day = queue.shift()!;
      try {
        const g = await gradeOne(day);
        done.push({ day, grade: g.grade, final: g.final });
      } catch (e) {
        failed.push({ day, error: e instanceof Error ? e.message : "failed" });
      }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return { done, failed, left: queue.length };
}

/** Every graded day this year, oldest first. */
export async function loadGrades(): Promise<DayGrade[]> {
  // Newest first, then turned around, so a long history cuts off its oldest days, not today's.
  const { data } = await db()
    .from("chase_grades")
    .select("data")
    .order("day", { ascending: false })
    .limit(800);
  return (data ?? []).map((r) => r.data as DayGrade).reverse();
}

/* ───────────────────────────── Gemini's notes ───────────────────────────── */

const clean = (x: unknown, n: number) =>
  typeof x === "string" ? x.trim().slice(0, n) : "";
const counted = (ok: boolean) =>
  db().rpc("count_ai_call", { p_feature: "chase", p_ok: ok });

const near = (c: {
  tor: number;
  severe: number;
  maxHail: number;
  maxWind: number;
}) =>
  `${c.tor} tornado, ${c.severe} severe, largest hail ${c.maxHail || 0} in, strongest gust ${c.maxWind || 0} mph`;

/** The facts of one graded day, as a prompt may use them and nothing else. */
function dayFacts(g: DayGrade): string {
  const spots = g.nation.hotspots
    .slice(0, 3)
    .map(
      (h, i) =>
        `#${i + 1} ${h.place || "unnamed"}: ${h.score} points, ${h.tor} tornado reports, hail to ${h.maxHail || 0} in, gusts to ${h.maxWind || 0} mph`,
    )
    .join("; ");
  const ts = g.targets
    .map(
      (t) =>
        `Target ${t.rank} ${t.place}: chase score ${t.score}, SPC ${CAT_NAMES[t.spcCat]} risk with ${t.spcTorn}% tornado, predicted ${t.mode} with hail to ${t.hailIn} in, bust chance ${t.bustPct}%. Reports within 25 mi: ${near(t.r25)}. Within 50 mi: ${near(t.r50)}. Within 100 mi: ${near(t.r100)}. Nearest severe report: ${t.nearest ? `${t.nearest.type} at ${t.nearest.where}, ${t.nearest.mi} mi away` : "none in the country"}. ${t.timing == null ? "" : `${Math.round(t.timing * 100)}% of the severe weather fell inside 2 hours before to 4 hours after the peak hour we named.`} Rank among the country's severe clusters: ${t.nationalRank ?? "no severe weather there"}. ${t.toBestMi == null ? "" : `${t.toBestMi} mi from the country's biggest cluster.`} It ${t.bust ? "busted" : "did not bust"}.`,
    )
    .join("\n");
  return `Date ${g.day}. Grade ${g.grade}/100 (${g.letter}). ${g.tag}.
Whole country: ${g.nation.tor} tornado reports, ${g.nation.hail} hail, ${g.nation.wind} wind; ${g.nation.severe} severe. ${g.nation.quiet ? "A quiet day." : ""}
Biggest clusters: ${spots || "none"}.
${ts}
Parts of the grade: ${g.parts.map((p) => `${p.label} ${p.score ?? "n/a"}`).join(", ")}.`;
}

/** Gemini's two or three sentences on one graded day, from its numbers only. */
export async function debriefDay(day: string) {
  const sb = db();
  const { data } = await sb
    .from("chase_grades")
    .select("data, final, grade")
    .eq("day", day)
    .maybeSingle();
  const g = data?.data as DayGrade | undefined;
  if (!g) throw new Error("That day has not been graded yet");
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY is not set");
  const r = await askFrom<string>({
    feature: "chase",
    task: "reason",
    key,
    prompt: `You are an experienced storm chaser reviewing how the SSWX Storm Chasing Outlook did on one day, for the site owner.
Use ONLY the numbers below; never invent a value, place or time. Plain, direct chaser language, 2 or 3 sentences, at most 70 words:
what verified, what was missed and the likeliest reason from the facts given, and one thing to do differently.
Return JSON: {"text": "..."}.
FACTS:
${dayFacts(g)}`,
    temperature: 0.4,
    maxOutputTokens: 600,
    json: true,
    accept: (t) => clean(parseJson<{ text: string }>(t)?.text, 600) || null,
    budget: 50,
    counted,
  });
  if (!r) throw new Error("The AI is busy; try again in a minute");
  g.debrief = { text: r.value, by: r.by, at: new Date().toISOString() };
  const { error } = await sb
    .from("chase_grades")
    .update({ data: g })
    .eq("day", day);
  if (error) throw new Error(error.message);
  return g.debrief;
}

export type SeasonNote = {
  at: string;
  by: string;
  days: number;
  overall: number | null;
  headline: string;
  strengths: string[];
  weaknesses: string[];
  advice: string[];
};
const SEASON_KEY = "chase_season_debrief";

export async function loadSeasonNote(): Promise<SeasonNote | null> {
  const { data } = await db()
    .from("app_config")
    .select("value")
    .eq("key", SEASON_KEY)
    .maybeSingle();
  return (data?.value ?? null) as SeasonNote | null;
}

const p = (x: number | null, unit = "%") => (x == null ? "n/a" : `${x}${unit}`);

function seasonFacts(s: Season): string {
  return `Days graded: ${s.days}. Overall grade ${p(s.overall, "/100")} (${s.letter}). Quiet days: ${s.quietDays}.
Severe weather within 25/50/100 miles of target 1: ${s.hit.t1.map((x) => p(x)).join(" / ")}; target 2: ${s.hit.t2.map((x) => p(x)).join(" / ")}.
Tornado days (3+ tornado reports in the country): ${s.torDays}, a tornado within 100 mi of a target on ${s.torCaught}.
Report card: ${s.card.map((c) => `${c.label} ${p(c.score)}`).join("; ")}.
By chase score (target 1): ${s.score.map((b) => `${b.lo}-${b.hi}: ${b.n} days, severe within 50 mi ${p(b.hit)}`).join("; ")}. Rank correlation of score with what happened: ${s.scoreCorr ?? "n/a"}.
Bust chance said vs happened: ${s.bust.map((b) => `${b.lo}-${b.hi}%: said ${p(b.said)}, busted ${p(b.bust)} (${b.n})`).join("; ")}.
Storm modes: ${s.modes.map((m) => `${m.mode}: ${m.n}, severe ${p(m.hit)}, type right ${p(m.right)}`).join("; ")}.
Regions: ${s.regions.map((r) => `${r.label}: ${r.n}, severe ${p(r.hit)}`).join("; ")}.
Median timing: ${s.tMedian == null ? "n/a" : `${s.tMedian > 0 ? "+" : ""}${s.tMedian} h from the peak hour we named`}.
Hail within 0.75 in: ${s.hailOk} of ${s.hail.length}.
Target 1 was the country's best cluster on ${s.rankBins[0].n} days.
Best day ${s.best[0]?.day} (${s.best[0]?.grade}), worst day ${s.worst[0]?.day} (${s.worst[0]?.grade}).`;
}

/** Gemini's season report: a headline, what the Outlook does well and badly, what to change. */
export async function seasonNote(): Promise<SeasonNote> {
  const days = await loadGrades();
  if (days.length < 5) throw new Error("Not enough graded days yet");
  const s = summarize(days);
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY is not set");
  const r = await askFrom<Omit<SeasonNote, "at" | "by" | "days" | "overall">>({
    feature: "chase",
    task: "reason",
    key,
    prompt: `You are a veteran storm chaser grading the SSWX Storm Chasing Outlook for its owner. Judge it by what a chaser needs: be under severe weather, be on the country's best storm, arrive on time, and know when to stay home.
Use ONLY the numbers below; never invent a value. Direct and specific, no flattery.
Return JSON: {"headline": one sentence (max 30 words) verdict,
"strengths": 3 items, each one sentence citing a number,
"weaknesses": 3 items, each one sentence citing a number,
"advice": 3 items, each a concrete change to how targets are chosen or scored}.
FACTS:
${seasonFacts(s)}`,
    temperature: 0.4,
    maxOutputTokens: 1500,
    json: true,
    accept: (t) => {
      const j = parseJson<{
        headline?: string;
        strengths?: string[];
        weaknesses?: string[];
        advice?: string[];
      }>(t);
      if (!j) return null;
      const list = (x: unknown) =>
        (Array.isArray(x) ? x : [])
          .map((v) => clean(v, 320))
          .filter(Boolean)
          .slice(0, 4);
      const out = {
        headline: clean(j.headline, 260),
        strengths: list(j.strengths),
        weaknesses: list(j.weaknesses),
        advice: list(j.advice),
      };
      return out.headline && out.strengths.length && out.weaknesses.length
        ? out
        : null;
    },
    budget: 50,
    counted,
  });
  if (!r) throw new Error("The AI is busy; try again in a minute");
  const note: SeasonNote = {
    ...r.value,
    at: new Date().toISOString(),
    by: r.by,
    days: s.days,
    overall: s.overall,
  };
  const { error } = await db()
    .from("app_config")
    .upsert({ key: SEASON_KEY, value: note }, { onConflict: "key" });
  if (error) throw new Error(error.message);
  return note;
}

/** After a grading run: a note for the newest settled day, and a weekly season note. */
export async function writeNotes() {
  const out: string[] = [];
  const { data } = await db()
    .from("chase_grades")
    .select("day, data")
    .eq("final", true)
    .order("day", { ascending: false })
    .limit(3);
  const next = (data ?? []).find((r) => !(r.data as DayGrade).debrief);
  if (next)
    try {
      await debriefDay(next.day as string);
      out.push(`debrief ${next.day}`);
    } catch (e) {
      out.push(`debrief failed: ${e instanceof Error ? e.message : "?"}`);
    }
  const old = await loadSeasonNote().catch(() => null);
  if (!old || Date.now() - Date.parse(old.at) > 6.5 * 86400_000)
    try {
      await seasonNote();
      out.push("season note");
    } catch (e) {
      out.push(`season note: ${e instanceof Error ? e.message : "?"}`);
    }
  return out;
}

/* ─────────────── evidence beyond reports (Upgrade A14, z12 15) ─────────────── */

const UA = { "User-Agent": "StormSync Weather (https://weather.sswx.space)" };
const iso = (d: Date) => d.toISOString().slice(0, 19) + "Z";

/** Tornado and severe thunderstorm warnings issued in the window (IEM's VTEC archive). */
async function warningsBetween(start: Date, end: Date, keep: number) {
  const q = new URLSearchParams({
    begints: iso(start),
    endts: iso(end),
    only_new: "true",
  });
  q.append("ph", "TO");
  q.append("ph", "SV");
  const r = await fetch(
    `https://mesonet.agron.iastate.edu/api/1/vtec/sbw_interval.geojson?${q}`,
    {
      headers: UA,
      next: { revalidate: keep },
      signal: AbortSignal.timeout(25000),
    },
  );
  if (!r.ok) throw new Error(`warnings ${r.status}`);
  const j = (await r.json()) as {
    features?: {
      properties: { phenomena?: string };
      geometry: { type: string; coordinates: unknown };
    }[];
  };
  return (j.features ?? []).flatMap((f): Warning[] => {
    const ph = f.properties.phenomena === "TO" ? "TO" : "SV";
    const g = f.geometry;
    const rings =
      g?.type === "Polygon"
        ? [(g.coordinates as [number, number][][])[0]]
        : g?.type === "MultiPolygon"
          ? (g.coordinates as [number, number][][][]).map((p) => p[0])
          : [];
    return rings.filter(Boolean).map((ring) => ({ ph, ring }));
  });
}

/**
 * Storm cells from the two radars nearest each target (IEM's NEXRAD storm attribute archive):
 * mesocyclone strength, tornado vortex signatures and the hail estimate.
 */
async function cellsNear(
  points: { lat: number; lon: number }[],
  start: Date,
  end: Date,
  keep: number,
) {
  const radars = [
    ...new Set(
      points.flatMap((p) =>
        nearestSites(p.lat, p.lon, 2).map((s) => s.id.replace(/^K/, "")),
      ),
    ),
  ];
  const q = new URLSearchParams({ fmt: "csv", sts: iso(start), ets: iso(end) });
  for (const r of radars) q.append("radar", r);
  const r = await fetch(
    `https://mesonet.agron.iastate.edu/cgi-bin/request/gis/nexrad_storm_attrs.py?${q}`,
    {
      headers: UA,
      next: { revalidate: keep },
      signal: AbortSignal.timeout(40000),
    },
  );
  if (!r.ok) throw new Error(`radar cells ${r.status}`);
  const lines = (await r.text()).split(/\r?\n/);
  const head = (lines.shift() ?? "").split(",");
  const col = (k: string) => head.indexOf(k);
  const [ID, RAD, TVS, MESO, SIZE, LAT, LON] = [
    "STORM_ID",
    "NEXRAD",
    "TVS",
    "MESO",
    "MAX_SIZE",
    "LAT",
    "LON",
  ].map(col);
  if (LAT < 0 || LON < 0) throw new Error("radar cells: unexpected columns");
  return lines.flatMap((l): Cell[] => {
    const v = l.split(",");
    const lat = Number(v[LAT]);
    const lon = Number(v[LON]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return [];
    return [
      {
        id: v[ID],
        radar: v[RAD],
        lat,
        lon,
        tvs: /TVS/i.test(v[TVS] ?? ""),
        meso: Number(v[MESO]) || 0,
        hail: Number(v[SIZE]) || 0,
      },
    ];
  });
}

/** Tornado damage tracks the NWS surveyed that started in the window (Damage Assessment Toolkit). */
async function tracksBetween(start: Date, end: Date) {
  const stamp = (ms: number) =>
    `timestamp '${new Date(ms).toISOString().slice(0, 19).replace("T", " ")}'`;
  const q = new URLSearchParams({
    where: `stormdate >= ${stamp(start.getTime() - 86400_000)} AND stormdate < ${stamp(end.getTime() + 86400_000)} AND ${DAT_TORNADOES}`,
    outFields: "efscale,starttime",
    returnGeometry: "true",
    geometryPrecision: "3",
    outSR: "4326",
    resultRecordCount: "2000",
    f: "json",
  });
  const r = await fetch(
    `https://services.dat.noaa.gov/arcgis/rest/services/nws_damageassessmenttoolkit/DamageViewer/FeatureServer/1/query?${q}`,
    {
      headers: UA,
      next: { revalidate: 21600 },
      signal: AbortSignal.timeout(25000),
    },
  );
  if (!r.ok) throw new Error(`surveys ${r.status}`);
  const j = (await r.json()) as {
    error?: unknown;
    features?: {
      attributes: { efscale?: string; starttime?: number };
      geometry?: { paths?: number[][][] };
    }[];
  };
  if (j.error) throw new Error("surveys refused the query");
  return (j.features ?? []).flatMap((f): Track[] => {
    const t = Number(f.attributes.starttime);
    if (!Number.isFinite(t) || t < start.getTime() || t >= end.getTime())
      return [];
    const ef = String(f.attributes.efscale ?? "EFU")
      .toUpperCase()
      .replace(/^F/, "EF");
    const pts = (f.geometry?.paths ?? [])
      .flat()
      .map(([lon, lat]) => ({ lat, lon, ef }));
    return pts.length ? [pts] : [];
  });
}

/**
 * Each target's evidence beyond the reports. Every source is optional: one that fails is left
 * out (and named as missing on the grade), and the reports still stand on their own.
 */
export async function evidenceFor(
  cd: ChaseDay,
  start: Date,
  end: Date,
  final: boolean,
): Promise<Record<number, Evidence>> {
  const keep = final ? 86400 : 600;
  const targets = cd.targets.slice(0, 2);
  const [warnings, cells, tracks] = await Promise.all([
    warningsBetween(start, end, keep).catch(() => null),
    cellsNear(targets, start, end, keep).catch(() => null),
    tracksBetween(start, end).catch(() => null),
  ]);
  return Object.fromEntries(
    targets.map((t) => [
      t.rank,
      evidenceAt(t.lat, t.lon, { warnings, cells, tracks }),
    ]),
  );
}
