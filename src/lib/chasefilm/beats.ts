import {
  EF_ORDER,
  type Approach,
  type PreparedTornado,
} from "@/features/replay/core/chase";

/**
 * Slow motion for the two moments a tornado is about: touching down, and at its strongest. Time
 * brakes to a crawl for a breath, all of the ground turns to storm-relative velocity, and the day
 * picks up again in reflectivity. The film keeps its length: the drive gives up what these take.
 */
export type Beat = {
  kind: "down" | "peak";
  /** Which tornado (index into the film's). */
  i: number;
  /** The chase second it is about, and how long it holds the film, seconds. */
  t: number;
  secs: number;
  /** The second of the film in its middle. */
  at: number;
};

/** When each tornado was at its strongest, by the radar (null: no scan saw it on the ground). */
export type Peaks = Record<number, number | null>;

const DOWN = 1.8;
const PEAK = 3;
/** Time is slowing for this long before the ground turns, and after it has turned back, seconds. */
const LEAN = 0.25;
/** Reflectivity is back for at least this long between two of them, seconds. */
const GAP = 1.1;
/** The most of the drive they may take together. */
const SHARE = 0.45;
/** Chase seconds a second of film holds in the middle of one. */
const CRAWL = 6;
/** The ground turns, and turns back, in this many seconds. */
const TURN = 0.42;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a || 1e-9)));
  return t * t * (3 - 2 * t);
};

/** When a survey says a tornado was at its widest, where it measured that along the path. */
export function widestAt(w: PreparedTornado): number | null {
  const v = w.widths;
  if (!v || v.length < 3 || v.length !== w.coords.length) return null;
  const top = Math.max(...v);
  if (!(top > 0) || Math.min(...v) > top * 0.9) return null;
  // The middle of a stretch as wide as each other.
  const all = v.flatMap((x, i) => (x >= top * 0.999 ? [i] : []));
  const j = all[all.length >> 1];
  return (
    w.times?.[j] ?? w.start + (w.cum[j] / (w.lengthM || 1)) * (w.end - w.start)
  );
}

/**
 * The moments a film slows down for: its closest and strongest tornadoes, as many as `room`
 * (seconds of film for the drive) has time for, one at the least. The one the day is named after
 * comes first. `peaks` says when each was at its strongest, where the radar measured it.
 */
export function pickBeats(
  torn: PreparedTornado[],
  approaches: Approach[],
  from: number,
  to: number,
  room: number,
  peaks: Peaks = {},
  title = "",
): Beat[] {
  const all = torn
    .map((w, i) => ({
      w,
      i,
      m: approaches.find((a) => a.tornadoIndex === i)?.metres ?? Infinity,
    }))
    .filter(
      ({ w, m }) => m < 185_000 && w.end > from + 30 && w.start < to - 30,
    );
  const ef = (w: PreparedTornado) => EF_ORDER[w.ef] ?? -1;
  const plain = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z]+/g, " ")
      .trim();
  const named = (w: PreparedTornado) =>
    plain(w.name).length > 3 && plain(title).includes(plain(w.name));
  const rank = (x: (typeof all)[number]) =>
    x.m / 1609 - ef(x.w) * 2.5 - (named(x.w) ? 500 : 0);
  let list = all.filter((x) => x.m < 72_000).sort((a, b) => rank(a) - rank(b));
  // None came near: the strongest of the day.
  if (!list.length)
    list = all.sort((a, b) => ef(b.w) - ef(a.w) || a.m - b.m).slice(0, 1);
  const budget = room * SHARE;
  const k = Math.min(1, (budget - 4 * LEAN) / (DOWN + PEAK));
  const out: Beat[] = [];
  let used = 0;
  for (const { w, i } of list) {
    const life = w.end - w.start;
    const top = peaks[i] ?? widestAt(w) ?? w.start + life / 2;
    const two: Beat[] = [
      { kind: "down", i, t: w.start + 3, secs: DOWN * k, at: 0 },
      {
        kind: "peak",
        i,
        t: Math.min(
          w.end - Math.min(8, life * 0.1),
          Math.max(w.start + Math.min(28, life * 0.6), top),
        ),
        secs: PEAK * k,
        at: 0,
      },
    ];
    const mine = two.filter((b) => b.t > from + 5 && b.t < to - 5);
    const cost = mine.reduce((s, b) => s + b.secs + 2 * LEAN, 0);
    if (out.length && used + cost > budget) break;
    // Two tornadoes at the same moment: the first one has it.
    if (mine.some((b) => out.some((o) => Math.abs(o.t - b.t) < 90))) continue;
    out.push(...mine);
    used += cost;
  }
  return out.sort((a, b) => a.t - b.t);
}

