import type {
  VerifyDay,
  VKind,
  VMove,
  VReport,
  VSpot,
  VWarn,
} from "@/lib/chase/verify";
import { NEAR_MI } from "@/lib/chase/verify";
import { heading, shortPlace } from "@/lib/chase/scans";
import { HZ, blur, clamp01, lerp } from "@/lib/chasefilm/story";
import { milesBetween } from "@/lib/warnings/reports";

/**
 * The story both "How Close Was It?" films tell (ZW5): every look the Storm Chasing Outlook took
 * at a day, every time it sent the chaser somewhere else, and then the day itself, with what
 * really happened laid against each spot. One clock runs through all of it: it stands still for
 * each look, races through the quiet hours and slows down where the storms were near a target.
 * Pure: a day and a length go in, a film comes out, and every frame is read off it by its second.
 */
export { HZ };

const MIN = 60_000;
const HOUR = 60 * MIN;

/** The closest report of a kind to a spot. */
export type Hit = {
  /** Which report, and how far and which way it was from the spot. */
  i: number;
  mi: number;
  dir: string;
  r: VReport;
};
export type Spot = VSpot & {
  look: number;
  /** Its rank in that look (0 is Target 1). */
  k: number;
  name: string;
  /** While it was the target: from its look to the next one, ms. */
  from: number;
  until: number;
  /** Of what came while it was: the closest report of any kind, and the closest tornado. */
  hit: Hit | null;
  tor: Hit | null;
  /** What "how close" is measured to: a tornado within a drive of it, else the closest report. */
  to: Hit | null;
};
/** One target's way through the day: where each look had it, ending where the day did. */
export type Lane = {
  /** Its final rank (0 is Target 1). */
  k: number;
  at: Spot[];
  /** What each look did with it (nothing at the first). */
  moves: (VMove | null)[];
  end: Spot;
  /** Where it stood when the storms came closest to it. */
  best: Spot;
  /** Everything that landed inside its ring, wherever that was at the time. */
  held: { tor: number; wind: number; hail: number };
};
export type StepKind = "land" | "move" | "nudge" | "hold";
export type Step = { lane: number; kind: StepKind; a: number; b: number };
export type Part =
  | { id: "open"; a: number; b: number }
  | {
      id: "look";
      a: number;
      b: number;
      look: number;
      /** While the model looks the day over. */
      scan: [number, number];
      steps: Step[];
    }
  | { id: "run"; a: number; b: number; from: number; to: number }
  | { id: "close"; a: number; b: number; lane: number }
  | { id: "paid"; a: number; b: number }
  | { id: "grade"; a: number; b: number }
  | { id: "end"; a: number; b: number };
export type PartId = Part["id"];

/** One of the moves worth its own words: a new target, or a small shift of the same one. */
export type Turn = {
  look: number;
  lane: number;
  from: Spot;
  to: Spot;
  move: VMove;
  /** What came near each of the two after the move, and whether going there was worth it. */
  after: NonNullable<VMove["after"]>;
};

export type TFilm = {
  day: VerifyDay;
  kind: "map" | "data";
  secs: number;
  n: number;
  /** The day's clock at every sample, ms. */
  time: Float64Array;
  lanes: Lane[];
  parts: Part[];
  /** Every retarget of the day, in order. */
  turns: Turn[];
  /** How many looks sent the chaser somewhere new. */
  moved: number;
  /** The first and the last moment of the storms the film shows. */
  storm: [number, number];
  /** The storms at their worst: what the opening shows. */
  peak: number;
  /** Reports and warnings in the story, oldest first, with the film's second each one comes up at. */
  reports: (VReport & { i: number; at: number; near: number[] })[];
  warnings: (VWarn & { at: number })[];
};

const LOOKS = 6;
/** A tornado this close is what the day is measured by, even when some hail fell closer. */
const REACH = 100;
/** Reports and warnings this near any spot are the story's own. */
const STORY = 150;
const WARN_LIFE: Record<VWarn["k"], number> = { TO: 45, SV: 60, FF: 180 };

const dist = (a: { lat: number; lon: number }, la: number, lo: number) =>
  milesBetween(a.lat, a.lon, la, lo);

/** The closest report to a spot while it was the target, of one kind or of any. */
export function closest(
  s: { lat: number; lon: number; from: number; until: number },
  reports: VReport[],
  kind?: VKind,
): Hit | null {
  let best: Hit | null = null;
  reports.forEach((r, i) => {
    if (r.t < s.from || r.t >= s.until || (kind && r.k !== kind)) return;
    const mi = dist(s, r.la, r.lo);
    if (!best || mi < best.mi)
      best = { i, mi, r, dir: heading(s, { lat: r.la, lon: r.lo }) };
  });
  return best;
}

