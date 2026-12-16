/**
 * The beat sheets of the redesigned Social Corner videos (owner, 2026-12-15): when each part of
 * the story starts, so the scene, the clip length in Social Corner and the tests agree. Pure.
 */

export const PACE = {
  slowest: 2,
  slower: 1.6,
  slow: 1.25,
  normal: 1,
  fast: 0.8,
} as const;
export type Pace = keyof typeof PACE;
export const asPace = (v: unknown): Pace =>
  typeof v === "string" && v in PACE ? (v as Pace) : "normal";

const round = (n: number) => Math.round(n * 10) / 10;

/* ---------- Lightning Leaderboard */

export type BoardPick = "both" | "states" | "counties";
export const asBoard = (v: unknown): BoardPick =>
  v === "states" || v === "counties" ? v : "both";
export const asTop = (v: unknown) => {
  const n = Number(v);
  return n === 3 || n === 10 ? n : 5;
};

export type Countdown = {
  from: number;
  step: number;
  lead: number;
  end: number;
};
export type LightningBeats = {
  /** The hours replay over the whole country. */
  replay: number;
  /** The camera pushes in on the storms. */
  push: number;
  states: Countdown | null;
  counties: Countdown | null;
  /** The most intense spot. */
  finale: number;
  total: number;
};

export function lightningBeats(
  top: number,
  board: BoardPick,
  pace: Pace,
): LightningBeats {
  const k = PACE[pace];
  let t = 0;
  const replay = t;
  t += 3.4 * k;
  const push = t;
  t += 1 * k;
  const run = (on: boolean): Countdown | null => {
    if (!on) return null;
    const from = t;
    const step = 1.05 * k;
    const lead = from + (top - 1) * step;
    t = lead + 2.2 * k;
    const out = { from, step, lead, end: t };
    t += 0.4 * k;
    return out;
  };
  const states = run(board !== "counties");
  const counties = run(board !== "states");
  const finale = t;
  t += 4 * k;
  return { replay, push, states, counties, finale, total: round(t) };
}

export const lightningClip = (top: unknown, board: unknown, pace: unknown) =>
  lightningBeats(asTop(top), asBoard(board), asPace(pace)).total;

/** When the row of `rank` (1 is the leader) lands in a countdown: tenth place first. */
export const rowAt = (c: Countdown, rank: number, top: number) =>
  rank === 1 ? c.lead : c.from + (top - rank) * c.step;

/* ---------- Tale of Two Cities */

export type CityRound = "now" | "high" | "low" | "dew" | "gust";
export const ROUNDS: { id: CityRound; label: string }[] = [
  { id: "now", label: "Right now" },
  { id: "high", label: "Today's high" },
  { id: "low", label: "Today's low" },
  { id: "dew", label: "Dew point" },
  { id: "gust", label: "Wind gust" },
];

export type CityBeats = {
  intro: number;
  /** The two cities fly in on the map and the line between them draws. */
  map: number;
  /** The big face off: both temperatures and the gap. */
  face: number;
  /** One start per round of the tale of the tape. */
  rounds: number[];
  verdict: number;
  total: number;
};

export function cityBeats(rounds: number, pace: Pace): CityBeats {
  const k = PACE[pace];
  let t = 0;
  const intro = t;
  t += 1.0 * k;
  const map = t;
  t += 3.6 * k;
  const face = t;
  t += 4.2 * k;
  const rs: number[] = [];
  for (let i = 0; i < rounds; i++) {
    rs.push(t);
    t += 1.5 * k;
  }
  const verdict = t;
  t += (rounds ? 3.6 : 2.8) * k;
  return { intro, map, face, rounds: rs, verdict, total: round(t) };
}

export const asRounds = (v: unknown) => (v === "off" ? 0 : ROUNDS.length);
export const cityClip = (rounds: unknown, pace: unknown) =>
  cityBeats(asRounds(rounds), asPace(pace)).total;

/* ---------- Hurricane Season ACE Race */

export type AceBeats = {
  /** The season's days race from June 1 to the end (or today). */
  race: number;
  raceEnd: number;
  /** The leaderboard settles and this season's place is called. */
  podium: number;
  /** This season's biggest storms. */
  storms: number;
  total: number;
};

export function aceBeats(pace: Pace, storms: boolean): AceBeats {
  const k = PACE[pace];
  const race = 1.2 * k;
  const raceEnd = race + 11 * k;
  const podium = raceEnd + 0.4 * k;
  const st = podium + 3.4 * k;
  const total = storms ? st + 4.2 * k : st;
  return { race, raceEnd, podium, storms: st, total: round(total) };
}

/** The finished seasons in `ace-history.json` (a test keeps the two in step), newest first. */
export const ACE_YEARS = Array.from(
  { length: 2025 - 2004 + 1 },
  (_, i) => 2025 - i,
);

export const aceClip = (pace: unknown, storms: unknown) =>
  aceBeats(asPace(pace), storms !== "off").total;

/* ---------- Warming Stripes Story */

export type StripeBeats = {
  /** The stripes fill year by year. */
  fill: number;
  fillEnd: number;
  /** The coolest and warmest years are called out. */
  marks: number;
  /** Decade by decade: each decade's average as a bar. */
  decades: number;
  /** The pull back to the grid of cities. */
  grid: number;
  total: number;
};

export function stripeBeats(pace: Pace, grid: boolean): StripeBeats {
  const k = PACE[pace];
  const fill = 1 * k;
  const fillEnd = fill + 6.4 * k;
  const marks = fillEnd + 0.3 * k;
  const decades = marks + 3.4 * k;
  const g = decades + 4.4 * k;
  const total = grid ? g + 5 * k : g;
  return { fill, fillEnd, marks, decades, grid: g, total: round(total) };
}

