import { milesBetween, type Report } from "@/lib/warnings/reports";
import { evidenceNote, withEvidence, type Evidence } from "./evidence";
import type { ChaseDay, Target } from "./engine";
import {
  clockCT,
  isRetarget,
  movesPhrase,
  pathsOf,
  scansOf,
  shortPlace,
  stoodAt,
  type Leg,
  type Scan,
  type ScanPick,
} from "./scans";
import { CAT_NAMES } from "./score";

/**
 * How the Storm Chasing Outlook did (A4, 2026-12-08). Pure: a chase day (the two targets the
 * engine picked that morning) and the Local Storm Reports of that SPC day (12Z to 12Z) go in,
 * a graded day comes out, and `summarize` turns many graded days into the numbers the admin
 * page draws. Graded from a chaser's side of the windshield: was there something to see within
 * a drive of the target, was it the best of the country, did it come when we said, and was the
 * bust call honest. Nothing here invents a report; every figure traces to the feed.
 */

export const RADII = [25, 50, 100] as const;
export type Radius = (typeof RADII)[number];

/** Non-thunderstorm wind and sustained-wind reports are not what a chase outlook forecasts. */
const convective = (r: Report) =>
  ["tornado", "funnel", "hail", "wind"].includes(r.kind) &&
  !/NON-TSTM|HIGH SUST|NON TSTM/i.test(r.type);

/** How much a report matters to a chaser: a tornado dwarfs a quarter-size hail report. */
export function weight(r: Pick<Report, "kind" | "mag">): number {
  const m = r.mag;
  if (r.kind === "tornado") return 10;
  if (r.kind === "funnel") return 1.2;
  if (r.kind === "hail") {
    if (m == null) return 0.5;
    if (m >= 4) return 8;
    if (m >= 2.75) return 6;
    if (m >= 2) return 4;
    if (m >= 1.75) return 3;
    if (m >= 1) return 1.5;
    return 0.3;
  }
  if (r.kind === "wind") {
    if (m == null) return 1.5; // a damage report with no gust
    if (m >= 100) return 8;
    if (m >= 80) return 5;
    if (m >= 65) return 2.5;
    if (m >= 58) return 1.5;
    return 0.2;
  }
  return 0;
}
/** NWS severe: a tornado, hail an inch or more, wind 58 mph or more (or damage). */
export const SEVERE_W = 1.5;

/**
 * A report's magnitude in the units the weights expect: hail in inches, wind in mph. IEM sends
 * "Inch" and "MPH", but a source that reports millimeters, knots or meters per second would
 * otherwise be read as inches or mph and swing a hail or wind weight wildly.
 */
export function magnitude(r: Pick<Report, "kind" | "mag" | "unit">) {
  if (r.mag == null) return null;
  const u = (r.unit ?? "").trim().toLowerCase();
  if (r.kind === "hail") {
    if (u === "mm") return r.mag / 25.4;
    if (u === "cm") return r.mag / 2.54;
    return r.mag;
  }
  if (r.kind === "wind") {
    if (u === "kts" || u === "kt" || u === "knots") return r.mag * 1.15078;
    if (u === "m/s" || u === "mps") return r.mag * 2.23694;
    if (u === "km/h" || u === "kph") return r.mag * 0.621371;
    return r.mag;
  }
  return r.mag;
}

type Scored = Report & { w: number; ms: number };
const scored = (reports: Report[]): Scored[] =>
  reports
    .filter(convective)
    .map((r) => {
      const mag = magnitude(r);
      return {
        ...r,
        mag,
        w: weight({ kind: r.kind, mag }),
        ms: Date.parse(r.valid),
      };
    })
    .filter((r) => r.w > 0 && Number.isFinite(r.lat) && Number.isFinite(r.lon));

export type Counts = {
  tor: number;
  funnel: number;
  hail: number;
  /** Hail of 2 inches or more. */
  bigHail: number;
  wind: number;
  /** Gusts of 80 mph or more. */
  hiWind: number;
  /** Reports that count as severe. */
  severe: number;
  weight: number;
  maxHail: number;
  maxWind: number;
};
const none = (): Counts => ({
  tor: 0,
  funnel: 0,
  hail: 0,
  bigHail: 0,
  wind: 0,
  hiWind: 0,
  severe: 0,
  weight: 0,
  maxHail: 0,
  maxWind: 0,
});
function tally(list: Scored[]): Counts {
  const c = none();
  for (const r of list) {
    if (r.kind === "tornado") c.tor++;
    else if (r.kind === "funnel") c.funnel++;
    else if (r.kind === "hail") {
      c.hail++;
      if ((r.mag ?? 0) >= 2) c.bigHail++;
      c.maxHail = Math.max(c.maxHail, r.mag ?? 0);
    } else if (r.kind === "wind") {
      c.wind++;
      if ((r.mag ?? 0) >= 80) c.hiWind++;
      c.maxWind = Math.max(c.maxWind, r.mag ?? 0);
    }
    if (r.w >= SEVERE_W) c.severe++;
    c.weight += r.w;
  }
  c.weight = Math.round(c.weight * 10) / 10;
  return c;
}

export type Outcome = "tornado" | "big" | "severe" | "sub" | "none";
export const OUTCOMES: { id: Outcome; label: string; color: string }[] = [
  { id: "tornado", label: "Tornado", color: "#ef4444" },
  { id: "big", label: "Big hail or wind", color: "#f97316" },
  { id: "severe", label: "Severe", color: "#e8bb4d" },
  { id: "sub", label: "Sub-severe", color: "#7dd3fc" },
  { id: "none", label: "Nothing", color: "#64748b" },
];
export function outcomeOf(c: Counts): Outcome {
  if (c.tor > 0) return "tornado";
  if (c.bigHail > 0 || c.hiWind > 0) return "big";
  if (c.severe > 0) return "severe";
  if (c.hail + c.wind + c.funnel > 0) return "sub";
  return "none";
}
const OUTCOME_POINTS: Record<Outcome, number> = {
  tornado: 100,
  big: 88,
  severe: 70,
  sub: 35,
  none: 0,
};