/** The sample of a rising list a value falls on, with the fraction. */
function where(a: Float64Array, t: number) {
  let lo = 0;
  let hi = a.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (a[m] < t) lo = m;
    else hi = m;
  }
  const k = (t - a[lo]) / (a[hi] - a[lo] || 1);
  return lo + Math.min(1, Math.max(0, k));
}

/**
 * The day's clock with the beats in it: chase seconds at each of `span + 1` samples. `pace(n)` is
 * the day without them on `n + 1` samples, and `soften` rounds a list of paces off. Fills in the
 * film second each beat is at (from the drive's start).
 */
export function brake(
  beats: Beat[],
  span: number,
  hz: number,
  pace: (n: number) => Float64Array,
  soften: (a: Float64Array) => Float64Array,
): Float64Array {
  const total = span / hz;
  const [from, to] = [pace(2)[0], pace(2)[2]];
  // Time falls to a crawl and rises again along one smooth curve: no start or end to see.
  const step = beats.map((b) => {
    const hold = b.secs + 2 * LEAN;
    const g = (CRAWL * hold) / Math.PI;
    const lo = Math.atan((from - b.t) / g);
    const hi = Math.atan((to - b.t) / g);
    return (t: number) =>
      (hold * (Math.atan((t - b.t) / g) - lo)) / (hi - lo || 1);
  });
  const held = beats.reduce((s, b) => s + b.secs + 2 * LEAN, 0);
  const gaps = beats.slice(1).map(() => 0);
  let base = pace(span);
  /** The second of the film a moment of the day is at. */
  const film = (t: number) => {
    let s = where(base, t) / hz;
    for (const f of step) s += f(t);
    gaps.forEach((x, j) => {
      const [a, b] = [beats[j].t, beats[j + 1].t];
      s += x * Math.min(1, Math.max(0, (t - a) / (b - a || 1)));
    });
    return s;
  };
  for (let i = 0; i < 6; i++) {
    const rest = total - held - gaps.reduce((s, x) => s + x, 0);
    base = pace(Math.max(2, Math.round(Math.max(total * 0.3, rest) * hz)));
    // Two of them close together are held apart until the rain has had its turn between them.
    gaps.forEach((x, j) => {
      const [a, b] = [beats[j], beats[j + 1]];
      gaps[j] = Math.max(
        0,
        x + (a.secs + b.secs) / 2 + GAP - (film(b.t) - film(a.t)),
      );
    });
  }
  const whole = film(to);
  const out = new Float64Array(span + 1);
  out[0] = from;
  for (let k = 1; k < span; k++) {
    const goal = (k / span) * whole;
    let lo = out[k - 1];
    let hi = to;
    for (let i = 0; i < 36; i++) {
      const m = (lo + hi) / 2;
      if (film(m) < goal) lo = m;
      else hi = m;
    }
    out[k] = (lo + hi) / 2;
  }
  out[span] = to;
  // The brakes go on over several frames, never between two of them. The slowest moment of each
  // stays right where it was: the stretches between are rounded off and fitted one by one.
  const rate = soften(
    Float64Array.from({ length: span }, (_, k) =>
      Math.log(Math.max(1e-6, out[k + 1] - out[k])),
    ),
  ).map(Math.exp);
  const pins = [0, ...beats.map((b) => Math.round(where(out, b.t))), span];
  for (let j = 1; j < pins.length; j++) {
    const [a, b] = [pins[j - 1], pins[j]];
    if (b <= a) continue;
    let sum = 0;
    for (let k = a; k < b; k++) sum += rate[k];
    const fit = (out[b] - out[a]) / (sum || 1);
    let t = out[a];
    for (let k = a + 1; k < b; k++) out[k] = t += rate[k - 1] * fit;
  }
  for (const b of beats) b.at = where(out, b.t) / hz;
  return out;
}

/** The beat on at a second of the film, and how far the ground has turned to velocity, 0 to 1. */
export function beatAt(
  beats: Beat[],
  sec: number,
): { k: number; beat: Beat } | null {
  for (const beat of beats) {
    const k = Math.min(
      (sec - beat.at + beat.secs / 2) / TURN,
      (beat.at + beat.secs / 2 - sec) / TURN,
    );
    if (k > 0) return { k: Math.min(1, k), beat };
  }
  return null;
}

/** How much the camera gives itself to a beat, 0 to 1: it is there as time slows, and leaves after. */
export function beatPull(
  beats: Beat[],
  sec: number,
): { k: number; i: number } | null {
  let best: { k: number; i: number } | null = null;
  for (const b of beats) {
    const h = b.secs / 2;
    const k =
      smooth(b.at - h - 1.1, b.at - h + 0.25, sec) *
      (1 - smooth(b.at + h - 0.1, b.at + h + 1.2, sec));
    if (k > (best?.k ?? 0)) best = { k, i: b.i };
  }
  return best;
}
