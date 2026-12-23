import { miles, type Fix, type Meet } from "@/lib/chasereplay/core";
import { prepareChase } from "@/features/replay/core/prepare";
import {
  EF_ORDER,
  tornadoPositionAt,
  type Approach,
  type PreparedTornado,
} from "@/features/replay/core/chase";
import { brake, pickBeats, type Beat, type Peaks } from "./beats";

/**
 * Storm Chase Replay (W15), how a whole day becomes a short film: which moment of the chase each
 * second of the video shows, and where the car, the nearest tornado and the camera's eye are
 * then. Pure, so the timing is tested without a map, and every frame of a file is the same as
 * the preview's.
 */
export type FilmTorn = {
  name: string;
  ef: string;
  /** Seconds since T0. */
  start: number;
  end: number;
  /** [lon, lat] along the surveyed path. */
  coords: [number, number][];
  widthYd?: number;
  maxwind?: number;
  widths?: number[];
  times?: number[];
};

export type FilmChase = {
  title: string;
  day: string;
  tz: string;
  T0: number;
  miles: number;
  tornadoes: number;
  strongest: string | null;
  track: Fix[];
  torn: FilmTorn[];
  meets: Meet[];
};

/** Samples a second of film. */
export const HZ = 30;
/** Miles inside which a tornado counts as near. */
const NEAR_MI = 45;

export type StoryOpts = {
  /** Length of the whole film, seconds. */
  secs: number;
  /** 0 (never slows) to 4 (nearly all of it spent beside the tornadoes). */
  slow: number;
  part: "all" | "storm";
  /** Longest the opening may run, seconds (3 when left out). */
  open?: number;
  /** Time all but stops where a tornado touches down and where it is at its strongest. */
  beats?: boolean;
  /** When the radar measured each tornado at its strongest (chase seconds; null: it never saw it). */
  peaks?: Peaks;
};

export type Film = {
  chase: FilmChase;
  torn: PreparedTornado[];
  approaches: Approach[];
  secs: number;
  /** Seconds of the opening and closing pictures. */
  lead: number;
  tail: number;
  /** Chase seconds the film covers, and the storm part of the day inside them. */
  from: number;
  to: number;
  storm: [number, number];
  /** The day's best moment (chase seconds): its closest strong tornado. */
  peak: number;
  /** Where time all but stops, and whether the radar has had its say on every one of them. */
  beats: Beat[];
  timed: boolean;
  /* One value a sample. */
  n: number;
  time: Float64Array;
  lat: Float64Array;
  lon: Float64Array;
  mph: Float32Array;
  /** Degrees clockwise from north, unwrapped (it runs past 360 instead of jumping). */
  head: Float32Array;
  /** Share of the day's miles driven so far, 0 to 1. */
  gone: Float32Array;
  /** The tornado nearest the car now (index into `torn`, -1 none), miles to it, and 0 to 1 closeness. */
  foe: Int16Array;
  dist: Float32Array;
  near: Float32Array;
};

export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a || 1e-9));
  return t * t * (3 - 2 * t);
};
const D2R = Math.PI / 180;

/** Miles between two places given as latitude, longitude. */
export const mi = (la: number, lo: number, lb: number, lp: number) =>
  miles([la, lo], [lb, lp]);

/** A zero-phase Gaussian blur (`s` samples wide), so nothing it smooths falls behind. */
export function blur<T extends Float32Array | Float64Array>(
  a: T,
  s: number,
): T {
  if (s < 0.4 || a.length < 3) return a;
  // Three box passes stand in for the bell curve: the same shape at a fixed cost.
  const r = Math.max(1, Math.round(Math.sqrt((12 * s * s) / 3 + 1) / 2 - 0.5));
  let src = a;
  const n = a.length;
  for (let pass = 0; pass < 3; pass++) {
    const out = new (a.constructor as { new (n: number): T })(n);
    let sum = 0;
    for (let i = -r; i <= r; i++) sum += src[Math.min(n - 1, Math.max(0, i))];
    for (let i = 0; i < n; i++) {
      out[i] = sum / (2 * r + 1);
      sum += src[Math.min(n - 1, i + r + 1)] - src[Math.max(0, i - r)];
    }
    src = out;
  }
  return src;
}