/* ───────────────────────── the country's hotspots ───────────────────────── */

export type Hotspot = {
  lat: number;
  lon: number;
  score: number;
  place: string;
  tor: number;
  maxHail: number;
  maxWind: number;
  severe: number;
  /** When it was at its busiest, ms (absent on older grades). */
  at?: number;
};

/**
 * The country's severe-weather clusters: for every report, the weight of everything within
 * `radius`; the best disc first, then the best at least `sep` miles from those already picked.
 */
export function hotspots(
  list: Scored[],
  radius = 50,
  sep = 150,
  max = 40,
): Hotspot[] {
  const cell = new Map<string, Scored[]>();
  const key = (la: number, lo: number) => `${Math.floor(la)},${Math.floor(lo)}`;
  for (const r of list) {
    const k = key(r.lat, r.lon);
    (cell.get(k) ?? cell.set(k, []).get(k)!).push(r);
  }
  const near = (r: Scored) => {
    const out: Scored[] = [];
    const la = Math.floor(r.lat);
    const lo = Math.floor(r.lon);
    for (let a = la - 1; a <= la + 1; a++)
      for (let b = lo - 2; b <= lo + 2; b++)
        for (const x of cell.get(`${a},${b}`) ?? [])
          if (milesBetween(r.lat, r.lon, x.lat, x.lon) <= radius) out.push(x);
    return out;
  };
  const discs = list
    .filter((r) => r.w >= 0.5)
    .map((r) => {
      const m = near(r);
      return { r, m, s: m.reduce((a, x) => a + x.w, 0) };
    })
    .sort((a, b) => b.s - a.s);
  const out: Hotspot[] = [];
  for (const d of discs) {
    if (out.length >= max) break;
    if (out.some((h) => milesBetween(h.lat, h.lon, d.r.lat, d.r.lon) < sep))
      continue;
    const c = tally(d.m);
    const top = [...d.m].sort((a, b) => b.w - a.w)[0];
    const when = halfway(d.m);
    out.push({
      lat: round(d.r.lat),
      lon: round(d.r.lon),
      score: round1(d.s),
      place: [top.city || top.county, top.st].filter(Boolean).join(", "),
      tor: c.tor,
      maxHail: c.maxHail,
      maxWind: c.maxWind,
      severe: c.severe,
      ...(Number.isFinite(when) ? { at: when } : {}),
    });
  }
  return out;
}
/** The moment half of a cluster's weight had come down by. */
function halfway(list: Scored[]) {
  const by = list
    .filter((r) => Number.isFinite(r.ms))
    .sort((a, b) => a.ms - b.ms);
  const all = by.reduce((a, r) => a + r.w, 0);
  let sum = 0;
  return by.find((r) => (sum += r.w) >= all / 2)?.ms ?? NaN;
}
const round = (x: number) => Math.round(x * 100) / 100;
const round1 = (x: number) => Math.round(x * 10) / 10;

export type Nation = Counts & {
  /** Reports of any kind (including ones that are not convective). */
  reports: number;
  /** Fewer than 10 severe reports in the whole country and no tornado. */
  quiet: boolean;
  hotspots: Hotspot[];
  /** How many separate clusters the country had (at least 3 points of weight). */
  clusters: number;
};

/* ───────────────────────────── one target ───────────────────────────── */

export type TargetResult = {
  rank: number;
  place: string;
  lat: number;
  lon: number;
  score: number;
  spcCat: number;
  spcTorn: number;
  bustPct: number;
  mode: string;
  hailIn: number;
  peak: string;
  r25: Counts;
  r50: Counts;
  r100: Counts;
  outcome: Outcome;
  /** Nearest severe report and nearest tornado (miles), null when there was none anywhere. */
  nearSevereMi: number | null;
  nearTornadoMi: number | null;
  nearest: { type: string; where: string; mi: number } | null;
  /** Severe reports within 50 miles by hours from the peak we named, -6 to +9. */
  tHist: number[];
  /** Share of that weight inside peak -2 h to +4 h; null when nothing was severe there. */
  timing: number | null;
  /** 1 = the best of the country's clusters; null when nothing severe was within 50 miles. */
  nationalRank: number | null;
  /** Miles to the country's biggest cluster. */
  toBestMi: number | null;
  modeHit: boolean | null;
  hailErr: number | null;
  /** Bust here means no severe report within 50 miles (or warned, rotating storm, A14). */
  bust: boolean;
  /** Warnings, radar rotation and damage surveys within 50 miles (A14); absent on older grades. */
  evidence?: Evidence;
  /** What the evidence added beyond the reports, in words. */
  seen?: string | null;
  /**
   * Where it stood through the day, when it moved: every count above is of what came near each
   * place while it was there. `to` is null for the last one (ISO otherwise).
   */
  stood?: { place: string; to: string | null; severe: number }[];
};

export const T_BINS = Array.from({ length: 16 }, (_, i) => i - 6);