export const warnEnd = (w: VWarn) => w.e ?? w.t + WARN_LIFE[w.k] * MIN;

/** Each final target followed back through the looks that led to it. */
export function lanesOf(d: Pick<VerifyDay, "looks" | "reports">): Lane[] {
  const looks = d.looks.filter((l) => l.spots.length).slice(-LOOKS);
  const last = looks[looks.length - 1];
  if (!last) return [];
  const cut = d.looks.length > looks.length;
  const spot = (i: number, k: number): Spot => {
    const s = {
      ...looks[i].spots[k],
      from: i || cut ? looks[i].t : -Infinity,
      until: looks[i + 1]?.t ?? Infinity,
    };
    const hit = closest(s, d.reports);
    const tor = closest(s, d.reports, "t");
    return {
      ...s,
      look: i,
      k,
      name: shortPlace(s.place),
      hit,
      tor,
      to: tor && tor.mi <= REACH ? tor : hit,
    };
  };
  return last.spots.slice(0, 2).map((_, k) => {
    const at: Spot[] = [];
    const moves: (VMove | null)[] = [];
    let j = k;
    for (let i = looks.length - 1; i >= 0; i--) {
      at.unshift(spot(i, j));
      const m = i ? (looks[i].moves[j] ?? null) : null;
      moves.unshift(m);
      if (i) j = Math.min(looks[i - 1].spots.length - 1, m?.from ?? j);
    }
    const held = { tor: 0, wind: 0, hail: 0 };
    for (const s of at)
      for (const x of ["tor", "wind", "hail"] as const) held[x] += s.near[x];
    return { k, at, moves, end: at[at.length - 1], best: bestOf(at), held };
  });
}
/** The spot a storm came closest to: a tornado within reach before anything else. */
function bestOf(at: Spot[]): Spot {
  const far = (s: Spot) =>
    s.to ? s.to.mi + (s.to.r.k === "t" && s.to.mi <= REACH ? 0 : 1000) : 1e6;
  // Equal ones: the last, which is where the day ended.
  return at.reduce((a, b) => (far(b) <= far(a) ? b : a));
}

/** Where a target stood at a moment of the day. */
export const spotAt = (l: Lane, t: number): Spot | null =>
  l.at.find((s) => t >= s.from && t < s.until) ?? null;

const kindOf = (m: VMove | null, first: boolean): StepKind =>
  first
    ? "land"
    : !m
      ? "hold"
      : m.moved
        ? "move"
        : m.mi >= 5
          ? "nudge"
          : "hold";

export function turnsOf(lanes: Lane[]): Turn[] {
  const out: Turn[] = [];
  lanes.forEach((l, lane) =>
    l.moves.forEach((move, look) => {
      if (!move?.moved) return;
      const from = l.at[look - 1];
      const to = l.at[look];
      out.push({
        look,
        lane,
        from,
        to,
        move,
        after: move.after ?? { was: from.near, now: to.near, paid: "same" },
      });
    }),
  );
  return out.sort((a, b) => a.look - b.look || a.lane - b.lane);
}

/** When the storms that matter to these targets came and went. */
function stormSpan(d: VerifyDay, lanes: Lane[]) {
  const spots = lanes.flatMap((l) => l.at);
  const near = (la: number, lo: number, most: number) =>
    spots.some((s) => dist(s, la, lo) <= most);
  const when = (most: number) => [
    ...d.reports.filter((r) => near(r.la, r.lo, most)).map((r) => r.t),
    ...d.warnings
      .filter((w) => w.k !== "FF" && w.ring.some(([x, y]) => near(y, x, most)))
      .map((w) => w.t),
  ];
  let t = when(STORY);
  if (t.length < 3) t = when(400);
  if (t.length < 3) t = when(Infinity);
  t.sort((a, b) => a - b);
  const peaks = lanes.map((l) => Date.parse(l.end.peak)).filter(Boolean);
  if (!t.length) {
    const p = peaks.length ? peaks : [Date.parse(`${d.day}T22:00:00Z`)];
    return {
      span: [Math.min(...p) - 2 * HOUR, Math.max(...p) + 3 * HOUR] as [
        number,
        number,
      ],
      t,
    };
  }
  return {
    span: [t[0] - 50 * MIN, t[t.length - 1] + 30 * MIN] as [number, number],
    t,
  };
}

/** The busiest three quarters of an hour. */
function busiest(t: number[], or: number) {
  let best = or;
  let most = 0;
  for (const a of t) {
    const n = t.filter((x) => x >= a && x < a + 45 * MIN).length;
    if (n > most) {
      most = n;
      best = a + 22 * MIN;
    }
  }
  return best;
}