export const stripeClip = (pace: unknown, grid: unknown) =>
  stripeBeats(asPace(pace), grid !== "off").total;

/* ---------- Rain and Snow, Last 7 Days */

export type WeekKind = "rain" | "snow";
/** Which weeks a 7 day video plays: rain, snow, or both (rain first). */
export const asWeek = (v: unknown): WeekKind[] =>
  v === "snow" ? ["snow"] : v === "both" ? ["rain", "snow"] : ["rain"];

export type WeekBeats = {
  /** Each kind's part: the map and legend come in, the week builds day by day, the top spot is
   * ringed, the top five are called. */
  intro: number;
  build: number;
  peak: number;
  list: number;
  per: number;
  /** The end card, after every kind's part. */
  end: number;
  total: number;
};

export function weekBeats(kinds: number, pace: Pace): WeekBeats {
  const k = PACE[pace];
  const intro = 1 * k;
  const build = 6.4 * k;
  const peak = 2.6 * k;
  const list = 3.4 * k;
  const per = intro + build + peak + list;
  const end = Math.max(1, kinds) * per;
  return { intro, build, peak, list, per, end, total: round(end + 2.6 * k) };
}

export const weekClip = (kind: unknown, pace: unknown) =>
  weekBeats(asWeek(kind).length, asPace(pace)).total;

/** Which part of a 7 day video `t` is in: kind `i` and the time into it, or the end card (-1). */
export function weekPart(t: number, B: WeekBeats, kinds: number) {
  if (t >= B.end) return { i: -1, lt: t - B.end };
  const i = Math.min(Math.max(1, kinds) - 1, Math.floor(t / B.per));
  return { i, lt: t - i * B.per };
}

/* ---------- Sounding explained (N2) */

export type SoundBeats = {
  intro: Beat;
  screens: Beat;
  skew: Beat;
  /** Each Skew-T stop (fuel, cap, cloud base, freezing, moisture). */
  stops: Beat[];
  hodo: Beat;
  mode: Beat;
  read: Beat;
  end: Beat;
  total: number;
};
type Beat = { at: number; len: number };

export function soundBeats(pace: Pace): SoundBeats {
  const k = PACE[pace];
  let t = 0;
  const next = (len: number): Beat => {
    const b = { at: round(t), len: round(len * k) };
    t += len * k;
    return b;
  };
  const intro = next(3.2);
  const screens = next(3.4);
  const skewAt = t;
  next(0.5);
  const stops = Array.from({ length: 5 }, () => next(2.3));
  const skew = { at: round(skewAt), len: round(t - skewAt) };
  const hodo = next(5.4);
  const mode = next(3.6);
  const read = next(5.6);
  const end = next(2.2);
  return {
    intro,
    screens,
    skew,
    stops,
    hodo,
    mode,
    read,
    end,
    total: round(t),
  };
}

export const soundClip = (pace: unknown) => soundBeats(asPace(pace)).total;

/* ---------- Sounding Morph (W4-26) */

export type MorphBeats = {
  intro: Beat;
  morph: Beat;
  verdict: Beat;
  end: Beat;
  total: number;
};
export function morphBeats(pace: Pace): MorphBeats {
  const k = PACE[pace];
  let t = 0;
  const next = (len: number): Beat => {
    const b = { at: round(t), len: round(len * k) };
    t += len * k;
    return b;
  };
  const intro = next(2.8);
  const morph = next(15);
  const verdict = next(5.4);
  const end = next(2.4);
  return { intro, morph, verdict, end, total: round(t) };
}
export const morphClip = (pace: unknown) =>
  Math.ceil(morphBeats(asPace(pace)).total + 1);

/* ---------- Tornado Alley Through the Year (W4-30) */

export type AlleyBeats = {
  intro: Beat;
  year: Beat;
  here: Beat;
  end: Beat;
  total: number;
};
export function alleyBeats(pace: Pace): AlleyBeats {
  const k = PACE[pace];
  let t = 0;
  const next = (len: number): Beat => {
    const b = { at: round(t), len: round(len * k) };
    t += len * k;
    return b;
  };
  const intro = next(2.4);
  const year = next(19);
  const here = next(5);
  const end = next(2.4);
  return { intro, year, here, end, total: round(t) };
}
export const alleyClip = (pace: unknown) =>
  Math.ceil(alleyBeats(asPace(pace)).total + 1);

/* ---------- SSWX Probability vs SPC (W2-26) */

export type MlBeats = {
  intro: Beat;
  views: Beat[];
  drivers: Beat;
  score: Beat | null;
  end: Beat;
  total: number;
};
const ML_CAT = ["cat"] as const;
const ML_ALL = ["cat", "torn", "hail", "wind"] as const;
/** Which maps the clip walks through: day 3 has only SPC's categorical outlook. */
export const mlViews = (maps: unknown, day: unknown) =>
  maps === "cat" || Number(day) === 3 ? ML_CAT : ML_ALL;
export function mlBeats(pace: Pace, views: number, score: boolean): MlBeats {
  const k = PACE[pace];
  let t = 0;
  const next = (len: number): Beat => {
    const b = { at: round(t), len: round(len * k) };
    t += len * k;
    return b;
  };
  const intro = next(2.8);
  const v = Array.from({ length: views }, () => next(views > 1 ? 4.4 : 7));
  const drivers = next(5.4);
  const sc = score ? next(5.4) : null;
  const end = next(2.8);
  return { intro, views: v, drivers, score: sc, end, total: round(t) };
}
export const mlClip = (o: Record<string, unknown>) =>
  Math.ceil(
    mlBeats(asPace(o.speed), mlViews(o.maps, o.day).length, o.score !== "off")
      .total + 1,
  );