function gradeTarget(
  t: Target,
  reps: Scored[],
  nation: Nation,
  ev?: Evidence,
  path?: Leg[],
): TargetResult {
  // Measured from where the target stood when each report came in.
  const withMi = reps.flatMap((x) => {
    const s = path?.length ? stoodAt(path, x.ms) : t;
    return s
      ? [
          {
            x,
            mi: milesBetween(s.lat, s.lon, x.lat, x.lon),
            peak: Date.parse(s.peak),
          },
        ]
      : [];
  });
  const at = (r: number) =>
    tally(withMi.filter((d) => d.mi <= r).map((d) => d.x));
  const [r25, rep50, r100] = [at(25), at(50), at(100)];
  // Reports plus what warnings, radar and surveys saw (A14), for the outcome and the bust call.
  const r50 = withEvidence(rep50, ev);
  const sev = withMi
    .filter((d) => d.x.w >= SEVERE_W)
    .sort((a, b) => a.mi - b.mi);
  const tor = withMi
    .filter((d) => d.x.kind === "tornado")
    .sort((a, b) => a.mi - b.mi);
  const tHist = T_BINS.map(() => 0);
  let inWin = 0;
  let all = 0;
  for (const d of sev.filter((d) => d.mi <= 50)) {
    if (!Number.isFinite(d.x.ms) || !Number.isFinite(d.peak)) continue;
    const h = (d.x.ms - d.peak) / 3600_000;
    tHist[Math.min(T_BINS.length - 1, Math.max(0, Math.floor(h) + 6))] += 1;
    all += d.x.w;
    if (h >= -2 && h <= 4) inWin += d.x.w;
  }
  const outcome = outcomeOf(r50);
  const mode = t.mode.mode;
  // Judged on the same 50 miles as the outcome and the score, so one target is never "a hit"
  // by one test and a miss by another. A supercell call needs a supercell's signature (a
  // tornado, golf ball hail or 65 mph wind); a multicell call needs a cluster (two or more
  // severe reports); a pulse call holds only while the day stayed small (no tornado, three
  // or fewer severe reports, nothing significant); a weaker call holds when nothing was severe.
  const modeHit = mode.includes("upercell")
    ? r50.tor > 0 || r50.maxHail >= 1.75 || r50.maxWind >= 65
    : /Multicell|Lines|Clusters/.test(mode)
      ? r50.severe >= 2
      : mode.includes("Pulse")
        ? r50.tor === 0 &&
          r50.severe <= 3 &&
          r50.maxHail < 2.75 &&
          r50.maxWind < 75
        : r50.severe === 0;
  const hailErr =
    t.mode.hailIn > 0 || r50.maxHail > 0
      ? round(t.mode.hailIn - r50.maxHail)
      : null;
  const better = nation.hotspots.filter((h) => h.score > r50.weight).length;
  const best = nation.hotspots[0];
  const home =
    (best && path?.length ? stoodAt(path, best.at ?? NaN) : null) ?? t;
  const moved = path?.some((l) => milesBetween(l.lat, l.lon, t.lat, t.lon) > 5);
  return {
    rank: t.rank,
    place: t.place,
    lat: round(t.lat),
    lon: round(t.lon),
    score: t.score,
    spcCat: t.spc.cat,
    spcTorn: t.spc.torn,
    bustPct: t.bust.pct,
    mode,
    hailIn: t.mode.hailIn,
    peak: t.peak,
    r25,
    r50: rep50,
    r100,
    outcome,
    nearSevereMi: sev[0] ? Math.round(sev[0].mi) : null,
    nearTornadoMi: tor[0] ? Math.round(tor[0].mi) : null,
    nearest: sev[0]
      ? {
          type: sev[0].x.type,
          where: [sev[0].x.city || sev[0].x.county, sev[0].x.st]
            .filter(Boolean)
            .join(", "),
          mi: Math.round(sev[0].mi),
        }
      : null,
    tHist,
    timing: all > 0 ? round(inWin / all) : null,
    nationalRank: r50.severe > 0 ? better + 1 : null,
    toBestMi: best
      ? Math.round(milesBetween(home.lat, home.lon, best.lat, best.lon))
      : null,
    modeHit,
    hailErr,
    bust: r50.severe === 0,
    ...(ev ? { evidence: ev, seen: evidenceNote(ev, rep50.tor) } : {}),
    ...(moved && path
      ? {
          stood: path.map((l) => ({
            place: l.place,
            to: Number.isFinite(l.to) ? new Date(l.to).toISOString() : null,
            severe: sev.filter((d) => d.mi <= 50 && stoodAt(path, d.x.ms) === l)
              .length,
          })),
        }
      : {}),
  };
}

/* ───────────────────────────── one day ───────────────────────────── */

export type Part = {
  id: "money" | "best" | "order" | "timing" | "bust" | "adjust";
  label: string;
  /** 0 to 100, or null when the day gives nothing to judge it by. */
  score: number | null;
  weight: number;
  note: string;
};
export type Dot = [
  lat: number,
  lon: number,
  kind: "t" | "h" | "w",
  mag: number,
];

export type DayGrade = {
  /** 2: graded for chasers on skill (best place available, a drive's reach, retargets). */
  v: 1 | 2;
  day: string;
  /** True once the reports have had a full day to settle. */
  final: boolean;
  /** The chase day itself was rebuilt later from archives rather than saved that morning. */
  backfill: boolean;
  grade: number;
  letter: string;
  tag: string;
  verdict: string;
  parts: Part[];
  targets: TargetResult[];
  nation: Nation;
  dots: Dot[];
  debrief?: { text: string; by: string; at: string };
  /** The morning's targets when the outlook retargeted later in the day, graded the same way. */
  earlier?: TargetResult[];
  /** The whole day fell well short of what SPC's risk promised (no fault of the targets). */
  underperformed?: boolean;
  /** The best outcome anywhere in the country that day (what a perfect target could have had). */
  potential?: Outcome;
};

export function letter(g: number): string {
  const L: [number, string][] = [
    [93, "A+"],
    [87, "A"],
    [82, "A-"],
    [77, "B+"],
    [72, "B"],
    [67, "B-"],
    [62, "C+"],
    [56, "C"],
    [50, "C-"],
    [40, "D"],
  ];
  return L.find(([min]) => g >= min)?.[1] ?? "F";
}
export const LETTER_COLOR: Record<string, string> = {
  A: "#4ade80",
  B: "#a3e635",
  C: "#facc15",
  D: "#fb923c",
  F: "#f87171",
};
export const letterColor = (l: string) => LETTER_COLOR[l[0]] ?? "#8f8fb0";