/** How long each part runs, in shares: a second each when the film is about 36 seconds long. */
const SHARE = {
  open: 3.1,
  scan: 0.95,
  land: 1.5,
  move: 2.35,
  nudge: 1,
  hold: 0.75,
  rest: 0.35,
  skip: 0.7,
  storm: 9.5,
  close: 2.7,
  paid: 3,
  grade: 0,
  end: 4,
};
const SHARE_DATA: typeof SHARE = {
  ...SHARE,
  open: 2.8,
  scan: 0.5,
  land: 2.1,
  move: 3,
  nudge: 1.4,
  hold: 1.1,
  storm: 8.5,
  close: 0,
  paid: 3.4,
  grade: 4.2,
  end: 3.4,
};

/** Every story of a day at one length. Null when that day has no targets to follow. */
export function buildFilm(
  d: VerifyDay,
  { secs, kind = "map" }: { secs: number; kind?: "map" | "data" },
): TFilm | null {
  const lanes = lanesOf(d);
  if (!lanes.length) return null;
  const S = kind === "data" ? SHARE_DATA : SHARE;
  const looks = lanes[0].at.map((s) => ({
    t: d.looks.filter((l) => l.spots.length).slice(-LOOKS)[s.look].t,
  }));
  const turns = turnsOf(lanes);
  const { span, t } = stormSpan(d, lanes);
  const [s0, s1] = span;
  const mids = [(s0 + s1) / 2];
  const peak = busiest(t, mids[0]);

  /* The parts in order, each in shares. The clock stands at every look and runs between them. */
  type Raw =
    | { id: "open" | "paid" | "grade" | "end"; w: number }
    | { id: "close"; w: number; lane: number }
    | {
        id: "look";
        w: number;
        look: number;
        scan: number;
        steps: { lane: number; kind: StepKind; w: number }[];
      }
    | { id: "run"; w: number; from: number; to: number };
  const raw: Raw[] = [{ id: "open", w: S.open }];
  const runs: Extract<Raw, { id: "run" }>[] = [];
  const run = (from: number, to: number) => {
    if (to - from < MIN) return;
    // Hours without a storm go by in a moment, however many there are.
    const calm = Math.min(to, Math.max(from, s0));
    if (calm - from > 10 * MIN)
      raw.push({ id: "run", w: S.skip, from, to: calm });
    if (to - calm > MIN) {
      const r = { id: "run" as const, w: 0, from: calm, to };
      raw.push(r);
      runs.push(r);
    }
  };
  looks.forEach((l, i) => {
    const steps = lanes
      .map((x, lane) => ({ lane, kind: kindOf(x.moves[i], i === 0) }))
      // Whatever moved is told first, Target 1 before Target 2; what stayed comes after it.
      .sort((a, b) => rank(b.kind) - rank(a.kind) || a.lane - b.lane)
      .map((x) => ({ ...x, w: S[x.kind] }));
    raw.push({
      id: "look",
      look: i,
      scan: S.scan,
      steps,
      w: S.scan + steps.reduce((a, x) => a + x.w, 0) + S.rest,
    });
    const next = looks[i + 1]?.t ?? Math.max(l.t, s1);
    run(l.t, next);
  });
  const load = loadOf(d, lanes);
  const share = runs.map((r) => load(r.from, r.to));
  const all = share.reduce((a, b) => a + b, 0) || 1;
  runs.forEach((r, i) => {
    r.w = Math.max(0.6, (S.storm * share[i]) / all);
  });
  if (S.close)
    lanes.forEach((_, lane) => raw.push({ id: "close", w: S.close, lane }));
  if (turns.length)
    raw.push({ id: "paid", w: S.paid + 0.7 * (turns.length - 1) });
  if (S.grade && d.parts.length) raw.push({ id: "grade", w: S.grade });
  raw.push({ id: "end", w: S.end });

  const unit = secs / raw.reduce((a, p) => a + p.w, 0);
  const parts: Part[] = [];
  let at = 0;
  for (const p of raw) {
    const a = at;
    const b = (at += p.w * unit);
    if (p.id === "look") {
      let x = a + p.scan * unit;
      parts.push({
        id: "look",
        a,
        b,
        look: p.look,
        scan: [a, x],
        steps: p.steps.map(({ lane, kind: q, w }) => ({
          lane,
          kind: q,
          a: x,
          b: (x += w * unit),
        })),
      });
    } else if (p.id === "run")
      parts.push({ id: "run", a, b, from: p.from, to: p.to });
    else if (p.id === "close") parts.push({ id: "close", a, b, lane: p.lane });
    else parts.push({ id: p.id, a, b });
  }

  /* The clock, sample by sample. */
  const n = Math.round(secs * HZ) + 1;
  const time = new Float64Array(n);
  const first = looks[0].t;
  const tail = Math.max(s1, looks[looks.length - 1].t);
  const table = new Map(
    parts
      .filter((p) => p.id === "run")
      .map((p) => [p, pace(p.from, p.to, load, p.from >= s0 - MIN)]),
  );
  for (let i = 0; i < n; i++) {
    const sec = i / HZ;
    const p = partAt(parts, sec);
    const k = clamp01((sec - p.a) / Math.max(1e-6, p.b - p.a));
    if (p.id === "open") {
      // The storms at their worst, then the clock spins back to the first look.
      const q = clamp01((k - 0.5) / 0.5);
      time[i] = lerp(peak, first, q * q * (3 - 2 * q));
    } else if (p.id === "look") time[i] = looks[p.look].t;
    else if (p.id === "run") time[i] = table.get(p)!(k);
    else if (p.id === "close") time[i] = lanes[p.lane].best.to?.r.t ?? peak;
    else if (p.id === "paid")
      // Everything that came after the first move, once more and fast.
      time[i] = lerp(looks[turns[0].look].t, tail, clamp01((k - 0.12) / 0.8));
    else time[i] = p.id === "end" ? tail : peak;
  }

  const film: TFilm = {
    day: d,
    kind,
    secs,
    n,
    time,
    lanes,
    parts,
    turns,
    moved: new Set(turns.map((x) => x.look)).size,
    storm: [s0, s1],
    peak,
    reports: [],
    warnings: [],
  };
  film.reports = d.reports.map((r, i) => ({
    ...r,
    i,
    at: filmAt(film, r.t),
    near: lanes.flatMap((l, k) => {
      const s = spotAt(l, r.t);
      return s && dist(s, r.la, r.lo) <= NEAR_MI ? [k] : [];
    }),
  }));
  film.warnings = d.warnings.map((w) => ({ ...w, at: filmAt(film, w.t) }));
  return film;
}
const rank = (k: StepKind) => ({ land: 3, move: 3, nudge: 1, hold: 0 })[k];

