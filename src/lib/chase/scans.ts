import { milesBetween } from "@/lib/warnings/reports";
import type { ChaseDay, Target } from "./engine";
import { CAT_NAMES, MIN_SEP_MI } from "./score";

/**
 * The day's target log (ZW5): the Storm Chasing Outlook looks at the day several times, and every
 * look is kept with what it picked, how far each pick moved since the look before and why. Before
 * this only the first and the last targets survived, so a move in between left no trace
 * (December 22, 2026: the model moved away at midday and came back by the evening). Pure: the
 * scanning and saving live in `engine.ts`; the page, the grades and the videos read this.
 */

/** A pick this many miles from the last one is a new target, not the same one re-measured. */
export const MOVED_MI = 30;

/** The numbers that decide a pick. */
export type Air = {
  score: number;
  /** SPC's category (index into `CAT_NAMES`) and tornado odds there. */
  cat: number;
  torn: number;
  cape: number;
  srh: number;
  shear: number;
  /** Chance of storms nearby, %. */
  storms: number;
};
export type ScanPick = Air & {
  place: string;
  lat: number;
  lon: number;
  peak: string;
  dew: number;
  stp: number;
  bust: number;
  mode: string;
};
export type ScanMove = {
  /** Which of the look before's picks this one took over from. */
  from: number;
  mi: number;
  /** Compass heading of the move ("" when it stayed put). */
  dir: string;
  moved: boolean;
  /** The old spot as the new look sees it; null when it wasn't scored again. */
  left: Air | null;
  why: string;
};
export type Scan = {
  at: string;
  /** When SPC issued the outlook it read. */
  spc?: string;
  picks: ScanPick[];
  /** One per pick, in the same order; empty on the day's first look. */
  moves: ScanMove[];
  /** Run again later from that hour's archived outlook and model runs. */
  rebuilt?: boolean;
};

export const shortPlace = (p: string) => p.replace(/^near /i, "");
const DIRS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

export function heading(
  a: { lat: number; lon: number },
  b: { lat: number; lon: number },
) {
  const r = Math.PI / 180;
  const y = Math.sin((b.lon - a.lon) * r) * Math.cos(b.lat * r);
  const x =
    Math.cos(a.lat * r) * Math.sin(b.lat * r) -
    Math.sin(a.lat * r) * Math.cos(b.lat * r) * Math.cos((b.lon - a.lon) * r);
  return DIRS[Math.round(((Math.atan2(y, x) / r + 360) % 360) / 45) % 8];
}

const gap = (
  a: { lat: number; lon: number },
  b: { lat: number; lon: number },
) => milesBetween(a.lat, a.lon, b.lat, b.lon);

/**
 * Which earlier pick each new one took over from: the pairing with the least driving in all, so
 * two targets that only swapped order don't read as two long moves.
 */
export function pairUp(
  prev: { lat: number; lon: number }[],
  next: { lat: number; lon: number }[],
): number[] {
  if (prev.length === 2 && next.length === 2) {
    const straight = gap(prev[0], next[0]) + gap(prev[1], next[1]);
    const crossed = gap(prev[1], next[0]) + gap(prev[0], next[1]);
    return crossed < straight ? [1, 0] : [0, 1];
  }
  return next.map((n) =>
    prev.reduce(
      (best, p, i) => (best < 0 || gap(p, n) < gap(prev[best], n) ? i : best),
      -1,
    ),
  );
}

export const airOf = (t: Pick<Target, "score" | "spc" | "hour">): Air => ({
  score: Math.round(t.score),
  cat: t.spc.cat,
  torn: t.spc.torn,
  cape: Math.round(t.hour.cape),
  srh: Math.round(t.hour.srh),
  shear: Math.round(t.hour.shear),
  storms: Math.round(t.hour.ci ?? t.hour.pop),
});
export const pickOf = (t: Target): ScanPick => ({
  ...airOf(t),
  place: t.place,
  lat: t.lat,
  lon: t.lon,
  peak: t.peak,
  dew: Math.round(t.hour.dew),
  stp: t.hour.stp,
  bust: Math.round(t.bust.pct),
  mode: t.mode.mode,
});

const n = (x: number) => x.toLocaleString("en-US");