/** The SPC convective day: 12Z on the chase date to 12Z the next day. */
export function chaseWindow(day: string): { start: Date; end: Date } {
  const start = new Date(`${day}T12:00:00Z`);
  return { start, end: new Date(start.getTime() + 24 * 3600_000) };
}
/** Reports keep arriving for hours after 12Z: final a day and a half after the day began. */
export const isFinal = (day: string, now = Date.now()) =>
  now >= chaseWindow(day).end.getTime() + 12 * 3600_000;

const clamp = (x: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, x));
const avg = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x != null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};

/** What the best spot in the country offered: a tornado, big hail or wind, severe, or less. */
function potentialOf(best: Hotspot | undefined): Outcome {
  if (!best) return "none";
  if (best.tor > 0) return "tornado";
  if (best.maxHail >= 2 || best.maxWind >= 80) return "big";
  if (best.severe > 0) return "severe";
  return "sub";
}
/** About how many severe reports a day reaches across the country at SPC's top risk (0 to 6). */
const EXPECT = [0, 0, 6, 15, 35, 70, 110];

/**
 * A chaser's view of a target: what was within 50 miles, with partial credit (60 percent) for
 * what was within 100 miles, an easy drive once storms fire.
 */
const reach = (t: TargetResult) =>
  Math.max(OUTCOME_POINTS[t.outcome], 0.6 * OUTCOME_POINTS[outcomeOf(t.r100)]);

/** A logged pick in the shape the grading reads. */
const asTarget = (p: ScanPick, i: number) =>
  ({
    rank: i + 1,
    place: p.place,
    lat: p.lat,
    lon: p.lon,
    score: p.score,
    peak: p.peak,
    spc: { cat: p.cat, torn: p.torn, hail: 0, wind: 0 },
    bust: { pct: p.bust, reasons: [] },
    mode: { mode: p.mode, hailIn: 0 },
  }) as unknown as Target;

export type Paid = "better" | "same" | "worse";
export type Payoff = {
  look: number;
  /** What the targets it left and the ones it chose were worth to a chaser from then on. */
  was: number;
  now: number;
  /** The same for each pick of the look on its own, until that target moved again. */
  picks: { was: number; now: number; until: number }[];
};

/**
 * Every retarget of the day set against staying put: what came near the old spots and the new
 * ones after the move, until the next one. The storm reports alone, so neither side has more
 * evidence behind it than the other.
 */
export function payoffs(log: Scan[], reports: Report[]): Payoff[] {
  const reps = scored(reports);
  const none: Nation = {
    ...tally([]),
    reports: 0,
    quiet: false,
    hotspots: [],
    clusters: 0,
  };
  const worth = (p: ScanPick | undefined, from: number, to: number) => {
    if (!p) return 0;
    const t = gradeTarget(
      asTarget(p, 0),
      reps.filter((r) => r.ms >= from && r.ms < to),
      none,
    );
    return reach(t) * 10 + t.r50.weight;
  };
  const at = (i: number) => Date.parse(log[i].at);
  return log.flatMap((x, look): Payoff[] => {
    if (!look || !isRetarget(x)) return [];
    const from = at(look);
    const next = log.findIndex((y, i) => i > look && isRetarget(y));
    const to = next < 0 ? Infinity : at(next);
    const prev = log[look - 1];
    // A set is as good as its better spot: nobody drives to both.
    const best = (ps: ScanPick[]) =>
      Math.max(0, ...ps.slice(0, 2).map((p) => worth(p, from, to)));
    return [
      {
        look,
        was: best(prev.picks),
        now: best(x.picks),
        picks: x.picks.map((p, k) => {
          // This target's own next move, if it had one.
          let j = k;
          let until = Infinity;
          for (let i = look + 1; i < log.length; i++) {
            const n = log[i].moves.findIndex((m) => m.from === j);
            if (n < 0) break;
            if (log[i].moves[n].moved) {
              until = at(i);
              break;
            }
            j = n;
          }
          return {
            was: worth(prev.picks[x.moves[k]?.from ?? k], from, until),
            now: worth(p, from, until),
            until,
          };
        }),
      },
    ];
  });
}

/** Two spots a hair apart in worth did about the same. */
export const paidOff = (was: number, now: number): Paid =>
  Math.abs(now - was) <= Math.max(2, 0.04 * Math.max(now, was))
    ? "same"
    : now > was
      ? "better"
      : "worse";