/**
 * How much of the film a stretch of the day has earned: a little for the hours themselves, more
 * for each storm, most for what landed beside a target.
 */
function loadOf(d: VerifyDay, lanes: Lane[]) {
  const spots = lanes.flatMap((l) => l.at);
  const ev = d.reports
    .map((r) => {
      const mi = Math.min(...spots.map((s) => dist(s, r.la, r.lo)));
      const w = mi <= NEAR_MI ? 1 : mi <= STORY ? 0.32 : 0.03;
      return { t: r.t, w: w * (r.k === "t" ? 2.6 : 1) };
    })
    .concat(
      d.warnings.map((x) => {
        const mi = Math.min(
          ...spots.map((s) => dist(s, x.ring[0][1], x.ring[0][0])),
        );
        return {
          t: x.t,
          w:
            (mi <= NEAR_MI ? 0.5 : mi <= STORY ? 0.15 : 0.01) *
            (x.k === "TO" ? 1.6 : x.k === "SV" ? 1 : 0.4),
        };
      }),
    );
  const TAU = 24 * MIN;
  // The area under a storm's own bump up to a moment (a logistic curve is one's integral).
  const upto = (x: number) => 1 / (1 + Math.exp(-x / (TAU * 0.55)));
  // However busy the day, the quiet of it keeps about a quarter of the time.
  const sum = ev.reduce((a, e) => a + e.w, 0) || 1;
  return (a: number, b: number) =>
    ev.reduce((s, e) => s + e.w * (upto(b - e.t) - upto(a - e.t)), 0) +
    (sum * 0.3 * (b - a)) / (8 * HOUR);
}

