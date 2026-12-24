import { milesBetween } from "@/lib/warnings/reports";

/**
 * "How close was it?" (owner's request N1, 2026-12-15): the Storm Chasing Outlook's targets for a
 * past day laid beside what really happened that SPC day (12Z to 12Z): storm reports, warnings
 * and NWS damage surveys. Pure: the fetching lives in `verifyRun.ts`, the drawing in the Social
 * Corner scene `ChaseVerify.tsx`. Nothing here invents an event; every count traces to a feed.
 */

/** A report counts as near a target inside this many miles (shown on screen as the rule). */
export const NEAR_MI = 50;

export type VKind = "t" | "w" | "h";
/** One storm report: time (ms), latitude, longitude, kind, magnitude (inches or mph) and place. */
export type VReport = {
  t: number;
  la: number;
  lo: number;
  k: VKind;
  m: number | null;
  p: string;
};
/** One warning as first issued: time, end, kind, impact tier (`warnTier`) and its outline [lon, lat]. */
export type VWarn = {
  t: number;
  /** When it ran out, if the archive says. */
  e?: number;
  k: "TO" | "SV" | "FF";
  r: number;
  ring: [number, number][];
};
/** One surveyed tornado track: its rating and path [lon, lat]. */
export type VTrack = {
  ef: string;
  pts: [number, number][];
  /** When it touched down, ms, if the survey says. */
  t?: number;
};
export type VTarget = {
  place: string;
  lat: number;
  lon: number;
  score: number;
  peak: string;
  mode: { mode: string; flavor: string; hailIn: number };
  bust: { pct: number; reasons: string[] };
  spc: { cat: number; torn: number };
  why: string[];
};

export type Near = {
  tor: number;
  wind: number;
  hail: number;
  /** Tornado, severe thunderstorm and flash flood warnings that reached the ring. */
  warned: number;
  /** Strongest surveyed rating inside the ring, or null. */
  surveyed: string | null;
  /** Miles to the closest report of any kind, null when there was none anywhere. */
  closest: number | null;
  closestKind: VKind | null;
};

/**
 * One spot a look at the day sent the chaser to: the numbers it was picked on, and what came
 * near it while it was the target (ZW5: the two "How Close Was It?" films).
 */
export type VSpot = {
  place: string;
  lat: number;
  lon: number;
  peak: string;
  score: number;
  cat: number;
  torn: number;
  cape: number;
  srh: number;
  shear: number;
  storms: number;
  dew: number;
  stp: number;
  bust: number;
  mode: string;
  near: Near;
};
export type VMove = {
  /** Which of the look before's spots this one took over from. */
  from: number;
  mi: number;
  dir: string;
  moved: boolean;
  why: string;
  /**
   * For a retarget: what came near the old spot and the new one after the move (until this
   * target moved again), and whether going there was worth it.
   */
  after?: { was: Near; now: Near; paid: "better" | "same" | "worse" };
};
/** One place a final target stood, and while it did (null: from the start, or to the end). */
export type VLeg = {
  place: string;
  lat: number;
  lon: number;
  from: number | null;
  to: number | null;
};
/** One look at the day (see `scans.ts`): every one of them is on the films, moved or not. */
export type VLook = { t: number; spots: VSpot[]; moves: VMove[] };
/** One part of the day's grade. */
export type VPart = {
  id: string;
  label: string;
  score: number | null;
  weight: number;
  note: string;
};

export type Verdict = {
  radius: number;
  near: Near[];
  /** One plain sentence: how close the outlook came. */
  headline: string;
  /** Reports anywhere in the country that day, by kind. */
  nation: { tor: number; wind: number; hail: number };
  /** Our own grade (the outlook's grading, `grading.ts`), null while none exists. */
  grade: number | null;
  letter: string | null;
  tag: string | null;
};

export type VerifyDay = {
  day: string;
  quiet: boolean;
  spcTop: number;
  /** The outlook was rebuilt later from archives, not saved that morning. */
  backfill: boolean;
  /** Reports have had a full day to settle; false means "reports still coming in". */
  final: boolean;
  targets: VTarget[];
  reports: VReport[];
  warnings: VWarn[];
  tracks: VTrack[];
  /** Sources that did not answer (named on screen rather than shown as empty). */
  missing: ("reports" | "warnings" | "surveys")[];
  verdict: Verdict;
  /**
   * The morning's targets when a later scan moved them (owner fix list, 2026-12-16), each with
   * the final target it became.
   */
  earlier?: (VTarget & { to: number })[];
  /** How the retarget graded (the grade's Retarget part), once graded. */
  retarget?: { score: number | null; note: string } | null;
  /** Every look the outlook took at the day, first to last. */
  looks: VLook[];
  /** Each final target's way there: where it stood, first place to last. */
  paths: VLeg[][];
  /** What the grade is made of (empty while there is none). */
  parts: VPart[];
};