export function gradeDay(
  cd: ChaseDay & {
    earlier?: { generated: string; targets: ChaseDay["targets"] };
  },
  reports: Report[],
  final: boolean,
  evidence?: Partial<Record<number, Evidence>>,
): DayGrade {
  const reps = scored(reports);
  const natC = tally(reps);
  const spots = hotspots(reps);
  const nation: Nation = {
    ...natC,
    reports: reports.length,
    quiet: natC.severe < 10 && natC.tor === 0,
    hotspots: spots.slice(0, 6),
    clusters: spots.filter((h) => h.score >= 3).length,
  };
  // Rank against every cluster, not only the six that are kept.
  const all = { ...nation, hotspots: spots };
  // The day's whole log: every target answers for the storms near where it stood at the time.
  const log = scansOf(cd);
  const paths = pathsOf(log);
  const targets = cd.targets
    .slice(0, 2)
    .map((t, i) => gradeTarget(t, reps, all, evidence?.[t.rank], paths[i]));
  const earlier = cd.earlier?.targets?.length
    ? cd.earlier.targets.slice(0, 2).map((t) => gradeTarget(t, reps, all))
    : undefined;
  const [a, b] = targets;
  const best = spots[0];
  // What a perfect target could have had: a day where the best storm anywhere was only
  // marginally severe does not hold the outlook to a tornado standard.
  const potential = potentialOf(best);
  const potPts = Math.max(OUTCOME_POINTS[potential], 1);
  // The atmosphere let everyone down: SPC's risk at the targets promised a real day and the
  // whole country fell well short of it. Busts on such days are the day's, not the outlook's.
  const spcTop = Math.max(0, ...cd.targets.map((t) => t.spc?.cat ?? 0));
  const underperformed =
    spcTop >= 3 &&
    natC.severe < EXPECT[Math.min(6, spcTop)] * 0.4 &&
    natC.tor <= 1;

  // 1. On target: the better of the two, within a chase drive, or on a quiet day, how quiet
  // we called it.
  const topScore = Math.max(0, ...targets.map((t) => t.score));
  const hit = Math.max(0, ...targets.map(reach));
  const bestOutcome =
    [...targets].sort(
      (x, y) => OUTCOME_POINTS[y.outcome] - OUTCOME_POINTS[x.outcome],
    )[0]?.outcome ?? "none";
  const money = nation.quiet
    ? clamp(100 - Math.max(0, topScore - 35) * 2)
    : // Against what the day offered, not against a tornado every day.
      clamp((hit / potPts) * 100);
  // 2. The best place to be. Full credit within 40 miles of the biggest cluster, fading to
  // nothing at 120 (a two hour drive); severe weather at the target counts by its share of the
  // best cluster, and a target that had the day's best kind of storm gets full marks.
  const near = (mi: number | null) =>
    mi == null ? 0 : mi <= 40 ? 1 : mi >= 120 ? 0 : (120 - mi) / 80;
  const catchBest =
    nation.quiet || !best
      ? null
      : clamp(
          Math.max(
            ...targets.map((t) =>
              Math.max(
                near(t.toBestMi),
                Math.min(1, Math.sqrt(t.r50.weight / best.score)),
                reach(t) >= potPts ? 1 : 0,
              ),
            ),
          ) * 100,
        );
  // 3. Put the better target first.
  const w1 = a?.r50.weight ?? 0;
  const w2 = b?.r50.weight ?? 0;
  const order =
    !b || (w1 === 0 && w2 === 0)
      ? null
      : w1 > w2
        ? 100
        : w1 === w2
          ? 70
          : clamp(40 + (60 * w1) / w2);
  // 4. Timing, of the target that had the most to time.
  const timed = [...targets]
    .filter((t) => t.timing != null)
    .sort((x, y) => y.r50.weight - x.r50.weight)[0];
  const timing = timed ? clamp(30 + (timed.timing ?? 0) * 90) : null;
  // 5. Honest about busts: Brier on "nothing severe within 50 miles", softened on a day the
  // atmosphere underperformed everywhere.
  const bustRaw = avg(
    targets.map((t) => 100 * (1 - (t.bustPct / 100 - (t.bust ? 1 : 0)) ** 2)),
  );
  const bustCall =
    bustRaw == null ? null : underperformed ? Math.max(bustRaw, 75) : bustRaw;
  // 6. The retargets: did moving the targets put them nearer what came after? Each is judged on
  // its own, so a move away and back counts twice, not as if nothing had happened.
  let adjust: number | null = null;
  let adjustNote = "The targets stayed where they were all day.";
  const moves = movesPhrase(log);
  if (moves) {
    const got = payoffs(log, reports);
    adjust = avg(
      got.map(({ was, now }) => {
        const paid = paidOff(was, now);
        return paid === "better"
          ? 100
          : paid === "same"
            ? now > 0
              ? 80
              : 65
            : clamp(25 + (60 * now) / Math.max(was, 1));
      }),
    );
    adjustNote = `${moves}: ${paidWords(got.map((x) => paidOff(x.was, x.now)))}`;
  }

  const parts: Part[] = [
    {
      id: "best",
      label: "Best place to be",
      score: catchBest == null ? null : round1(catchBest),
      weight: 30,
      note: best
        ? `The country's best storms were near ${best.place || "an unnamed spot"} (${best.score} points, ${labelOf(potential)} at best).`
        : "No severe cluster anywhere.",
    },
    {
      id: "money",
      label: nation.quiet ? "Called the quiet day" : "On target",
      score: round1(money),
      weight: underperformed ? 12 : 25,
      note: nation.quiet
        ? `Fewer than 10 severe reports and no tornado in the country; the top score was ${topScore}.`
        : `Best of two targets: ${labelOf(bestOutcome)} within 50 mi (100 mi counts in part), against ${labelOf(potential)} at the day's best spot.`,
    },
    {
      id: "timing",
      label: "Timing",
      score: timing == null ? null : round1(timing),
      weight: 15,
      note:
        timed?.timing == null
          ? "Nothing severe at either target to time."
          : `${Math.round(timed.timing * 100)}% of the severe weather at target ${timed.rank} fell within 2 h before to 4 h after the peak hour.`,
    },
    {
      id: "adjust",
      label: "Retarget",
      score: adjust == null ? null : round1(adjust),
      weight: 15,
      note: adjustNote,
    },
    {
      id: "bust",
      label: "Bust call",
      score: bustCall == null ? null : round1(bustCall),
      weight: underperformed ? 5 : 10,
      note:
        (underperformed
          ? "The whole country fell well short of SPC's risk, so busts count for less. "
          : "") +
        targets
          .map(
            (t) =>
              `T${t.rank} said ${t.bustPct}% bust, ${t.bust ? "it busted" : "it did not"}`,
          )
          .join("; "),
    },
    {
      id: "order",
      label: "Right order",
      score: order == null ? null : round1(order),
      weight: 5,
      note:
        order == null
          ? "Neither target had severe weather."
          : w1 > w2
            ? "Target 1 had more."
            : w1 === w2
              ? "Both about equal."
              : "Target 2 had more.",
    },
  ];
  const wsum = parts.reduce((s, p) => s + (p.score == null ? 0 : p.weight), 0);
  const grade = Math.round(
    wsum ? parts.reduce((s, p) => s + (p.score ?? 0) * p.weight, 0) / wsum : 0,
  );

  const { tag, verdict } = say(targets, nation, grade, underperformed);
  return {
    v: 2,
    day: cd.day,
    final,
    backfill: !!cd.backfill,
    grade,
    letter: letter(grade),
    tag,
    verdict,
    parts,
    targets,
    nation: { ...nation },
    dots: dots(reps),
    ...(earlier ? { earlier } : {}),
    underperformed,
    potential,
  };
}
/** How the day's retargets went, in words. */
function paidWords(got: Paid[]) {
  const n = (p: Paid) => got.filter((x) => x === p).length;
  if (got.length === 1)
    return got[0] === "better"
      ? "the move paid off."
      : got[0] === "same"
        ? "about the same result either way."
        : "staying put would have done better.";
  const parts = [
    n("better") && `${n("better")} paid off`,
    n("same") && `${n("same")} made no difference`,
    n("worse") && `${n("worse")} would have been better left alone`,
  ].filter(Boolean);
  return `${parts.join(", ")}.`;
}
const labelOf = (o: Outcome) =>
  OUTCOMES.find((x) => x.id === o)?.label.toLowerCase() ?? "nothing";

