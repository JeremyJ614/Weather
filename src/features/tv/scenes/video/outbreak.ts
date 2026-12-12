import { MONTHS, type Season, type Trk } from "./season";

/**
 * The outbreak day for the Outbreak Track Draw-On video (Z2 04): the year's busiest tornado day,
 * each track as a polyline that can be drawn on part by part, and the day's tally. Pure, so the
 * scene only draws.
 */
export type Pt = [number, number];

/** A track's `d` ("M x y L x y ...", Albers units) as its polylines. */
export function polysOf(d: string): Pt[][] {
  const out: Pt[][] = [];
  for (const part of d.split("M")) {
    const n = part.match(/-?\d*\.?\d+/g);
    if (!n || n.length < 4) continue;
    const pts: Pt[] = [];
    for (let i = 0; i + 1 < n.length; i += 2) pts.push([+n[i], +n[i + 1]]);
    out.push(pts);
  }
  return out;
}

const dist = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);
export const polyLen = (p: Pt[]) =>
  p.reduce((s, q, i) => (i ? s + dist(p[i - 1], q) : 0), 0);

/** The first `k` (0 to 1) of a polyline's length, its last point cut to fit. */
export function partOf(p: Pt[], k: number): Pt[] {
  if (k >= 1 || p.length < 2) return p;
  let left = Math.max(0, k) * polyLen(p);
  const out: Pt[] = [p[0]];
  for (let i = 1; i < p.length; i++) {
    const seg = dist(p[i - 1], p[i]);
    if (seg >= left) {
      const t = seg ? left / seg : 0;
      out.push([
        p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t,
        p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t,
      ]);
      return out;
    }
    left -= seg;
    out.push(p[i]);
  }
  return out;
}

export type Piece = Trk & {
  polys: Pt[][];
  /** Where the track starts and ends, for the camera and the order they land in. */
  a: Pt;
  b: Pt;
};

export type Outbreak = {
  /** First and last day of the year (0 for January 1) the outbreak covers. */
  day: number;
  last: number;
  tracks: Piece[];
  total: number;
  /** Tornadoes by strength, EF0 (and unrated) through EF5. */
  byLvl: number[];
  deaths: number;
  hurt: number;
  strongest: Piece;
  longest: Piece;
  /** The states it touched, most tornadoes first. */
  states: { st: string; n: number }[];
};

export function outbreakOf(
  season: Season,
  /** A run of days to show instead of the year's busiest day. */
  win?: { from: number; to: number },
): Outbreak | null {
  if (!season.tracks.length) return null;
  const day = win
    ? win.from
    : season.busiest.n >= 2
      ? season.busiest.day
      : (season.strongest ?? season.tracks[0]).day;
  const last = win ? win.to : day;
  const tracks: Piece[] = season.tracks
    .filter((t) => t.day >= day && t.day <= last)
    .map((t) => {
      const polys = polysOf(t.d);
      const first = polys[0]?.[0] ?? [t.x, t.y];
      const lastPoly = polys[polys.length - 1];
      return {
        ...t,
        polys,
        a: first,
        b: lastPoly?.[lastPoly.length - 1] ?? first,
      };
    })
    .filter((t) => t.polys.length);
  if (!tracks.length) return null;
  const byLvl = [0, 0, 0, 0, 0, 0];
  const states = new Map<string, number>();
  let deaths = 0;
  let hurt = 0;
  let strongest = tracks[0];
  let longest = tracks[0];
  for (const t of tracks) {
    byLvl[Math.min(5, t.lvl)]++;
    deaths += t.deaths;
    hurt += t.hurt;
    if (t.st) states.set(t.st, (states.get(t.st) ?? 0) + 1);
    if (
      t.lvl > strongest.lvl ||
      (t.lvl === strongest.lvl && t.deaths > strongest.deaths)
    )
      strongest = t;
    if (t.miles > longest.miles) longest = t;
  }
  return {
    day,
    last,
    tracks,
    total: tracks.length,
    byLvl,
    deaths,
    hurt,
    strongest,
    longest,
    states: [...states]
      .map(([st, n]) => ({ st, n }))
      .sort((a, b) => b.n - a.n || a.st.localeCompare(b.st)),
  };
}

/**
 * When each track starts drawing, in clip seconds: day by day, and west to east within a day (an
 * outbreak sweeps that way), spread across `t0` to `t1`; and how long it takes (a longer track takes longer).
 */
export function schedule(tracks: Piece[], t0: number, t1: number) {
  const order = tracks
    .map((t, i) => ({ i, d: t.day, x: t.a[0] }))
    .sort((p, q) => p.d - q.d || p.x - q.x || p.i - q.i);
  const n = order.length;
  const at = new Array<number>(n);
  order.forEach((o, rank) => {
    at[o.i] = n < 2 ? t0 : t0 + (t1 - t0) * (rank / (n - 1));
  });
  const dur = tracks.map((t) => Math.min(2.4, 0.7 + t.miles * 0.02));
  return { at, dur };
}

const DAY_MS = 86_400_000;

/** The two Super Outbreaks the video can show, as SPC's database dates them. */
export const SUPER = {
  super74: {
    year: 1974,
    from: "04-03",
    to: "04-04",
    name: "1974 Super Outbreak",
  },
  super11: {
    year: 2011,
    from: "04-25",
    to: "04-28",
    name: "2011 Super Outbreak",
  },
} as const;
export type SuperKey = keyof typeof SUPER;
export const superOf = (v: unknown) =>
  typeof v === "string" && Object.hasOwn(SUPER, v)
    ? SUPER[v as SuperKey]
    : null;

/** Day of the year (0 for January 1) of an "MM-DD" date. */
export const dayOfYear = (year: number, md: string) =>
  Math.round(
    (Date.parse(`${year}-${md}T00:00:00Z`) - Date.UTC(year, 0, 1)) / DAY_MS,
  );

/** "APR 27", or "APR 25 TO 28" for a run of days (and "MAR 31 TO APR 2" across a month). */
export function spanLabel(year: number, from: number, to: number) {
  const at = (d: number) => new Date(Date.UTC(year, 0, 1) + d * DAY_MS);
  const a = at(from);
  const b = at(to);
  if (from === to) return `${MONTHS[a.getUTCMonth()]} ${a.getUTCDate()}`;
  return a.getUTCMonth() === b.getUTCMonth()
    ? `${MONTHS[a.getUTCMonth()]} ${a.getUTCDate()} TO ${b.getUTCDate()}`
    : `${MONTHS[a.getUTCMonth()]} ${a.getUTCDate()} TO ${MONTHS[b.getUTCMonth()]} ${b.getUTCDate()}`;
}

/** Tornadoes were rated on the Fujita scale before February 2007, the Enhanced Fujita scale since. */
export const scaleOf = (year: number) => (year < 2007 ? "F" : "EF");