/** Is the point inside the ring (even-odd rule)? */
export function inside(ring: [number, number][], lat: number, lon: number) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (
      yi > lat !== yj > lat &&
      lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi
    )
      hit = !hit;
  }
  return hit;
}

const ringReaches = (
  ring: [number, number][],
  lat: number,
  lon: number,
  mi: number,
) =>
  inside(ring, lat, lon) ||
  ring.some(([x, y]) => milesBetween(lat, lon, y, x) <= mi);

const EF_RANK = (ef: string) => {
  const n = Number(ef.replace(/^E?F/i, ""));
  return Number.isFinite(n) ? n : -1;
};

type At = { lat: number; lon: number };
/** Where a target stood at a moment (its last place for something nobody timed). */
export function legAt(path: VLeg[], ms: number): VLeg | null {
  if (!Number.isFinite(ms)) return path[path.length - 1] ?? null;
  return (
    path.find((l) => ms >= (l.from ?? -Infinity) && ms < (l.to ?? Infinity)) ??
    null
  );
}
/** The places a target stood, each once: more than one only when it really moved. */
export const placesOf = (path: VLeg[] = []) =>
  path.filter(
    (l, i) =>
      !i ||
      milesBetween(l.lat, l.lon, path[i - 1].lat, path[i - 1].lon) >= PLACE_MI,
  );
/** Which final target each of the morning's picks became, as the log followed them (-1: none). */
export const becameOf = (early: At[], paths: VLeg[][]) =>
  early.map((e) =>
    paths.findIndex(
      ([l]) =>
        l && l.from == null && milesBetween(l.lat, l.lon, e.lat, e.lon) < 1,
    ),
  );
/** A shift smaller than this is the same place measured again. */
const PLACE_MI = 5;

/**
 * What landed within `mi` miles of one target. One that moved through the day is a function of
 * the moment: only what came near where it stood then counts (null: it stood nowhere yet).
 */
export function nearTarget(
  t: At | ((ms: number) => At | null),
  d: { reports: VReport[]; warnings: VWarn[]; tracks: VTrack[] },
  mi = NEAR_MI,
): Near {
  const at = typeof t === "function" ? t : () => t;
  const out: Near = {
    tor: 0,
    wind: 0,
    hail: 0,
    warned: 0,
    surveyed: null,
    closest: null,
    closestKind: null,
  };
  let best = Infinity;
  for (const r of d.reports) {
    const s = at(r.t);
    if (!s) continue;
    const dist = milesBetween(s.lat, s.lon, r.la, r.lo);
    if (dist < best) {
      best = dist;
      out.closestKind = r.k;
    }
    if (dist > mi) continue;
    if (r.k === "t") out.tor++;
    else if (r.k === "w") out.wind++;
    else out.hail++;
  }
  if (Number.isFinite(best)) out.closest = Math.round(best);
  out.warned = d.warnings.filter((w) => {
    const s = at(w.t);
    return !!s && ringReaches(w.ring, s.lat, s.lon, mi);
  }).length;
  for (const tr of d.tracks) {
    const s = at(tr.t ?? NaN);
    if (s && tr.pts.some(([x, y]) => milesBetween(s.lat, s.lon, y, x) <= mi))
      if (!out.surveyed || EF_RANK(tr.ef) > EF_RANK(out.surveyed))
        out.surveyed = tr.ef;
  }
  return out;
}

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;
const which = (i: number[], n: number) =>
  n === 1
    ? "The target"
    : i.length === n && n > 1
      ? "Both targets"
      : `Target ${i[0] + 1}`;

/**
 * The verdict, in one place: how many reports landed within `mi` miles of each target while it
 * stood there, one headline that says it plainly, and the outlook's own grade passed through (or
 * null).
 */
export function verdictOf(
  d: Pick<
    VerifyDay,
    "quiet" | "targets" | "reports" | "warnings" | "tracks"
  > & { paths?: VLeg[][] },
  grade: { grade: number; letter: string; tag: string } | null = null,
  mi = NEAR_MI,
): Verdict {
  const near = d.targets.map((t, i) => {
    const path = d.paths?.[i];
    return nearTarget(path?.length ? (ms) => legAt(path, ms) : t, d, mi);
  });
  const nation = { tor: 0, wind: 0, hail: 0 };
  for (const r of d.reports)
    if (r.k === "t") nation.tor++;
    else if (r.k === "w") nation.wind++;
    else nation.hail++;
  const total = nation.tor + nation.wind + nation.hail;
  const n = d.targets.length;
  const idx = (f: (x: Near) => boolean) =>
    near.flatMap((x, i) => (f(x) ? [i] : []));
  const torn = idx((x) => x.tor > 0);
  const severe = idx((x) => x.tor + x.wind + x.hail > 0);
  const surveyed = idx((x) => !!x.surveyed);
  const warned = idx((x) => x.warned > 0);
  let headline: string;
  if (!n || d.quiet) {
    headline = total
      ? `The outlook stayed quiet, but ${plural(total, "storm report")} came in`
      : "The outlook stayed quiet, and so did the country";
    if (n && severe.length)
      headline = `A quiet call, yet storms reached ${which(severe, n).toLowerCase()}`;
  } else if (torn.length)
    headline = `${which(torn, n)} inside ${mi} miles of a tornado report`;
  else if (surveyed.length)
    headline = `${which(surveyed, n)} inside ${mi} miles of a surveyed tornado`;
  else if (severe.length)
    headline = `Severe storms reached ${which(severe, n).toLowerCase()}`;
  else if (warned.length)
    headline = `Warned storms near ${which(warned, n).toLowerCase()}, no reports inside ${mi} miles`;
  else if (total) {
    const c = near.map((x) => x.closest).filter((x): x is number => x != null);
    headline = `Storms fired elsewhere: the closest report was ${Math.min(...c)} miles out`;
  } else headline = "No severe reports anywhere: a bust for everyone";
  return {
    radius: mi,
    near,
    headline,
    nation,
    grade: grade?.grade ?? null,
    letter: grade?.letter ?? null,
    tag: grade?.tag ?? null,
  };
}