function say(
  ts: TargetResult[],
  n: Nation,
  grade: number,
  underperformed = false,
) {
  const [a, b] = ts;
  /** The place its storms came near, and until when it was the target, if it moved. */
  const where = (t: TargetResult) => {
    const best = [...(t.stood ?? [])].sort((x, y) => y.severe - x.severe)[0];
    return best?.severe && best.to
      ? `${shortPlace(best.place)} (the target until ${clockCT(best.to)} CT)`
      : shortPlace(t.place);
  };
  if (n.quiet && Math.max(...ts.map((t) => t.score), 0) < 45)
    return {
      tag: "Quiet day called right",
      verdict: `${n.severe ? `Only ${n.severe} severe report${n.severe === 1 ? "" : "s"}` : "No severe reports"} in the whole country, and the outlook did not oversell it (top score ${Math.max(...ts.map((t) => t.score))}).`,
    };
  if (
    underperformed &&
    !ts.some((t) => t.outcome === "tornado" || t.outcome === "big")
  )
    return {
      tag: "The atmosphere underperformed",
      verdict: `SPC's risk promised more than the day delivered anywhere: ${n.severe} severe report${n.severe === 1 ? "" : "s"} in the whole country. Graded on whether the targets were still the best place to be.`,
    };
  if (n.quiet)
    return {
      tag: "Oversold a quiet day",
      verdict: `${n.severe ? `Only ${n.severe} severe report${n.severe === 1 ? "" : "s"}` : "No severe reports"} in the country, but the top target scored ${Math.max(...ts.map((t) => t.score))}.`,
    };
  if (a && a.outcome === "tornado")
    return {
      tag: "Tornadoes on target",
      verdict: `${a.r50.tor} tornado report${a.r50.tor === 1 ? "" : "s"} within 50 mi of ${where(a)}.`,
    };
  if (a && (a.outcome === "big" || a.outcome === "severe"))
    return {
      tag: "Severe weather on target",
      verdict: `${a.r50.severe} severe report${a.r50.severe === 1 ? "" : "s"} within 50 mi of ${where(a)}${a.r50.maxHail ? `, hail to ${a.r50.maxHail}"` : ""}${a.r50.maxWind ? `, gusts to ${a.r50.maxWind} mph` : ""}.`,
    };
  if (b && b.outcome !== "none" && b.outcome !== "sub")
    return {
      tag: "Second target saved the day",
      verdict: `Target 2 (${where(b)}) had ${b.r50.severe} severe report${b.r50.severe === 1 ? "" : "s"} within 50 mi; target 1 had none.`,
    };
  const best = n.hotspots[0];
  if (best)
    return {
      tag: grade >= 40 ? "Close but not on it" : "Missed the action",
      verdict: `Nothing severe near either target; the day's biggest cluster was ${best.place || "elsewhere"}${a?.toBestMi != null ? `, ${a.toBestMi} mi from target 1` : ""}.`,
    };
  return { tag: "Bust", verdict: "Nothing severe near either target." };
}

/** The report map's dots: every tornado, the biggest hail and wind, capped for size. */
function dots(reps: Scored[]): Dot[] {
  const pick = (kind: string, min: number, cap: number, k: Dot[2]): Dot[] =>
    reps
      .filter((r) => r.kind === kind && r.w >= min)
      .sort((a, b) => b.w - a.w)
      .slice(0, cap)
      .map((r) => [round(r.lat), round(r.lon), k, r.mag ?? 0]);
  return [
    ...pick("tornado", 0, 90, "t"),
    ...pick("hail", 3, 70, "h"),
    ...pick("wind", 2.5, 70, "w"),
  ];
}

/* ─────────────────────────── many days at once ─────────────────────────── */

export const REGIONS: { id: string; label: string }[] = [
  { id: "west", label: "West" },
  { id: "np", label: "Northern Plains" },
  { id: "cp", label: "Central Plains" },
  { id: "sp", label: "Southern Plains" },
  { id: "mw", label: "Midwest" },
  { id: "ms", label: "Mid-South" },
  { id: "se", label: "Southeast" },
  { id: "ne", label: "Northeast" },
];
/**
 * Which part of the country a target sat in. East of the Plains the Midwest stops at the Ohio
 * River (so Kentucky and Tennessee are Mid-South), and the Northeast starts at the Ohio and
 * Pennsylvania line (80.5°W) and the Mason-Dixon latitude, so all of Ohio is Midwest and
 * Pittsburgh, Philadelphia and Washington are Northeast.
 */
export function regionOf(lat: number, lon: number): string {
  if (lon < -104) return "west";
  if (lon < -94) return lat >= 43 ? "np" : lat >= 37 ? "cp" : "sp";
  if (lon > -80.5 && lat >= 38) return "ne";
  const ohioRiver = lon < -88.5 ? 37 : lon < -84 ? 38.3 : 38.6;
  if (lat >= ohioRiver) return "mw";
  return lon < -85 ? "ms" : "se";
}