/** What went wrong at the old spot, strongest first. */
function faded(old: Air, left: Air): string[] {
  const out: string[] = [];
  if (left.torn < old.torn)
    out.push(
      `SPC's tornado odds there went from ${old.torn}% to ${left.torn || "under 2"}%`,
    );
  else if (left.cat < old.cat)
    out.push(
      `SPC lowered its risk there to ${CAT_NAMES[left.cat].toLowerCase()}`,
    );
  if (old.storms - left.storms >= 12)
    out.push(
      `its chance of storms fell from ${old.storms}% to ${left.storms}%`,
    );
  if (old.cape - left.cape >= 200 && left.cape < old.cape * 0.75)
    out.push(
      `its instability fell from ${n(old.cape)} to ${n(left.cape)} J/kg`,
    );
  if (old.srh - left.srh >= 70 && left.srh < old.srh * 0.75)
    out.push(`its spin fell from ${n(old.srh)} to ${n(left.srh)} m²/s²`);
  return out;
}

/** What the new spot has over the old one, strongest first. */
function better(than: Air, now: Air): string[] {
  const out: string[] = [];
  if (now.torn > than.torn) out.push(`a ${now.torn}% tornado risk from SPC`);
  else if (now.cat > than.cat)
    out.push(`SPC's ${CAT_NAMES[now.cat].toLowerCase()} risk`);
  if (now.storms - than.storms >= 10)
    out.push(`a ${now.storms}% chance of storms`);
  if (now.cape - than.cape >= 200)
    out.push(`${n(now.cape)} J/kg of instability`);
  if (now.srh - than.srh >= 60) out.push(`${n(now.srh)} m²/s² of spin`);
  if (now.shear - than.shear >= 8) out.push(`${now.shear} kt of shear`);
  return out;
}

const and = (xs: string[]) => xs.slice(0, 2).join(" and ");
/** Scores read out of 10, the way the page shows them. */
const ten = (score: number) => (score / 10).toFixed(1);

/** One plain sentence on why a pick moved, from the numbers alone. */
export function whyMoved(
  old: ScanPick,
  left: Air | null,
  now: ScanPick,
  first?: ScanPick,
): string {
  const a = shortPlace(old.place);
  const b = shortPlace(now.place);
  if (!left)
    return `${b} came out on top of the new look at ${ten(now.score)}.`;
  // The second target must stand well clear of the first, so a better score can be passed over.
  if (
    left.score > now.score &&
    first &&
    first !== now &&
    gap(old, first) < MIN_SEP_MI
  )
    return `${a} is now too close to the first target to be its own chase, so the second one moved to ${b}.`;
  const down = faded(old, left);
  const up = better(left, now);
  const rise = up.length ? `, with ${and(up)}` : "";
  if (left.score <= old.score - 3)
    return `${a} dropped from ${ten(old.score)} to ${ten(left.score)}${down.length ? `: ${and(down)}` : ""}. ${b} scored ${ten(now.score)}${rise}.`;
  return `${a} still scored ${ten(left.score)}, but ${b} came in higher at ${ten(now.score)}${rise}.`;
}

/** The next entry of the log. `seen` is how the new look scored each earlier pick's own spot. */
export function nextScan(
  prev: Scan | null,
  now: { at: string; spc?: string; picks: ScanPick[] },
  seen: (Air | null)[] = [],
): Scan {
  const base = { ...now, moves: [] as ScanMove[] };
  if (!prev?.picks.length) return base;
  const pairs = pairUp(prev.picks, now.picks);
  base.moves = now.picks.map((p, i) => {
    const from = pairs[i];
    const old = prev.picks[from];
    const mi = Math.round(gap(old, p));
    const moved = mi > MOVED_MI;
    const left = moved ? (seen[from] ?? null) : null;
    return {
      from,
      mi,
      dir: mi ? heading(old, p) : "",
      moved,
      left,
      why: moved ? whyMoved(old, left, p, now.picks[0]) : "",
    };
  });
  return base;
}

/** Did this look send the chaser somewhere new? */
export const isRetarget = (s: Scan) => s.moves.some((m) => m.moved);
/** Same places, other way round. */
export const isSwap = (s: Scan) =>
  !isRetarget(s) && s.moves.length === 2 && s.moves[0].from === 1;

/**
 * The day's log. Days from before the log keep what was saved then: the first targets and the
 * last ones (two looks), or the one look they had.
 */
export function scansOf(
  d: Pick<ChaseDay, "generated" | "targets" | "earlier"> & { scans?: Scan[] },
): Scan[] {
  if (d.scans?.length) return d.scans;
  const last = { at: d.generated, picks: (d.targets ?? []).map(pickOf) };
  const first = d.earlier?.targets?.length
    ? nextScan(null, {
        at: d.earlier.generated,
        picks: d.earlier.targets.map(pickOf),
      })
    : null;
  return first ? [first, nextScan(first, last)] : [nextScan(null, last)];
}