/** The clock through one stretch: slow where the film has much to show, eased at both ends. */
function pace(
  from: number,
  to: number,
  load: (a: number, b: number) => number,
  storms: boolean,
) {
  const N = 240;
  if (!storms)
    return (k: number) => lerp(from, to, k * k * k * (k * (k * 6 - 15) + 10));
  const got = new Float64Array(N + 1);
  for (let i = 1; i <= N; i++)
    got[i] = load(from, from + ((to - from) * i) / N);
  const all = got[N] || 1;
  // No hour is ever longer than four times its fair share, or shorter than a quarter of it.
  const rate = new Float64Array(N);
  for (let i = 0; i < N; i++)
    rate[i] = Math.min(4, Math.max(0.25, ((got[i + 1] - got[i]) / all) * N));
  const soft = blur(rate, 5);
  const sum = new Float64Array(N + 1);
  for (let i = 0; i < N; i++) sum[i + 1] = sum[i] + soft[i];
  return (k: number) => {
    // From standing still, and back to it.
    const e = 0.06;
    const q =
      k < e
        ? (k * k) / (2 * e)
        : k > 1 - e
          ? 1 - e - ((1 - k) * (1 - k)) / (2 * e)
          : k - e / 2;
    const want = clamp01(q / (1 - e)) * sum[N];
    let a = 0;
    let b = N;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (sum[m] <= want) a = m;
      else b = m;
    }
    const f = (want - sum[a]) / (sum[b] - sum[a] || 1);
    return lerp(from, to, (a + clamp01(f)) / N);
  };
}

/** The part playing at a second. */
export function partAt(parts: Part[], sec: number): Part {
  for (const p of parts) if (sec < p.b) return p;
  return parts[parts.length - 1];
}
export const partOf = <T extends PartId>(f: TFilm, id: T) =>
  f.parts.filter((p): p is Extract<Part, { id: T }> => p.id === id);

/** The day's clock at a second of film, ms. */
export function timeAt(f: TFilm, sec: number): number {
  const s = Math.min(f.n - 1, Math.max(0, sec * HZ));
  const i = Math.floor(s);
  const j = Math.min(f.n - 1, i + 1);
  // The clock jumps between some parts (back for a close-up): never read halfway through a jump.
  if (Math.abs(f.time[j] - f.time[i]) > 3 * HOUR && partJump(f, i, j))
    return f.time[i];
  return lerp(f.time[i], f.time[j], s - i);
}
const partJump = (f: TFilm, i: number, j: number) =>
  partAt(f.parts, i / HZ) !== partAt(f.parts, j / HZ);

/** The second of film a moment of the day is reached at (its first pass, in the runs and looks). */
export function filmAt(f: Pick<TFilm, "parts" | "time" | "n">, t: number) {
  let last = 0;
  for (const p of f.parts) {
    if (p.id !== "run" && p.id !== "look") continue;
    last = p.b;
    const a = Math.ceil(p.a * HZ);
    const b = Math.min(f.n - 1, Math.floor(p.b * HZ));
    if (p.id === "look") {
      if (t <= f.time[a]) return p.a;
      continue;
    }
    if (t > p.to) continue;
    if (t <= p.from) return p.a;
    let lo = a;
    let hi = b;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (f.time[m] <= t) lo = m;
      else hi = m;
    }
    const k = clamp01((t - f.time[lo]) / (f.time[hi] - f.time[lo] || 1));
    return Math.min(p.b, (lo + k) / HZ);
  }
  return last;
}

/** Which look is in force at a second: the last one whose turn has begun. */
export function lookAt(f: TFilm, sec: number): number {
  let i = -1;
  for (const p of f.parts) if (p.id === "look" && sec >= p.a) i = p.look;
  return i;
}

/** What is inside a target's ring by a second of film. */
export function tally(f: TFilm, lane: number, sec: number) {
  const out = { t: 0, w: 0, h: 0 };
  for (const r of f.reports)
    if (r.at <= sec && r.near.includes(lane)) out[r.k]++;
  return out;
}

export const KIND_NAME: Record<VKind, [one: string, many: string]> = {
  t: ["tornado", "tornadoes"],
  w: ["damaging wind report", "damaging wind reports"],
  h: ["hail report", "hail reports"],
};

/** What a ring held, in a few words ("5 tornadoes, 7 wind, 2 hail"). */
export function heldText({ tor, wind, hail }: Lane["held"]): string {
  const out = [
    tor ? `${tor} ${tor === 1 ? "tornado" : "tornadoes"}` : "",
    wind ? `${wind} wind` : "",
    hail ? `${hail} hail` : "",
  ].filter(Boolean);
  return out.length ? out.join(", ") : "nothing";
}

/** How a target did, in one word. */
export const hitWord = (l: Lane): "HIT" | "CLOSE" | "MISS" =>
  l.held.tor + l.held.wind + l.held.hail > 0
    ? "HIT"
    : (l.best.to?.mi ?? 999) <= REACH
      ? "CLOSE"
      : "MISS";

/** "1 S Orange Beach, AL", the way the Weather Service files it, as people say it. */
export const sayPlace = (p: string) =>
  p.replace(
    /^(\d+(?:\.\d+)?) ([NSEW]{1,3}) (.+)$/,
    (_, n: string, d: string, at: string) => `${n} mi ${d} of ${at}`,
  );