export const SCORE_BINS = [0, 30, 45, 60, 75, 101];
export const BUST_BINS = [0, 20, 40, 60, 80, 101];
export const DIST_BINS = [
  { label: "≤10", max: 10 },
  { label: "10–25", max: 25 },
  { label: "25–50", max: 50 },
  { label: "50–100", max: 100 },
  { label: "100–150", max: 150 },
  { label: "150–250", max: 250 },
  { label: "250+", max: Infinity },
];

const pct = (n: number, d: number) =>
  d ? Math.round((n / d) * 1000) / 10 : null;
const mean = (xs: number[]) =>
  xs.length
    ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10
    : null;

function spearman(x: number[], y: number[]): number | null {
  if (x.length < 8) return null;
  const rank = (v: number[]) => {
    const idx = v.map((q, i) => [q, i] as const).sort((a, b) => a[0] - b[0]);
    const r = Array(v.length).fill(0);
    for (let i = 0; i < idx.length;) {
      let j = i;
      while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
      for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2;
      i = j + 1;
    }
    return r as number[];
  };
  const a = rank(x);
  const b = rank(y);
  const ma = mean(a)!;
  const mb = mean(b)!;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < a.length; i++) {
    num += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2;
    db += (b[i] - mb) ** 2;
  }
  return da && db ? Math.round((num / Math.sqrt(da * db)) * 100) / 100 : null;
}

export type Season = ReturnType<typeof summarize>;