export const retargetsOf = (scans: Scan[]) => scans.filter(isRetarget);

/** One place a target stood, from the look that put it there until the next one. */
export type Leg = {
  /** Which look, and which of its picks. */
  look: number;
  pick: number;
  place: string;
  lat: number;
  lon: number;
  peak: string;
  /** ms; the first leg has always been there and the last one never ends. */
  from: number;
  to: number;
};

/**
 * Each of the day's final targets followed back through the log. A target answers for the storms
 * near where it stood when they came: a report from before the outlook moved there is no hit, and
 * one at the old spot while it was still the target is.
 */
export function pathsOf(
  log: {
    at: string;
    picks: { place: string; lat: number; lon: number; peak: string }[];
    moves: { from: number }[];
  }[],
): Leg[][] {
  const last = log.length - 1;
  return (log[last]?.picks ?? []).slice(0, 2).map((_, k) => {
    const out: Leg[] = [];
    let j = k;
    for (let i = last; i >= 0; i--) {
      const p = log[i].picks[j];
      if (!p) break;
      out.unshift({
        look: i,
        pick: j,
        place: p.place,
        lat: p.lat,
        lon: p.lon,
        peak: p.peak,
        from: i ? Date.parse(log[i].at) : -Infinity,
        to: i < last ? Date.parse(log[i + 1].at) : Infinity,
      });
      j = log[i].moves[j]?.from ?? j;
    }
    return out;
  });
}

/** Where a target stood at a moment (its last place when nobody knows when that was). */
export const stoodAt = <L extends { from: number; to: number }>(
  path: L[],
  ms: number,
): L | null =>
  Number.isFinite(ms)
    ? (path.find((l) => ms >= l.from && ms < l.to) ?? null)
    : (path[path.length - 1] ?? null);

export const clockCT = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/Chicago",
  });

/** The day's moves in one phrase: "Retargeted twice (11:06 AM and 2:10 PM CT)", or "". */
export function movesPhrase(log: Scan[]): string {
  const re = retargetsOf(log);
  if (!re.length) return "";
  if (re.length > 1) {
    const at = re.map((x) => clockCT(x.at));
    const count = re.length === 2 ? "twice" : `${re.length} times`;
    return `Retargeted ${count} (${at.slice(0, -1).join(", ")} and ${at.at(-1)} CT)`;
  }
  const i = log.indexOf(re[0]);
  const hops = re[0].moves.flatMap((m, k) =>
    m.moved
      ? [
          `${shortPlace(log[i - 1].picks[m.from].place)} to ${shortPlace(re[0].picks[k].place)}`,
        ]
      : [],
  );
  return `Retargeted at ${clockCT(re[0].at)} CT (${hops.join("; ")})`;
}

/* ───────────────────────────── when to look again ───────────────────────────── */

const MIN = 60_000;
type Looked = Pick<ChaseDay, "generated" | "quiet"> & {
  targets: Pick<Target, "sunset">[];
};

/**
 * Should a scheduled look run now? Never twice in a row, never so late that nobody could drive
 * there in the light (a late look only sees storms that already happened), and on a day with no
 * severe risk only once, late in the morning.
 */
export function lookDue(
  d:
    | (Pick<ChaseDay, "generated" | "quiet"> & {
        targets: Pick<Target, "sunset">[];
      })
    | null,
  now: number,
  risk: boolean,
): { go: boolean; why: string } {
  if (!d) return { go: true, why: "First look of the day" };
  const last = Date.parse(d.generated);
  if (now - last < 45 * MIN) return { go: false, why: "Looked just now" };
  const dark = Math.max(
    ...d.targets.map((t) => (t.sunset ? Date.parse(t.sunset) : 0)),
    0,
  );
  if (dark && now > dark - 90 * MIN)
    return { go: false, why: "Too close to sunset to send anyone elsewhere" };
  if (d.quiet && !risk && new Date(last).getUTCHours() >= 15)
    return { go: false, why: "A quiet day, already looked at twice" };
  return { go: true, why: "Time for another look" };
}

/** The day's scheduled looks (UTC), as the `chase-scan` database job runs them. */
export const LOOKS = ["14:10", "17:10", "20:10", "22:10"];

/** When the next look at this day is due (ISO), or null when there won't be another. */
export function nextLook(
  d: Looked & { day: string },
  now: number,
): string | null {
  for (const t of LOOKS) {
    const iso = `${d.day}T${t}:00Z`;
    if (Date.parse(iso) > now && lookDue(d, Date.parse(iso), !d.quiet).go)
      return iso;
  }
  return null;
}
