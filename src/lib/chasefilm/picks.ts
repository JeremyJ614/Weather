import type { Film } from "./story";
import { HZ, clamp01, lerp, read, smooth } from "./story";

/**
 * Which radar, and which of its scans, a chase film needs (W15). A chase day holds several
 * hundred scans and a short film can only show a few of them, so the scans are picked evenly in
 * film time: every one there is beside a tornado, one every so often on the drive out.
 */
export type Near = { id: string; km: number };
/** One radar's turn in the film, in chase seconds. `site` has no leading K. */
export type Turn = { site: string; alts: string[]; from: number; to: number };
export type Pick = { site: string; key: string; time: number };

const short = (id: string) => id.replace(/^[KPT](?=[A-Z]{3}$)/, "");

/** The nearest radar through the day, handing over only when another is clearly nearer. */
export function turns(
  film: Film,
  near: (lat: number, lon: number) => Near[],
): Turn[] {
  const out: Turn[] = [];
  const STEP = 300;
  let cur: Turn | null = null;
  // Every five minutes of the chase, at the car (beside a tornado, at the tornado).
  let i = 0;
  for (let t = film.from; ; t = Math.min(film.to, t + STEP)) {
    while (i < film.n - 1 && film.time[i] < t) i++;
    const list = near(film.lat[i], film.lon[i]);
    const best = list[0];
    if (!best) return out;
    const mine: Near | undefined = cur
      ? list.find((x) => short(x.id) === cur!.site)
      : undefined;
    const stay = mine && mine.km < 215 && mine.km < best.km * 1.5 + 40;
    if (!cur || !stay) {
      if (cur) cur.to = t;
      cur = {
        site: short(best.id),
        alts: list.slice(1, 3).map((x) => short(x.id)),
        from: cur ? t : film.from - 900,
        to: film.to + 900,
      };
      out.push(cur);
    }
    if (t >= film.to) break;
  }
  return out;
}

/** The UTC hours (their first second, epoch) a turn needs listed. */
export function hoursOf(t: Turn, T0: number): number[] {
  const out: number[] = [];
  const a = Math.floor((T0 + t.from - 600) / 3600);
  const b = Math.floor((T0 + t.to + 600) / 3600);
  for (let h = a; h <= b; h++) out.push(h * 3600);
  return out;
}

/**
 * The scans to show, in order of time: the one nearest the film's clock `rate` times a second of
 * film. `only` (chase seconds) keeps them to a stretch of the day.
 */
export function pickScans(
  film: Film,
  have: Pick[],
  rate: number,
  only?: [number, number],
): Pick[] {
  if (!have.length) return [];
  const list = have.slice().sort((a, b) => a.time - b.time);
  const T0 = film.chase.T0;
  const got = new Set<number>();
  const take = (t: number) => {
    let a = 0;
    let b = list.length - 1;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (list[m].time <= t) a = m;
      else b = m;
    }
    got.add(Math.abs(list[a].time - t) <= Math.abs(list[b].time - t) ? a : b);
  };
  const step = HZ / Math.max(0.1, rate);
  for (let x = 0; x < film.n; x += step) {
    const t = read(film.time, x);
    if (only && (t < only[0] || t > only[1])) continue;
    take(T0 + t);
  }
  if (!only || (film.to >= only[0] && film.to <= only[1])) take(T0 + film.to);
  // The opening picture is the day's best moment.
  take(T0 + film.peak);
  return [...got].sort((a, b) => a - b).map((i) => list[i]);
}

/** 0, 1/2, 1/4, 3/4, ...: any first part of the list is spread evenly over the whole of it. */
export function spread<T>(a: T[]): T[] {
  const out: T[] = [];
  const seen = new Set<number>();
  for (let step = Math.max(1, a.length); ; step = step / 2) {
    for (let x = 0; x < a.length; x += step) {
      const i = Math.floor(x);
      if (!seen.has(i)) {
        seen.add(i);
        out.push(a[i]);
      }
    }
    if (step <= 1) return out;
  }
}

/** The two scans either side of a moment and how far between them it is. */
export function between<T extends { time: number }>(
  frames: T[],
  t: number,
): { a: T; b: T; k: number } | null {
  const n = frames.length;
  if (!n) return null;
  if (t <= frames[0].time) return { a: frames[0], b: frames[0], k: 0 };
  if (t >= frames[n - 1].time)
    return { a: frames[n - 1], b: frames[n - 1], k: 0 };
  let a = 0;
  let b = n - 1;
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (frames[m].time <= t) a = m;
    else b = m;
  }
  const k = clamp01(
    (t - frames[a].time) / (frames[b].time - frames[a].time || 1),
  );
  return { a: frames[a], b: frames[b], k };
}

/** Storm motion toward the east and north, m/s. */
export type Motion = { e: number; n: number };
export type MotionFix = Motion & { t: number };

/**
 * The storms' own motion at a moment: a surveyed tornado's while one is down within reach, the
 * radar's own estimate otherwise, one easing into the other.
 */
export function motionAt(
  t: number,
  own: (t: number) => { motion: Motion; gap: number } | null,
  fixes: MotionFix[],
): Motion | null {
  let radar: Motion | null = null;
  if (fixes.length) {
    const s = between(
      fixes.map((f) => ({ ...f, time: f.t })),
      t,
    )!;
    radar = { e: lerp(s.a.e, s.b.e, s.k), n: lerp(s.a.n, s.b.n, s.k) };
  }
  const o = own(t);
  if (!o) return radar;
  if (!radar) return o.gap < 5400 ? o.motion : null;
  const k = 1 - smooth(600, 3000, o.gap);
  return {
    e: lerp(radar.e, o.motion.e, k),
    n: lerp(radar.n, o.motion.n, k),
  };
}

/** The most scans one tornado's life is read in: over an hour of it, one every three minutes. */
const LIFE = 26;

/**
 * The scans through the life of each tornado a film slows down for (by its place in the film's
 * list), to find when it was at its strongest. The same ones however long the film is, so every
 * film of a day finds the same moment.
 */
export function lifePicks(film: Film, have: Pick[]): Map<number, Pick[]> {
  const out = new Map<number, Pick[]>();
  const list = have.slice().sort((a, b) => a.time - b.time);
  for (const i of new Set(film.beats.map((b) => b.i))) {
    const w = film.torn[i];
    const mine = list.filter((p) => {
      const t = p.time - film.chase.T0;
      return t >= w.start && t <= w.end;
    });
    const n = Math.min(LIFE, mine.length);
    out.set(
      i,
      Array.from(
        { length: n },
        (_, k) =>
          mine[Math.round((k * (mine.length - 1)) / Math.max(1, n - 1))],
      ),
    );
  }
  return out;
}