/** Every figure the admin page draws, from graded days (any order). */
export function summarize(days: DayGrade[]) {
  const ds = [...days].sort((a, b) => a.day.localeCompare(b.day));
  const live = ds.filter((d) => !d.nation.quiet);
  const t1 = ds.map((d) => d.targets[0]).filter(Boolean);
  const t2 = ds.map((d) => d.targets[1]).filter(Boolean);
  const both = [...t1, ...t2];
  const hitRate = (list: TargetResult[], r: Radius) =>
    pct(
      list.filter(
        (t) => (r === 25 ? t.r25 : r === 50 ? t.r50 : t.r100).severe > 0,
      ).length,
      list.length,
    );
  // A "tornado day": three or more tornado reports somewhere in the country.
  const torDays = ds.filter((d) => d.nation.tor >= 3);
  const torCaught = torDays.filter((d) =>
    d.targets.some((t) => t.r100.tor > 0),
  );

  const outcomes = (list: TargetResult[]) =>
    OUTCOMES.map((o) => ({
      ...o,
      n: list.filter((t) => t.outcome === o.id).length,
    }));

  const bins = (
    edges: number[],
    list: TargetResult[],
    val: (t: TargetResult) => number,
  ) =>
    edges.slice(0, -1).map((lo, i) => {
      const hi = edges[i + 1];
      const m = list.filter((t) => val(t) >= lo && val(t) < hi);
      return {
        lo,
        hi: hi > 100 ? 100 : hi - 1,
        n: m.length,
        hit: pct(m.filter((t) => t.r50.severe > 0).length, m.length),
        tor: pct(m.filter((t) => t.r50.tor > 0).length, m.length),
        bust: pct(m.filter((t) => t.bust).length, m.length),
        said: mean(m.map((t) => t.bustPct)),
        weight: mean(m.map((t) => t.r50.weight)),
      };
    });

  const group = <K extends string | number>(
    list: TargetResult[],
    by: (t: TargetResult) => K,
  ) => {
    const m = new Map<K, TargetResult[]>();
    for (const t of list)
      (m.get(by(t)) ?? m.set(by(t), []).get(by(t))!).push(t);
    return m;
  };

  const modes = [...group(both, (t) => t.mode)]
    .map(([mode, l]) => ({
      mode,
      n: l.length,
      hit: pct(l.filter((t) => t.r50.severe > 0).length, l.length),
      right: pct(l.filter((t) => t.modeHit).length, l.length),
    }))
    .sort((a, b) => b.n - a.n);

  const spc = [...group(both, (t) => t.spcCat)]
    .map(([cat, l]) => ({
      cat,
      label: CAT_NAMES[cat] ?? String(cat),
      n: l.length,
      hit: pct(l.filter((t) => t.r50.severe > 0).length, l.length),
      torSaid: mean(l.map((t) => t.spcTorn)),
      torDid: pct(l.filter((t) => t.r25.tor > 0).length, l.length),
    }))
    .sort((a, b) => a.cat - b.cat);

  const dist = DIST_BINS.map((b, i) => {
    const lo = i ? DIST_BINS[i - 1].max : -1;
    const f = (key: "nearSevereMi" | "nearTornadoMi") =>
      both.filter((t) => t[key] != null && t[key]! > lo && t[key]! <= b.max)
        .length;
    return { label: b.label, sev: f("nearSevereMi"), tor: f("nearTornadoMi") };
  });

  const tHist = T_BINS.map((h, i) => ({
    h,
    n: both.reduce((s, t) => s + t.tHist[i], 0),
  }));
  const tTotal = tHist.reduce((s, x) => s + x.n, 0);
  let tMedian: number | null = null;
  if (tTotal > 0) {
    let acc = 0;
    for (const x of tHist) {
      acc += x.n;
      if (acc >= tTotal / 2) {
        tMedian = x.h + 0.5;
        break;
      }
    }
  }

  const hail = both
    .filter((t) => t.hailErr != null)
    .map((t) => ({ pred: t.hailIn, actual: t.r50.maxHail }));
  const hailOk = hail.filter((h) => Math.abs(h.pred - h.actual) <= 0.75);

  const ranks = t1.map((t) => t.nationalRank);
  const rankBins = [
    { label: "#1", n: ranks.filter((r) => r === 1).length },
    {
      label: "#2–3",
      n: ranks.filter((r) => r != null && r >= 2 && r <= 3).length,
    },
    {
      label: "#4–10",
      n: ranks.filter((r) => r != null && r >= 4 && r <= 10).length,
    },
    { label: "#11+", n: ranks.filter((r) => r != null && r > 10).length },
    { label: "Nothing", n: ranks.filter((r) => r == null).length },
  ];

  const regions = REGIONS.map((r) => {
    const l = both.filter((t) => regionOf(t.lat, t.lon) === r.id);
    return {
      ...r,
      n: l.length,
      hit: pct(l.filter((t) => t.r50.severe > 0).length, l.length),
      tor: pct(l.filter((t) => t.r50.tor > 0).length, l.length),
    };
  }).filter((r) => r.n);

  const months = Array.from({ length: 12 }, (_, m) => {
    const l = ds.filter((d) => Number(d.day.slice(5, 7)) === m + 1);
    return { m, n: l.length, grade: mean(l.map((d) => d.grade)) };
  }).filter((x) => x.n);

  const sep = (name: string, lo: number, hi: number) => {
    const l = ds.filter((d) => {
      const s = d.targets[0]?.score ?? 0;
      return s >= lo && s < hi;
    });
    return {
      name,
      n: l.length,
      nation: mean(l.map((d) => d.nation.weight)),
      local: mean(l.map((d) => d.targets[0]?.r50.weight ?? 0)),
      hit: pct(
        l.filter((d) => (d.targets[0]?.r50.severe ?? 0) > 0).length,
        l.length,
      ),
    };
  };

  // Streaks of B-or-better days.
  let run = 0;
  let bestRun = 0;
  for (const d of ds) {
    run = d.grade >= 72 ? run + 1 : 0;
    bestRun = Math.max(bestRun, run);
  }

  const partAvg = (id: Part["id"]) =>
    mean(
      ds
        .map((d) => d.parts.find((p) => p.id === id)?.score)
        .filter((x): x is number => x != null),
    );
  const quiet = ds.filter((d) => d.nation.quiet);
  const card: {
    id: string;
    label: string;
    score: number | null;
    note: string;
  }[] = [
    {
      id: "money",
      label: "Put you under severe weather",
      score: pct(
        live.filter((d) => d.targets.some((t) => t.r50.severe > 0)).length,
        live.length,
      ),
      note: "Days with severe reports within 50 mi of either target.",
    },
    {
      id: "tornado",
      label: "Caught the tornado days",
      score: pct(torCaught.length, torDays.length),
      note: `Of ${torDays.length} days with 3+ tornado reports, a tornado within 100 mi of a target.`,
    },
    {
      id: "best",
      label: "Found the country's best storm",
      score: partAvg("best"),
      note: "How close the better target got to the day's biggest cluster.",
    },
    {
      id: "order",
      label: "Put the best first",
      score: partAvg("order"),
      note: "Target 1 had more severe weather than target 2.",
    },
    {
      id: "timing",
      label: "Timing",
      score: partAvg("timing"),
      note: "Severe weather inside 2 h before to 4 h after the peak hour.",
    },
    {
      id: "bust",
      label: "Honest about busts",
      score: partAvg("bust"),
      note: "How close the bust % was to what happened (Brier).",
    },
    {
      id: "quiet",
      label: "Called the quiet days",
      score: mean(
        quiet.map((d) => d.parts.find((p) => p.id === "money")?.score ?? 0),
      ),
      note: `${quiet.length} days with fewer than 10 severe reports and no tornado in the country.`,
    },
    {
      id: "hail",
      label: "Hail size",
      score: pct(hailOk.length, hail.length),
      note: "Predicted max hail within ¾ inch of what was reported.",
    },
    {
      id: "mode",
      label: "Storm mode",
      score: pct(both.filter((t) => t.modeHit).length, both.length),
      note: "The storm type we named matched the reports.",
    },
  ];

  const overall = mean(ds.map((d) => d.grade));
  // Ties go to the bigger national day: a perfect call on a tornado outbreak outranks one on a
  // light day, and a miss on a big day is worse than a miss on a small one.
  const sorted = [...ds].sort(
    (a, b) => b.grade - a.grade || b.nation.weight - a.nation.weight,
  );
  return {
    days: ds.length,
    final: ds.filter((d) => d.final).length,
    /** Days whose targets were rebuilt later from archives (fewer points and inputs than a live run). */
    rebuilt: ds.filter((d) => d.backfill).length,
    overall,
    letter: overall == null ? "–" : letter(overall),
    letters: ["A", "B", "C", "D", "F"].map((l) => ({
      l,
      n: ds.filter((d) => d.letter[0] === l).length,
    })),
    quietDays: quiet.length,
    hit: {
      t1: [25, 50, 100].map((r) => hitRate(t1, r as Radius)),
      t2: [25, 50, 100].map((r) => hitRate(t2, r as Radius)),
    },
    outcomes: { t1: outcomes(t1), t2: outcomes(t2) },
    torDays: torDays.length,
    torCaught: torCaught.length,
    score: bins(SCORE_BINS, t1, (t) => t.score),
    scoreCorr: spearman(
      t1.map((t) => t.score),
      t1.map((t) => t.r50.weight),
    ),
    bust: bins(BUST_BINS, both, (t) => t.bustPct),
    bustBrier: mean(
      both.map((t) => (t.bustPct / 100 - (t.bust ? 1 : 0)) ** 2 * 100),
    ),
    bustBase: (() => {
      const r = both.filter((t) => t.bust).length / (both.length || 1);
      return mean(both.map(() => r * (1 - r) * 100));
    })(),
    modes,
    spc,
    dist,
    tHist,
    tMedian,
    hail,
    hailOk: hailOk.length,
    rankBins,
    regions,
    months,
    separation: [
      sep("Chase (60+)", 60, 101),
      sep("Maybe (40–59)", 40, 60),
      sep("Stay home (<40)", 0, 40),
    ],
    streak: { current: run, best: bestRun },
    card,
    best: sorted.slice(0, 5),
    worst: [...ds]
      .sort((a, b) => a.grade - b.grade || b.nation.weight - a.nation.weight)
      .slice(0, 5),
    nation: {
      tor: ds.reduce((s, d) => s + d.nation.tor, 0),
      severe: ds.reduce((s, d) => s + d.nation.severe, 0),
    },
  };
}