/** The car's place on a track at a moment, in a straight line between fixes. */
export function posAt(track: Fix[], t: number): [number, number] {
  const n = track.length;
  if (t <= track[0][0]) return [track[0][1], track[0][2]];
  if (t >= track[n - 1][0]) return [track[n - 1][1], track[n - 1][2]];
  let a = 0;
  let b = n - 1;
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (track[m][0] <= t) a = m;
    else b = m;
  }
  const f = (t - track[a][0]) / (track[b][0] - track[a][0] || 1);
  return [lerp(track[a][1], track[b][1], f), lerp(track[a][2], track[b][2], f)];
}

/** A survey whose clock makes no sense (it ends a day later) is given its path at 35 mph instead. */
/** A survey's file name for a tornado ("BrownsburgTor", "Starke, IN Tornado #1") as a place. */
export const placeName = (s: string) =>
  s
    .trim()
    .replace(/_/g, " - ")
    .replace(/\s+EF[0-5U]$/, "")
    .replace(/[\s,]*(?:#\d{1,2}|(?<=[a-z\s])\d)$/, "")
    .replace(/(?:[\s,]+|(?<=[a-z]))Tor(?:nado)?$/, "")
    .replace(/([a-z]{3})([A-Z][a-z])/g, "$1 $2")
    .replace(/ Co$/, " County")
    .replace(/\s+-\s+/g, " – ") || s;

function saneTorn(t: FilmTorn): FilmTorn {
  const life = t.end - t.start;
  if (life > 0 && life <= 3.5 * 3600) return t;
  let len = 0;
  for (let i = 1; i < t.coords.length; i++)
    len += mi(
      t.coords[i - 1][1],
      t.coords[i - 1][0],
      t.coords[i][1],
      t.coords[i][0],
    );
  return {
    ...t,
    times: undefined,
    end: t.start + Math.max(120, (len / 35) * 3600),
  };
}

/** 0 (45 miles off or more) to 1 (a mile and a half or less), even steps for each halving. */
export const closeness = (d: number) =>
  clamp01(1 - Math.log(Math.max(d, 1.5) / 1.5) / Math.log(NEAR_MI / 1.5));

/**
 * The tornado nearest to a place among those on the ground at a moment. One about to touch down,
 * or just gone, counts as up to three times as far, so the one that is there is the one named.
 */
export function foeAt(
  torn: PreparedTornado[],
  lat: number,
  lon: number,
  t: number,
  before = 240,
  after = 120,
): { i: number; mi: number; at: [number, number] } | null {
  let best: { i: number; mi: number; at: [number, number] } | null = null;
  let rank = Infinity;
  for (let i = 0; i < torn.length; i++) {
    const w = torn[i];
    if (t < w.start - before || t > w.end + after) continue;
    const at = tornadoPositionAt(w, Math.min(w.end, Math.max(w.start, t)));
    const d = mi(lat, lon, at[0], at[1]);
    const off = Math.max(0, (w.start - t) / before, (t - w.end) / after);
    const r = d * (1 + 2 * off);
    if (r >= rank) continue;
    rank = r;
    best = { i, mi: d, at };
  }
  return best;
}

const SLOW = [0, 3, 8, 16, 32];

export function buildFilm(input: FilmChase, o: StoryOpts): Film | null {
  if (!input.track || input.track.length < 8) return null;
  const chase = {
    ...input,
    torn: (input.torn ?? []).map((t) => ({
      ...saneTorn(t),
      name: placeName(t.name),
    })),
  };
  const track = chase.track;
  const prep = prepareChase({
    title: chase.title,
    tz: chase.tz,
    T0: chase.T0,
    track,
    torn: chase.torn,
  });
  const torn = prep.tornadoes;
  const first = track[0][0];
  const last = track[track.length - 1][0];

  /* The storm part: from 45 minutes before the first tornado within 120 miles of the car to 20
     after the last. A day with none is all drive. */
  let sa = Infinity;
  let sb = -Infinity;
  for (const w of torn) {
    const [la, lo] = posAt(track, (w.start + w.end) / 2);
    const p = tornadoPositionAt(w, (w.start + w.end) / 2);
    if (w.end < first || w.start > last || mi(la, lo, p[0], p[1]) > 120)
      continue;
    sa = Math.min(sa, w.start);
    sb = Math.max(sb, w.end);
  }
  const quiet = !Number.isFinite(sa);
  const storm: [number, number] = quiet
    ? [first, last]
    : [Math.max(first, sa - 2700), Math.min(last, sb + 1200)];
  const from = o.part === "storm" ? storm[0] : first;
  const to = o.part === "storm" ? storm[1] : last;

  /* The best moment: close counts most, then how strong it was. */
  let peak = (storm[0] + storm[1]) / 2;
  let top = -1;
  for (const a of prep.approaches) {
    const w = torn[a.tornadoIndex];
    const s =
      closeness(a.metres / 1609.34) * 4 + ((EF_ORDER[w.ef] ?? -1) + 1) * 0.6;
    if (s > top && a.at >= from && a.at <= to) {
      top = s;
      peak = a.at;
    }
  }

  /* How much film each stretch of the day gets. */
  const DT = 15;
  const m = Math.max(2, Math.ceil((to - from) / DT));
  let w: Float64Array = new Float64Array(m);
  const boost = SLOW[Math.min(4, Math.max(0, Math.round(o.slow)))];
  for (let i = 0; i < m; i++) {
    const t = from + ((i + 0.5) / m) * (to - from);
    const [la, lo] = posAt(track, t);
    const [pa, po] = posAt(track, t - 180);
    const [na, no] = posAt(track, t + 180);
    const inStorm = quiet
      ? 0
      : smooth(storm[0], storm[0] + 1500, t) *
        (1 - smooth(storm[1] - 900, storm[1] + 600, t));
    const f = foeAt(torn, la, lo, t, 300, 180);
    const c = f ? closeness(f.mi) : 0;
    const drive = t > storm[1] ? 0.5 : 1;
    let x = lerp(drive, o.slow > 0 ? 3.2 : 1, inStorm);
    x += boost * Math.pow(c, 1.6);
    // Fuel, food and waiting: a car that has not moved for six minutes with nothing near it.
    if (c < 0.15 && mi(pa, po, na, no) < 0.25) x *= 0.3;
    w[i] = x;
  }
  w = blur(w, 180 / DT);

  const secs = Math.max(6, o.secs);
  const open = o.open ?? 3;
  const lead = Math.min(open, Math.max(1.6, (secs * open) / 30));
  const tail = Math.min(4.4, Math.max(2.2, secs * 0.13));
  const n = Math.round(secs * HZ) + 1;
  const i0 = Math.round(lead * HZ);
  const i1 = n - 1 - Math.round(tail * HZ);
  const span = Math.max(1, i1 - i0);

  /* Film time to chase time: walk the running total of the weights evenly, over `len` samples. */
  const run = new Float64Array(m + 1);
  for (let i = 0; i < m; i++) run[i + 1] = run[i] + w[i];
  const pace = (len: number) => {
    const rate = new Float64Array(len);
    let j = 0;
    let prev = from;
    for (let k = 1; k <= len; k++) {
      const goal = (k / len) * run[m];
      while (j < m - 1 && run[j + 1] < goal) j++;
      const at =
        from +
        ((j + (goal - run[j]) / (run[j + 1] - run[j] || 1)) / m) * (to - from);
      rate[k - 1] = Math.log(Math.max(1e-6, at - prev));
      prev = at;
    }
    // The pace itself changes gently (about half a second), so the day never lurches.
    const eased = blur(rate, 0.32 * HZ);
    let total = 0;
    for (let k = 0; k < len; k++) total += eased[k] = Math.exp(eased[k]);
    const day = new Float64Array(len + 1);
    let t = (day[0] = from);
    for (let k = 0; k < len; k++)
      day[k + 1] = t += (eased[k] / total) * (to - from);
    return day;
  };
  const beats = o.beats
    ? pickBeats(
        torn,
        prep.approaches,
        from,
        to,
        span / HZ,
        o.peaks ?? {},
        chase.title,
      )
    : [];
  const day = beats.length
    ? brake(beats, span, HZ, pace, (a) => blur(a, 0.1 * HZ))
    : pace(span);
  for (const b of beats) b.at += i0 / HZ;
  const time = new Float64Array(n);
  time.fill(from, 0, i0 + 1);
  time.set(day, i0);
  time.fill(to, i1);

  /* Where everything is at each sample. */
  const cum = new Float64Array(track.length);
  for (let i = 1; i < track.length; i++)
    cum[i] =
      cum[i - 1] +
      mi(track[i - 1][1], track[i - 1][2], track[i][1], track[i][2]);
  const whole = cum[cum.length - 1] || 1;
  const out: Film = {
    chase,
    torn,
    approaches: prep.approaches,
    secs,
    lead,
    tail,
    from,
    to,
    storm,
    peak,
    beats,
    timed: beats.every((b) => b.i in (o.peaks ?? {})),
    n,
    time,
    lat: new Float64Array(n),
    lon: new Float64Array(n),
    mph: new Float32Array(n),
    head: new Float32Array(n),
    gone: new Float32Array(n),
    foe: new Int16Array(n).fill(-1),
    dist: new Float32Array(n).fill(Infinity),
    near: new Float32Array(n),
  };
  let fix = 0;
  let heading = 0;
  for (let i = 0; i < n; i++) {
    const at = time[i];
    while (fix < track.length - 2 && track[fix + 1][0] <= at) fix++;
    const a = track[fix];
    const b = track[fix + 1];
    const f = clamp01((at - a[0]) / (b[0] - a[0] || 1));
    out.lat[i] = lerp(a[1], b[1], f);
    out.lon[i] = lerp(a[2], b[2], f);
    out.gone[i] = lerp(cum[fix], cum[fix + 1], f) / whole;
    // Speed over about a minute and a half: single GPS fixes jump.
    const p = posAt(track, at - 45);
    const q = posAt(track, at + 45);
    out.mph[i] = Math.min(95, mi(p[0], p[1], q[0], q[1]) * 40);
    // The way it is driving: over a fifth of a second of film, at least 40 seconds of road.
    const reach = Math.max(
      20,
      (time[Math.min(n - 1, i + 3)] - time[Math.max(0, i - 3)]) / 2,
    );
    const u = posAt(track, at - reach);
    const v = posAt(track, at + reach);
    if (mi(u[0], u[1], v[0], v[1]) > 0.05) {
      const h =
        Math.atan2((v[1] - u[1]) * Math.cos(out.lat[i] * D2R), v[0] - u[0]) /
        D2R;
      heading += ((((h - heading) % 360) + 540) % 360) - 180;
    }
    out.head[i] = heading;
    const foe = foeAt(torn, out.lat[i], out.lon[i], at);
    if (foe) {
      out.foe[i] = foe.i;
      out.dist[i] = foe.mi;
      out.near[i] = closeness(foe.mi);
    }
  }
  out.head = blur(out.head, 3);
  out.near = blur(out.near, 0.3 * HZ);
  return out;
}

/** The sample a second of film falls on. */
export const sampleOf = (f: Film, sec: number) =>
  Math.min(f.n - 1, Math.max(0, sec * HZ));

/** Any of the film's running values between two samples. */
export function read(a: ArrayLike<number>, x: number) {
  const i = Math.min(a.length - 1, Math.floor(x));
  const j = Math.min(a.length - 1, i + 1);
  return a[i] + (a[j] - a[i]) * (x - i);
}

/** The second of film a moment of the chase shows at (its first, where the film holds still). */
export function filmAt(f: Film, t: number) {
  let a = 0;
  let b = f.n - 1;
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (f.time[m] < t) a = m;
    else b = m;
  }
  const k = clamp01((t - f.time[a]) / (f.time[b] - f.time[a] || 1));
  return (a + k) / HZ;
}

export * from "./cues";
export * from "./beats";