/* ───────────────────────────── the clip's timeline ───────────────────────────── */

export const SPEEDS = { slow: 1.3, normal: 1, fast: 0.78 } as const;
export type Speed = keyof typeof SPEEDS;
export const asSpeed = (v: unknown): Speed =>
  v === "slow" || v === "fast" ? v : "normal";

export type Beat = { at: number; len: number };
export type Beats = {
  title: Beat;
  /** The morning picks, then the move to the final targets (zero long without a retarget). */
  morning: Beat;
  retarget: Beat;
  targets: Beat[];
  lit: Beat;
  reports: Beat;
  warnings: Beat;
  surveys: Beat;
  verdict: Beat;
  total: number;
};

/**
 * When each part plays, for `n` targets at a speed: title, each target in turn, all targets lit,
 * reports, warnings, surveys, then the verdict held to the end. The clip is exactly `total` long.
 */
export function beats(n: number, speed: Speed = "normal", re = false): Beats {
  const k = SPEEDS[speed];
  let at = 0;
  const next = (len: number): Beat => {
    const b = { at, len: len * k };
    at += b.len;
    return b;
  };
  const title = next(2.6);
  const morning = next(re ? 3 : 0);
  const retarget = next(re ? 3 : 0);
  const targets = Array.from({ length: Math.max(0, Math.min(4, n)) }, () =>
    next(2.8),
  );
  const lit = next(n > 0 ? 1.2 : 0);
  const reports = next(4.4);
  const warnings = next(2.8);
  const surveys = next(2.2);
  const verdict = next(4);
  return {
    title,
    morning,
    retarget,
    targets,
    lit,
    reports,
    warnings,
    surveys,
    verdict,
    total: Math.round(at * 10) / 10,
  };
}

/**
 * The clip's length in seconds for the Social Corner (`n` comes from the day picker: the day's
 * targets, plus its morning picks when it retargeted, so more than two means a retarget).
 */
export const verifyClip = (n: unknown, speed: unknown, re?: unknown) => {
  const all = Math.max(0, Math.min(4, Math.round(Number(n ?? 2)) || 0));
  return beats(Math.min(2, all), asSpeed(speed), all > 2 && re !== "off").total;
};

/* ───────────────────────────── trimming the payload ───────────────────────────── */

const r2 = (x: number) => Math.round(x * 100) / 100;
const r3 = (x: number) => Math.round(x * 1000) / 1000;

/**
 * A line or ring cut to at most `max` points (evenly kept, ends kept), rounded to `dp` places,
 * consecutive repeats dropped: a warning outline or survey path stays its shape at a fraction of
 * the bytes.
 */
export function thinLine(
  pts: [number, number][],
  max: number,
  dp: 2 | 3 = 2,
): [number, number][] {
  const r = dp === 2 ? r2 : r3;
  const step = Math.max(1, (pts.length - 1) / Math.max(1, max - 1));
  const out: [number, number][] = [];
  for (let i = 0; i < pts.length; i += step) {
    const [x, y] = pts[Math.min(pts.length - 1, Math.round(i))];
    const p: [number, number] = [r(x), r(y)];
    const last = out[out.length - 1];
    if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p);
  }
  const [lx, ly] = pts[pts.length - 1] ?? [NaN, NaN];
  const end: [number, number] = [r(lx), r(ly)];
  const last = out[out.length - 1];
  if (
    Number.isFinite(lx) &&
    (!last || last[0] !== end[0] || last[1] !== end[1])
  )
    out.push(end);
  return out;
}

/** The finished SPC day the clip shows by default: the latest one whose 12Z to 12Z has ended. */
export function lastFinished(days: string[], now = Date.now()): string | null {
  const done = days
    .filter((d) => Date.parse(`${d}T12:00:00Z`) + 86_400_000 <= now)
    .sort();
  return done[done.length - 1] ?? null;
}
