import { alpha, rr, type HudCtx } from "@/features/tv/scenes/video/clip";
import type { Lay } from "@/features/chasefilm/hud";
import type { Pic } from "@/lib/chasefilm/camera";
import { clamp01, lerp } from "@/lib/chasefilm/story";
import type { VKind } from "@/lib/chase/verify";
import {
  hitWord,
  partAt,
  sayPlace,
  type Part,
  type Spot,
  type Step,
  type TFilm,
  type Turn,
} from "@/lib/targetfilm/story";
import {
  TAU,
  back,
  easeIO,
  fitLines,
  icon,
  milesOf,
  panel,
  pill,
  pop,
  ramp,
  rankBadge,
  shade,
  stamped,
  txt,
  upTo,
  wide,
  wrap,
  type TLook,
} from "./ink";

/**
 * Everything written on the Map film (ZW5): the title, the clock, what the model did at each look,
 * the two scoreboards, the tape measure, whether moving helped, and the closing grade. All of it
 * is a picture of one second, so the preview and a file are the same.
 */
type Box = { x: number; y: number; w: number; h: number };
export type Room = {
  dock: Box;
  cards: [Box, Box];
  /** Where a look, a close-up or a report is told. */
  told: Box;
  /** The clear part of the map: while it runs, and while something is told over it. */
  pic: Pic;
  over: Pic;
  /** The same behind the title, over the moves and beside the closing words. */
  first: Pic;
  paid: Pic;
  last: Pic;
};
/** How tall each of the day's moves is, and the most of them that fit. */
const ROW = (n: number) => (n > 1 ? 118 : 132);
const ROW_GAP = 12;
const ROWS = 3;

/** Where everything goes for the picture's shape. */
export function roomOf(
  L: Lay,
  w: number,
  h: number,
  words: boolean,
  /** The film's moves and how long its closing headline is: they take room of their own. */
  f: Pick<TFilm, "turns" | "day"> | null,
): Room {
  const turns = f?.turns.length ?? 1;
  const v = f?.day.verdict;
  const lines = v
    ? Math.min(3, Math.ceil(v.headline.length / (v.grade == null ? 27 : 21)))
    : 2;
  const { u, x0, x1, y0, y1 } = L;
  const flat = L.shape === "wide";
  const W = x1 - x0;
  const gap = 14 * u;
  const cardH = (L.shape === "square" ? 136 : 142) * u;
  const dockH = (flat ? 142 : 124) * u;
  const cardW = flat ? 440 * u : (W - gap) / 2;
  const dock: Box = flat
    ? {
        x: x0 + (cardW + gap) * 2,
        y: y1 - dockH,
        w: W - (cardW + gap) * 2,
        h: dockH,
      }
    : { x: x0, y: y1 - dockH, w: W, h: dockH };
  const cy = flat ? y1 - cardH : dock.y - gap - cardH;
  const card = (i: number): Box => ({
    x: x0 + (cardW + gap) * i,
    y: cy,
    w: cardW,
    h: cardH,
  });
  const told: Box = {
    x: x0,
    y: y0 + 116 * u,
    w: flat ? 720 * u : W,
    h: 250 * u,
  };
  const pic: Pic = words
    ? {
        w,
        h,
        top: y0 + 150 * u,
        bottom: h - cy + 40 * u,
        left: 44 * u,
        right: 44 * u,
      }
    : { w, h, top: 60 * u, bottom: 90 * u, left: 44 * u, right: 44 * u };
  return {
    dock,
    cards: [card(0), card(1)],
    told,
    pic,
    over: !words
      ? pic
      : flat
        ? { ...pic, left: x0 + 700 * u }
        : { ...pic, top: told.y + told.h + 46 * u },
    first: !words
      ? pic
      : { ...pic, top: 70 * u, bottom: h - y1 + (flat ? 470 : 660) * u },
    paid: !words
      ? pic
      : {
          ...pic,
          top: told.y + 200 * u,
          bottom:
            h -
            y1 +
            (Math.min(ROWS, Math.max(1, turns)) * (ROW(turns) + ROW_GAP) + 26) *
              u,
        },
    last: !words
      ? pic
      : flat
        ? { ...pic, left: x0 + 1100 * u, bottom: 60 * u }
        : { ...pic, bottom: h - y1 + (420 + 82 * Math.max(1, lines - 1)) * u },
  };
}

const CT = "America/Chicago";
const F = new Map<string, Intl.DateTimeFormat>();
const fmt = (key: string, o: Intl.DateTimeFormatOptions) => {
  let f = F.get(key);
  if (!f)
    F.set(key, (f = new Intl.DateTimeFormat("en-US", { timeZone: CT, ...o })));
  return f;
};
export const timeCT = (ms: number) =>
  fmt("t", { hour: "numeric", minute: "2-digit" }).format(ms);
const dayCT = (ms: number) =>
  fmt("d", { weekday: "short", month: "short", day: "numeric" })
    .format(ms)
    .toUpperCase();
export const hourCT = (ms: number) => fmt("h", { hour: "numeric" }).format(ms);
export const longDay = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });

export const KIND_WORD: Record<VKind, string> = {
  t: "TORNADO",
  w: "WIND",
  h: "HAIL",
};
const KIND_LONG: Record<VKind, string> = {
  t: "tornado report",
  w: "damaging wind report",
  h: "hail report",
};
export const wordColor = (look: TLook, w: "HIT" | "CLOSE" | "MISS") =>
  w === "HIT" ? look.hit : w === "CLOSE" ? look.close : look.miss;
const times = (n: number) =>
  n === 1 ? "ONCE" : n === 2 ? "TWICE" : `${n} TIMES`;

/* ---------- The top bar */

export function topBar(
  h: HudCtx,
  L: Lay,
  look: TLook,
  s: { t: number; day: string; running: number },
  k: number,
  /** The clock goes once the day is over and only its sums are told. */
  clock: number,
) {
  if (k <= 0) return;
  const { g, u } = h;
  g.save();
  g.globalAlpha = k;
  g.translate(0, -(1 - k) * 30 * u);
  const y = L.y0;
  const H = 98 * u;
  const title = "HOW CLOSE WAS IT?";
  const tw = Math.max(
    wide(h, title, 44),
    wide(h, longDay(s.day), 24, { fam: "body" }),
  );
  panel(h, L.x0, y, tw + 50 * u, H, 20 * u);
  txt(h, title, L.x0 + 25 * u, y + 48 * u, 44, h.ink);
  txt(h, longDay(s.day), L.x0 + 26 * u, y + 80 * u, 24, alpha(h.ink, 0.72), {
    fam: "body",
  });
  if (clock > 0) {
    g.globalAlpha = k * clock;
    const [num, ap] = timeCT(s.t).split(" ");
    const W = 266 * u;
    const x = L.x1 - W;
    panel(h, x, y, W, H, 20 * u, { edge: alpha(look.gold, 0.3) });
    // The digits keep their places: the colon never moves as the minutes run.
    txt(h, num, x + W - 90 * u, y + 73 * u, 78, h.ink, { align: "right" });
    txt(h, ap ?? "", x + W - 78 * u, y + 47 * u, 36, look.gold);
    txt(
      h,
      dayCT(s.t).split(",")[0],
      x + W - 77 * u,
      y + 76 * u,
      25,
      alpha(h.ink, 0.72),
      { space: 0.6 },
    );
    if (s.running) {
      // Its own light: red while the day runs, blue while it spins back.
      g.globalAlpha = k * clock * Math.abs(s.running);
      g.beginPath();
      g.arc(
        x + W - 21 * u,
        y + 33 * u,
        (4.6 + 1.8 * Math.sin(h.sec * 6)) * u,
        0,
        TAU,
      );
      g.fillStyle = s.running > 0 ? look.miss : look.scan;
      g.fill();
    }
  }
  g.restore();
}

/** Said while the clock spins back from the storms to the first look. */
export function rewind(h: HudCtx, R: Room, look: TLook, k: number) {
  if (k <= 0) return;
  const { g, u } = h;
  const B = R.told;
  const y = B.y + 34 * u;
  g.save();
  g.globalAlpha = k;
  g.fillStyle = look.scan;
  for (let i = 0; i < 3; i++) {
    const on = 0.35 + 0.65 * Math.max(0, Math.sin(h.sec * 11 + i * 1.1));
    const x = B.x + (6 + i * 26) * u;
    g.globalAlpha = k * on;
    g.beginPath();
    g.moveTo(x + 22 * u, y - 19 * u);
    g.lineTo(x, y);
    g.lineTo(x + 22 * u, y + 19 * u);
    g.closePath();
    g.fill();
  }
  g.globalAlpha = k;
  txt(h, "BACK TO THE FIRST LOOK", B.x + 100 * u, y + 17 * u, 48, look.scan, {
    space: 1.4,
    max: B.w - 100 * u,
  });
  g.restore();
}

/* ---------- The scoreboards */

export type CardState = {
  lane: number;
  spot: Spot;
  /** 0 to 1 as the card comes in, and how lit it is. */
  k: number;
  lit: number;
  /** The score on its way up. */
  score: number;
  /** 0 shows what was expected there, 1 what has come of it so far. */
  run: number;
  got: Record<VKind, number>;
  /** Seconds since each count last went up. */
  fresh: Record<VKind, number>;
  /** Miles to the closest report so far. */
  near: number | null;
  /** 0 to 1: the card turning over to a new place. */
  flip: number;
};

export function card(h: HudCtx, b: Box, look: TLook, s: CardState) {
  if (s.k <= 0) return;
  const { g, u } = h;
  const c = look.lane[s.lane];
  g.save();
  g.globalAlpha = pop(s.k) * lerp(0.42, 1, s.lit);
  g.translate(0, (1 - pop(s.k)) * 60 * u);
  if (s.flip > 0 && s.flip < 1) {
    // Turns over about its own middle, like a departure board.
    const z = Math.abs(Math.cos(s.flip * Math.PI));
    g.translate(0, b.y + b.h / 2);
    g.scale(1, Math.max(0.02, z));
    g.translate(0, -b.y - b.h / 2);
  }
  panel(h, b.x, b.y, b.w, b.h, 22 * u, {
    edge: alpha(c, 0.55),
    light: c,
    a: 0.84,
  });
  const pad = 20 * u;
  const by = b.y + 41 * u;
  rankBadge(h, s.lane + 1, b.x + pad + 24 * u, by, 24 * u, c);
  const score = (s.score / 10).toFixed(1);
  const sw = wide(h, score, 52);
  txt(h, score, b.x + b.w - pad, b.y + 57 * u, 52, look.gold, {
    align: "right",
  });
  txt(h, s.spot.name, b.x + pad + 60 * u, b.y + 56 * u, 44, h.ink, {
    max: b.w - pad * 2 - 76 * u - sw,
  });
  g.fillStyle = alpha(c, 0.22);
  g.fillRect(b.x + pad, b.y + 76 * u, b.w - pad * 2, 1.6 * u);
  const y = b.y + b.h - 25 * u;
  const a = g.globalAlpha;
  if (s.run < 1) {
    // What it was picked for: the kind of storm, and the hour it looked best.
    g.globalAlpha = a * (1 - s.run);
    const at = hourCT(Date.parse(s.spot.peak));
    const hw = wide(h, at, 36);
    clockFace(h, b.x + b.w - pad - hw - 21 * u, y - 11 * u, 13 * u, look.gold);
    txt(h, at, b.x + b.w - pad, y + 1 * u, 36, h.ink, { align: "right" });
    txt(h, s.spot.mode, b.x + pad, y, 27, alpha(h.ink, 0.88), {
      fam: "body",
      max: b.w - pad * 2 - hw - 50 * u,
    });
  }
  if (s.run > 0) {
    g.globalAlpha = a * s.run;
    let x = b.x + pad;
    const near = s.near == null ? "" : `${milesOf(s.near)} mi`;
    const nw = near ? wide(h, near, 34) + 36 * u : 0;
    const each = (b.w - pad * 2 - nw - 12 * u) / 3;
    for (const k of ["t", "w", "h"] as const) {
      const n = s.got[k];
      const bump = Math.exp(-Math.max(0, s.fresh[k]) * 4);
      const on = n > 0;
      icon(
        h,
        k,
        x + 17 * u,
        y - 13 * u,
        34 * (1 + bump * 0.35),
        look.kind[k],
        on ? 1 : 0.38,
      );
      txt(
        h,
        String(n),
        x + 42 * u,
        y,
        40 * (1 + bump * 0.22),
        on ? h.ink : alpha(h.ink, 0.42),
      );
      x += Math.min(each, 108 * u);
    }
    if (near) between(h, b.x + b.w - pad - nw, y - 12 * u, c);
    if (near)
      txt(h, near, b.x + b.w - pad, y, 34, alpha(h.ink, 0.92), {
        align: "right",
      });
  }
  g.restore();
}

/** An arrow both ways: how far off the closest one was. */
function between(h: HudCtx, x: number, y: number, c: string) {
  const { g, u } = h;
  g.strokeStyle = c;
  g.lineWidth = 3 * u;
  g.lineCap = "round";
  g.lineJoin = "round";
  g.beginPath();
  g.moveTo(x + 7 * u, y - 6 * u);
  g.lineTo(x + 1 * u, y);
  g.lineTo(x + 7 * u, y + 6 * u);
  g.moveTo(x + 1 * u, y);
  g.lineTo(x + 27 * u, y);
  g.moveTo(x + 21 * u, y - 6 * u);
  g.lineTo(x + 27 * u, y);
  g.lineTo(x + 21 * u, y + 6 * u);
  g.stroke();
}

function clockFace(h: HudCtx, x: number, y: number, r: number, c: string) {
  const { g, u } = h;
  g.strokeStyle = c;
  g.lineWidth = 3 * u;
  g.lineCap = "round";
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.moveTo(x, y - r * 0.55);
  g.lineTo(x, y);
  g.lineTo(x + r * 0.42, y + r * 0.2);
  g.stroke();
}

/* ---------- The day on one line */

export type Line = {
  from: number;
  to: number;
  bins: { t: number; w: number; n: Record<VKind, number> }[];
  most: number;
  looks: { t: number; moved: boolean }[];
  ticks: number[];
};
/** The day's clock from the first look to the last storm, with what fell in each slice of it. */
export function lineOf(f: TFilm): Line {
  const looks = f.lanes[0].at.map((s) => ({
    t: f.time[Math.round(lookSec(f, s.look) * 30)],
    moved: f.turns.some((x) => x.look === s.look),
  }));
  const from = looks[0].t;
  const to = Math.max(f.storm[1], looks[looks.length - 1].t + 1);
  const N = 72;
  const w = (to - from) / N;
  const bins = Array.from({ length: N }, (_, i) => ({
    t: from + i * w,
    w,
    n: { t: 0, w: 0, h: 0 },
  }));
  for (const r of f.reports) {
    const i = Math.floor((r.t - from) / w);
    if (i >= 0 && i < N) bins[i].n[r.k]++;
  }
  const most = Math.max(4, ...bins.map((b) => b.n.t + b.n.w + b.n.h));
  const H = 3_600_000;
  const hours = (to - from) / H;
  const step = hours > 20 ? 4 : hours > 12 ? 3 : hours > 7 ? 2 : 1;
  const ticks: number[] = [];
  for (let t = Math.ceil(from / H) * H; t < to; t += H) {
    const hr = Number(
      fmt("H", { hour: "numeric", hourCycle: "h23" }).format(t),
    );
    if (hr % step === 0) ticks.push(t);
  }
  return { from, to, bins, most, looks, ticks };
}
const lookSec = (f: TFilm, i: number) =>
  f.parts.find((p) => p.id === "look" && p.look === i)!.a + 0.04;

export function dayLine(
  h: HudCtx,
  b: Box,
  look: TLook,
  d: Line,
  t: number,
  k: number,
) {
  if (k <= 0) return;
  const { g, u } = h;
  g.save();
  g.globalAlpha = pop(k);
  g.translate(0, (1 - pop(k)) * 60 * u);
  panel(h, b.x, b.y, b.w, b.h, 22 * u);
  const pad = 26 * u;
  const x0 = b.x + pad;
  const W = b.w - pad * 2;
  const y = b.y + b.h - 44 * u;
  const at = (ms: number) => x0 + W * clamp01((ms - d.from) / (d.to - d.from));
  const up = b.h - 74 * u;
  // What fell when, tornadoes at the foot of each bar where they show best.
  for (const q of d.bins) {
    const n = q.n.t + q.n.w + q.n.h;
    if (!n) continue;
    const x = at(q.t);
    const w = Math.max(2 * u, (W * q.w) / (d.to - d.from) - 1.6 * u);
    const on = clamp01((t - q.t) / q.w);
    let base = y - 5 * u;
    for (const kind of ["t", "w", "h"] as const) {
      if (!q.n[kind]) continue;
      const ht = Math.max(4 * u, (up * q.n[kind]) / d.most);
      g.fillStyle = alpha(look.kind[kind], 0.2);
      g.fillRect(x, base - ht, w, ht);
      if (on > 0) {
        g.fillStyle = look.kind[kind];
        g.fillRect(x, base - ht, w * on, ht);
      }
      base -= ht + 1 * u;
    }
  }
  rr(g, x0, y - 3 * u, W, 6 * u, 3 * u);
  g.fillStyle = "rgba(255,255,255,0.17)";
  g.fill();
  const px = at(t);
  if (px > x0 + 2 * u) {
    rr(g, x0, y - 3 * u, px - x0, 6 * u, 3 * u);
    const q = g.createLinearGradient(x0, 0, px, 0);
    q.addColorStop(0, alpha(look.gold, 0.35));
    q.addColorStop(1, look.gold);
    g.fillStyle = q;
    g.fill();
  }
  let last = -1e9;
  for (const ms of d.ticks) {
    const x = at(ms);
    if (x - last < 74 * u || x < x0 + 20 * u || x > x0 + W - 20 * u) continue;
    last = x;
    g.fillStyle = "rgba(255,255,255,0.36)";
    g.fillRect(x - 0.8 * u, y + 7 * u, 1.6 * u, 6 * u);
    txt(h, hourCT(ms), x, y + 34 * u, 21, alpha(h.ink, 0.72), {
      align: "center",
      fam: "body",
    });
  }
  // Every look at the day; the ones that sent the chaser elsewhere stand out.
  for (const q of d.looks) {
    const x = at(q.t);
    const on = t >= q.t - 1;
    const s = (q.moved ? 13 : 8) * u;
    const c = q.moved ? look.scan : h.ink;
    if (q.moved) {
      g.fillStyle = alpha(c, on ? 0.8 : 0.3);
      g.fillRect(x - 1 * u, b.y + 14 * u, 2 * u, y - b.y - 14 * u);
    }
    g.save();
    g.translate(x, y);
    g.rotate(Math.PI / 4);
    g.fillStyle = on ? c : "#0a0f1a";
    g.strokeStyle = on ? "#05080f" : alpha(c, 0.7);
    g.lineWidth = 2.4 * u;
    g.beginPath();
    g.rect(-s / 1.42, -s / 1.42, (s * 2) / 1.42, (s * 2) / 1.42);
    g.fill();
    g.stroke();
    g.restore();
  }
  g.beginPath();
  g.arc(px, y, 10 * u, 0, TAU);
  g.fillStyle = "#fff";
  g.fill();
  g.lineWidth = 3.4 * u;
  g.strokeStyle = look.gold;
  g.stroke();
  g.restore();
}

/* ---------- What the model did */

export type LookState = {
  part: Extract<Part, { id: "look" }>;
  sec: number;
  t: number;
  /** Which retarget of the day this is, and of how many (0: it moved nobody). */
  nth: number;
  of: number;
};

const nowStep = (s: LookState): Step | null => {
  let out: Step | null = null;
  for (const x of s.part.steps) if (s.sec >= x.a) out = x;
  return out;
};

export function tellLook(
  h: HudCtx,
  L: Lay,
  R: Room,
  look: TLook,
  f: TFilm,
  s: LookState,
) {
  const { g, u } = h;
  const p = s.part;
  const k = ramp(p.a, p.a + 0.35, s.sec) * (1 - ramp(p.b - 0.3, p.b, s.sec));
  if (k <= 0) return;
  const B = R.told;
  g.save();
  g.globalAlpha = k;
  shade(h, "top", B.y + B.h + 130 * u, 0.86);
  const first = p.look === 0;
  const clock = `${timeCT(s.t)} CT`;
  const step = nowStep(s);
  const kick = first
    ? `FIRST LOOK · ${clock}`
    : s.nth && step
      ? s.of > 1
        ? `RETARGET ${s.nth} OF ${s.of} · ${clock}`
        : `RETARGETED · ${clock}`
      : `LOOK ${p.look + 1} · ${clock}`;
  const kc = s.nth && step ? look.scan : look.gold;
  pill(h, kick, B.x, B.y + 6 * u, 29, kc, { dot: true });
  const y = B.y + 6 * u + 47 * u;
  if (!step) {
    const q = ramp(p.scan[0], p.scan[0] + 0.3, s.sec);
    g.globalAlpha = k * q;
    txt(
      h,
      first ? "THE MODEL PICKS ITS TARGETS" : "THE MODEL LOOKS AGAIN",
      B.x,
      y + 84 * u,
      84,
      h.ink,
      { max: B.w },
    );
    g.restore();
    return;
  }
  const lane = f.lanes[step.lane];
  const spot = lane.at[p.look];
  const from = p.look ? lane.at[p.look - 1] : null;
  const m = lane.moves[p.look];
  const c = look.lane[step.lane];
  const T = `TARGET ${step.lane + 1}`;
  const age = s.sec - step.a;
  const q = pop(age / 0.42);
  g.globalAlpha = k * q;
  g.translate((1 - q) * -70 * u, 0);
  const big = 92;
  const base = y + 88 * u;
  const len = step.b - step.a;
  if (step.kind === "land") {
    txt(h, `${T}: ${spot.name}`, B.x, base, big, c, { max: B.w });
    txt(
      h,
      `${spot.mode}, best near ${timeCT(Date.parse(spot.peak))}`,
      B.x,
      base + 48 * u,
      33,
      alpha(h.ink, 0.92),
      { fam: "body", max: B.w },
    );
  } else if (step.kind === "move" && m && from) {
    const miles = Math.round(m.mi * easeIO((age - len * 0.12) / (len * 0.42)));
    const a = txt(h, `${T} MOVES`, B.x, base, big, c, { max: B.w * 0.56 });
    const nw = wide(h, String(m.mi), big);
    txt(h, `${miles}`, B.x + a + 24 * u + nw, base, big, h.ink, {
      align: "right",
    });
    txt(
      h,
      `MILES ${m.dir}`,
      B.x + a + nw + 40 * u,
      base,
      48,
      alpha(h.ink, 0.86),
      {
        max: B.x + B.w - (B.x + a + nw + 40 * u),
      },
    );
    route(h, from.name, spot.name, B.x, base + 52 * u, 42, B.w, c);
    const why = shortWhy(m.why);
    const kk = ramp(len * 0.3, len * 0.46, age);
    if (why && kk > 0) {
      g.globalAlpha = k * q * kk;
      wrap(h, why, 30, B.w, 2, { fam: "body" }).forEach((l, i) =>
        txt(h, l, B.x, base + (98 + i * 39) * u, 30, alpha(h.ink, 0.92), {
          fam: "body",
        }),
      );
    }
  } else if (step.kind === "nudge" && m && from) {
    txt(h, `${T} SHIFTS ${m.mi} MILES ${m.dir}`, B.x, base, big, c, {
      max: B.w,
    });
    if (from.name !== spot.name)
      route(h, from.name, spot.name, B.x, base + 52 * u, 42, B.w, c);
    else txt(h, spot.name, B.x, base + 52 * u, 42, h.ink, { max: B.w });
  } else {
    txt(h, `${T} HOLDS`, B.x, base, big, c, { max: B.w });
    txt(h, spot.name, B.x, base + 52 * u, 42, h.ink, { max: B.w });
  }
  g.restore();
}

/** "Stockton, GA → Sumatra, FL", the old one struck through as it goes. */
function route(
  h: HudCtx,
  a: string,
  b: string,
  x: number,
  y: number,
  size: number,
  max: number,
  color: string,
) {
  const { g, u } = h;
  const gap = 74 * u;
  const want = wide(h, a, size) + wide(h, b, size) + gap;
  const z = want > max ? (size * max) / want : size;
  const aw = txt(h, a, x, y, z, alpha(h.ink, 0.6));
  g.fillStyle = alpha(h.ink, 0.6);
  g.fillRect(x - 2 * u, y - z * 0.27 * u, aw + 4 * u, 2.6 * u);
  const ax = x + aw + 16 * u;
  const ay = y - z * 0.27 * u;
  const aw2 = 42 * u;
  g.strokeStyle = color;
  g.lineWidth = 4 * u;
  g.lineCap = "round";
  g.lineJoin = "round";
  g.beginPath();
  g.moveTo(ax, ay);
  g.lineTo(ax + aw2, ay);
  g.moveTo(ax + aw2 - 13 * u, ay - 11 * u);
  g.lineTo(ax + aw2, ay);
  g.lineTo(ax + aw2 - 13 * u, ay + 11 * u);
  g.stroke();
  txt(h, b, ax + aw2 + 16 * u, y, z, h.ink);
}

/** The first thing the log says about a move: what went wrong at the old spot. */
export function shortWhy(why: string): string {
  const one = why.split(/(?<=[a-z%)²])\. (?=[A-Z])/)[0].replace(/\.$/, "");
  return one ? `${one}.` : "";
}

/** The word that lands across the picture when a look sends the chaser somewhere else. */
export function slam(
  h: HudCtx,
  R: Room,
  look: TLook,
  words: string,
  sub: string,
  age: number,
  life: number,
) {
  if (age < 0 || age > life) return;
  const { g, u, w } = h;
  const inn = clamp01(age / 0.16);
  const out = ramp(life - 0.24, life, age);
  const z = 1 + 1.5 * Math.pow(1 - inn, 2) + out * 0.12;
  const cy = R.over.top + (h.h - R.over.top - R.over.bottom) * 0.46;
  g.save();
  g.globalAlpha = inn * (1 - out);
  // A band of light through the middle of the picture.
  const q = g.createLinearGradient(0, cy - 150 * u, 0, cy + 150 * u);
  q.addColorStop(0, "rgba(3,5,10,0)");
  q.addColorStop(0.5, "rgba(3,5,10,0.82)");
  q.addColorStop(1, "rgba(3,5,10,0)");
  g.fillStyle = q;
  g.fillRect(0, cy - 150 * u, w, 300 * u);
  const sweep = clamp01(age / 0.5);
  const s = g.createLinearGradient(0, 0, w, 0);
  s.addColorStop(0, alpha(look.scan, 0));
  s.addColorStop(clamp01(sweep * 0.98), look.scan);
  s.addColorStop(clamp01(sweep + 0.02), alpha(look.scan, 0.2));
  s.addColorStop(1, alpha(look.scan, 0));
  g.fillStyle = s;
  g.fillRect(0, cy - 96 * u, w, 3 * u);
  g.fillRect(0, cy + 84 * u, w, 3 * u);
  g.translate(w / 2, cy);
  g.scale(z, z);
  const size = 168;
  const max = w - 90 * u;
  const ww = wide(h, words, size, { space: 2 });
  const fit = ww > max ? (size * max) / ww : size;
  if (inn < 1 || out > 0) {
    // Two ghosts of it, pulled apart.
    const d = (1 - inn + out) * 26 * u;
    g.globalCompositeOperation = "lighter";
    txt(h, words, -d, fit * 0.34 * u, fit, alpha(look.miss, 0.5), {
      align: "center",
      space: 2,
    });
    txt(h, words, d, fit * 0.34 * u, fit, alpha(look.scan, 0.5), {
      align: "center",
      space: 2,
    });
    g.globalCompositeOperation = "source-over";
  }
  txt(h, words, 0, fit * 0.34 * u, fit, "#ffffff", {
    align: "center",
    space: 2,
  });
  if (sub)
    txt(h, sub, 0, fit * 0.34 * u + 82 * u, 34, look.scan, {
      align: "center",
      space: 2.4,
    });
  g.restore();
}

/* ---------- While the day runs */

export function newsFlash(
  h: HudCtx,
  R: Room,
  look: TLook,
  s: {
    kind: VKind;
    place: string;
    t: number;
    lane: number;
    mi: number;
    mag: number | null;
    age: number;
    left: number;
  },
) {
  const { g, u } = h;
  const k = pop(s.age / 0.25) * clamp01(s.left / 0.25);
  if (k <= 0) return;
  const B = R.told;
  const c = look.kind[s.kind];
  const H = 104 * u;
  const y = B.y + 4 * u;
  g.save();
  g.globalAlpha = k;
  g.translate((1 - pop(s.age / 0.25)) * -90 * u, 0);
  panel(h, B.x, y, B.w, H, 20 * u, { edge: alpha(c, 0.8), light: c, a: 0.86 });
  const ring = 1 - clamp01(s.age / 0.7);
  if (ring > 0) {
    g.beginPath();
    g.arc(B.x + 58 * u, y + H / 2, (34 + (1 - ring) * 46) * u, 0, TAU);
    g.strokeStyle = alpha(c, ring * 0.8);
    g.lineWidth = 4 * u * ring;
    g.stroke();
  }
  icon(h, s.kind, B.x + 58 * u, y + H / 2, 62, c);
  const what =
    s.kind === "t"
      ? "TORNADO"
      : s.kind === "h"
        ? s.mag
          ? `${s.mag}" HAIL`
          : "HAIL"
        : s.mag
          ? `${Math.round(s.mag)} MPH WIND`
          : "DAMAGING WIND";
  const lc = look.lane[s.lane];
  const x = B.x + 108 * u;
  const max = B.w - 130 * u;
  const tail = `${milesOf(s.mi)} MILES FROM TARGET ${s.lane + 1}`;
  const ww = wide(h, what, 46);
  const tw = wide(h, tail, 38);
  const z = Math.min(1, max / (ww + tw + 22 * u));
  txt(h, what, x, y + 49 * u, 46 * z, c);
  txt(h, tail, x + (ww + 22 * u) * z, y + 49 * u, 38 * z, lc);
  txt(
    h,
    `${sayPlace(s.place)}, ${timeCT(s.t)}`,
    x,
    y + 84 * u,
    27,
    alpha(h.ink, 0.86),
    {
      fam: "body",
      max,
    },
  );
  g.restore();
}

/* ---------- How close it was */

export function tellClose(
  h: HudCtx,
  R: Room,
  look: TLook,
  f: TFilm,
  p: Extract<Part, { id: "close" }>,
  sec: number,
) {
  const { g, u } = h;
  const len = p.b - p.a;
  const age = sec - p.a;
  const k = ramp(0, 0.3, age) * (1 - ramp(len - 0.26, len, age));
  if (k <= 0) return;
  const lane = f.lanes[p.lane];
  const s = lane.best;
  const c = look.lane[p.lane];
  const B = R.told;
  g.save();
  g.globalAlpha = k;
  shade(h, "top", B.y + B.h + 130 * u, 0.86);
  // Where it stood when the storms came closest, and until when, if it has moved since.
  const left = Number.isFinite(s.until) && s.name !== lane.end.name;
  pill(
    h,
    `TARGET ${p.lane + 1}: ${s.name.toUpperCase()}${left ? ` · UNTIL ${timeCT(s.until)}` : ""}`,
    B.x,
    B.y + 2 * u,
    29,
    c,
    { dot: true },
  );
  const base = B.y + 196 * u;
  if (!s.to) {
    txt(h, "NO REPORTS", B.x, base - 20 * u, 130, h.ink, { max: B.w });
    txt(
      h,
      f.reports.length
        ? "Nothing was reported while it was the target."
        : "Nothing was reported anywhere in the country this day.",
      B.x,
      base + 32 * u,
      32,
      alpha(h.ink, 0.9),
      { fam: "body", max: B.w },
    );
    g.restore();
    return;
  }
  const word = hitWord(lane);
  const wc = wordColor(look, word);
  const run = easeIO((age - len * 0.12) / (len * 0.4));
  const mi = s.to.mi;
  const full = mi < 1 ? "<1" : String(Math.round(mi));
  const num = mi < 1 ? "<1" : String(Math.round(mi * run));
  const nw = wide(h, full, 184);
  txt(h, num, B.x - 4 * u + nw, base, 184, h.ink, { align: "right" });
  const x = B.x + nw + 22 * u;
  const room = B.x + B.w - x - 236 * u;
  txt(
    h,
    full === "1" ? "MILE" : "MILES",
    x,
    base - 71 * u,
    76,
    look.kind[s.to.r.k],
  );
  txt(
    h,
    `to the closest ${KIND_LONG[s.to.r.k]}`,
    x,
    base - 30 * u,
    34,
    alpha(h.ink, 0.95),
    { fam: "body", max: room },
  );
  txt(
    h,
    `${sayPlace(s.to.r.p)}, ${timeCT(s.to.r.t)}`,
    x,
    base + 8 * u,
    29,
    alpha(h.ink, 0.8),
    { fam: "body", max: room },
  );
  const st = clamp01((age - len * 0.55) / 0.5);
  if (st > 0) stamped(h, word, B.x + B.w - 118 * u, base - 62 * u, 82, wc, st);
  // What its ring held all day, wherever it was at the time, once the closest is told.
  const told = clamp01((age - len * 0.6) / 0.4);
  if (told > 0) {
    g.globalAlpha = k * told;
    const y = base + 60 * u;
    const got = [
      ["t", lane.held.tor],
      ["w", lane.held.wind],
      ["h", lane.held.hail],
    ] as const;
    if (!got.some(([, v]) => v))
      txt(
        h,
        "Nothing came inside its 50-mile ring",
        B.x,
        y,
        32,
        alpha(h.ink, 0.92),
        { fam: "body", max: B.w },
      );
    else {
      let hx =
        B.x +
        txt(h, "Inside its 50-mile ring:", B.x, y, 32, alpha(h.ink, 0.92), {
          fam: "body",
        }) +
        20 * u;
      for (const [kind, v] of got) {
        if (!v) continue;
        icon(h, kind, hx + 18 * u, y - 11 * u, 38, look.kind[kind]);
        hx +=
          44 * u +
          txt(h, String(v), hx + 42 * u, y + 2 * u, 42, h.ink) +
          22 * u;
      }
    }
  }
  g.restore();
}

/** The tape between a target and the report it is measured to. `at` puts a share of it on the picture. */
export function tape(
  h: HudCtx,
  look: TLook,
  s: Spot,
  at: (k: number) => { x: number; y: number } | null,
  run: number,
  a: number,
) {
  if (!s.to || a <= 0 || run <= 0) return;
  const { g, u } = h;
  const c = look.kind[s.to.r.k];
  const mi = s.to.mi;
  g.save();
  g.globalAlpha = a;
  const N = 40;
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i <= N; i++) {
    const q = at((i / N) * run);
    if (q) pts.push(q);
  }
  if (pts.length > 1) {
    const line = (w: number, color: string) => {
      g.beginPath();
      pts.forEach((q, i) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)));
      g.lineWidth = w * u;
      g.strokeStyle = color;
      g.lineCap = "round";
      g.stroke();
    };
    line(15, "rgba(3,5,10,0.72)");
    line(11, alpha(c, 0.28));
    line(5, "#ffffff");
    // A mark every five miles, a longer one with its number every twenty (ten on a short tape).
    const every = mi > 120 ? 20 : mi > 45 ? 10 : mi > 12 ? 5 : 1;
    const long = every * (mi > 45 ? 2 : 2);
    for (let d = every; d < mi * run - every * 0.35; d += every) {
      const q = at(d / mi);
      const r = at(Math.min(1, d / mi + 0.01));
      if (!q || !r) continue;
      const n = Math.hypot(r.x - q.x, r.y - q.y) || 1;
      const [nx, ny] = [-(r.y - q.y) / n, (r.x - q.x) / n];
      const big = d % long === 0;
      const z = (big ? 19 : 12) * u;
      g.beginPath();
      g.moveTo(q.x - nx * z, q.y - ny * z);
      g.lineTo(q.x + nx * z, q.y + ny * z);
      g.lineWidth = 3 * u;
      g.strokeStyle = big ? "#ffffff" : "rgba(255,255,255,0.75)";
      g.stroke();
      if (big && mi * run - d > every * 0.8) {
        const s_ = ny * z > 0 ? 1 : -1;
        g.strokeStyle = "rgba(3,5,10,0.85)";
        g.lineWidth = 6 * u;
        const tx = q.x + nx * s_ * (z + 21 * u);
        const ty = q.y + ny * s_ * (z + 21 * u) + 9 * u;
        g.font = `800 ${27 * u}px ${h.font.display}`;
        g.textAlign = "center";
        g.strokeText(String(d), tx, ty);
        g.fillStyle = "#ffffff";
        g.fillText(String(d), tx, ty);
      }
    }
    const e = pts[pts.length - 1];
    g.beginPath();
    g.arc(e.x, e.y, 10 * u, 0, TAU);
    g.fillStyle = c;
    g.fill();
    g.lineWidth = 3 * u;
    g.strokeStyle = "#fff";
    g.stroke();
  }
  g.restore();
}

/* ---------- Did moving help? */

const PAID: Record<Turn["after"]["paid"], [string, (l: TLook) => string]> = {
  better: ["BETTER", (l) => l.hit],
  same: ["SAME", (l) => l.gold],
  worse: ["WORSE", (l) => l.miss],
};

export function tellPaid(
  h: HudCtx,
  L: Lay,
  R: Room,
  look: TLook,
  f: TFilm,
  p: Extract<Part, { id: "paid" }>,
  sec: number,
) {
  const { g, u } = h;
  const len = p.b - p.a;
  const age = sec - p.a;
  const k = ramp(0, 0.35, age) * (1 - ramp(len - 0.28, len, age));
  if (k <= 0) return;
  const B = R.told;
  g.save();
  g.globalAlpha = k;
  shade(h, "top", B.y + 210 * u, 0.86);
  const n = f.turns.length;
  pill(h, movedText(f), B.x, B.y + 6 * u, 29, look.scan, { dot: true });
  txt(h, "DID MOVING HELP?", B.x, B.y + 142 * u, 96, h.ink, { max: B.w });
  // The newest moves, when a day had more than fit.
  const rows = f.turns.slice(-ROWS);
  const H = ROW(n) * u;
  const gap = ROW_GAP * u;
  const bottom = R.dock.y + R.dock.h;
  const W = L.shape === "wide" ? Math.min(1120 * u, L.x1 - L.x0) : L.x1 - L.x0;
  const top = bottom - rows.length * (H + gap) + gap;
  shade(h, "bottom", h.h - top + 90 * u, 0.8);
  rows.forEach((t, i) => {
    const kk = pop((age - 0.25 - i * 0.22) / 0.4);
    if (kk <= 0) return;
    const y = top + i * (H + gap);
    const c = look.lane[t.lane];
    const [word, wc] = PAID[t.after.paid];
    const st = clamp01((age - 0.8 - i * 0.3) / 0.45);
    g.save();
    g.globalAlpha = k * kk;
    g.translate((1 - kk) * 80 * u, 0);
    panel(h, L.x0, y, W, H, 22 * u, { edge: alpha(c, 0.5), light: c, a: 0.86 });
    rankBadge(h, t.lane + 1, L.x0 + 46 * u, y + H / 2, 25 * u, c);
    const right = L.x0 + W - 24 * u;
    const ww = 196 * u;
    const x = L.x0 + 88 * u;
    const cw = (right - ww - x) / 2;
    [t.from, t.to].forEach((s, j) => {
      const cx = x + j * cw;
      txt(
        h,
        j
          ? "MOVED TO"
          : `LEFT AT ${timeCT(f.time[Math.round(lookSec(f, t.look) * 30)])}`,
        cx,
        y + 34 * u,
        22,
        j ? c : alpha(h.ink, 0.6),
        { space: 1, max: cw - 20 * u },
      );
      txt(h, s.name, cx, y + 67 * u, 37, j ? h.ink : alpha(h.ink, 0.75), {
        max: cw - 24 * u,
      });
      holds(
        h,
        look,
        j ? t.after.now : t.after.was,
        cx,
        y + H - 17 * u,
        cw - 20 * u,
      );
    });
    if (st > 0)
      stamped(
        h,
        word,
        right - ww / 2 + 6 * u,
        y + H / 2,
        50,
        wc(look),
        st,
        -0.06,
      );
    g.restore();
  });
  g.restore();
}

/** What came near one spot after a move, in icons. */
function holds(
  h: HudCtx,
  look: TLook,
  n: Turn["after"]["was"],
  x: number,
  y: number,
  max: number,
) {
  const { u } = h;
  const got = [
    ["t", n.tor],
    ["w", n.wind],
    ["h", n.hail],
  ] as const;
  if (!got.some(([, n]) => n)) {
    txt(
      h,
      n.closest == null || n.closest > 200
        ? "Nothing near it after"
        : `Nothing after: closest ${n.closest} mi`,
      x,
      y,
      26,
      alpha(h.ink, 0.78),
      { fam: "body", max },
    );
    return;
  }
  for (const [k, n] of got) {
    if (!n) continue;
    icon(h, k, x + 15 * u, y - 10 * u, 32, look.kind[k]);
    x += 38 * u + txt(h, String(n), x + 36 * u, y + 1 * u, 34, h.ink) + 18 * u;
  }
}

/* ---------- Opening and closing */

/** The day's numbers in one row of big figures. */
function figures(
  h: HudCtx,
  look: TLook,
  f: TFilm,
  x: number,
  y: number,
  W: number,
  k: number,
) {
  const { g, u } = h;
  const n = f.day.verdict.nation;
  const looks = f.lanes[0].at.length;
  const cells: { v: number; l: string; c: string; k?: VKind }[] = [
    f.moved
      ? {
          v: f.moved,
          l: f.moved === 1 ? "RETARGET" : "RETARGETS",
          c: look.scan,
        }
      : { v: looks, l: looks === 1 ? "LOOK" : "LOOKS", c: look.scan },
    {
      v: n.tor,
      l: n.tor === 1 ? "TORNADO" : "TORNADOES",
      c: look.kind.t,
      k: "t",
    },
    { v: n.wind, l: "WIND", c: look.kind.w, k: "w" },
    { v: n.hail, l: "HAIL", c: look.kind.h, k: "h" },
  ];
  const cw = W / cells.length;
  cells.forEach((c, i) => {
    const cx = x + cw * i;
    if (i) {
      g.fillStyle = "rgba(255,255,255,0.17)";
      g.fillRect(cx - 16 * u, y - 74 * u, 1.6 * u, 104 * u);
    }
    const kk = clamp01(k * 1.5 - i * 0.14);
    const nw = txt(h, String(upTo(c.v, kk)), cx, y, 100, h.ink, {
      max: cw - 70 * u,
    });
    if (c.k) icon(h, c.k, cx + nw + 32 * u, y - 34 * u, 46, c.c, pop(kk));
    txt(h, c.l, cx + 2 * u, y + 32 * u, 26, c.c, {
      space: 1.2,
      max: cw - 24 * u,
    });
  });
}

export function opening(
  h: HudCtx,
  L: Lay,
  look: TLook,
  f: TFilm,
  sec: number,
  len: number,
  /** The title on one line. */
  flat = L.shape === "wide",
) {
  const k = ramp(0.02, 0.4, sec) * (1 - ramp(len * 0.62, len * 0.82, sec));
  if (k <= 0) return;
  const { g, u } = h;
  const out = ramp(len * 0.62, len * 0.82, sec);
  g.save();
  g.globalAlpha = k;
  shade(h, "bottom", (L.shape === "wide" ? 640 : 760) * u, 0.96);
  g.translate(0, (1 - ramp(0.02, 0.5, sec)) * 60 * u - out * 40 * u);
  const W = Math.min(L.x1 - L.x0, 1000 * u);
  const y = L.y1 - 44 * u;
  figures(h, look, f, L.x0, y, W, (sec - 0.25) / 1.0);
  const date = longDay(f.day.day);
  txt(h, date, L.x0, y - 132 * u, 38, alpha(h.ink, 0.92), { fam: "body" });
  const lines = flat ? ["HOW CLOSE WAS IT?"] : ["HOW CLOSE", "WAS IT?"];
  const size = flat ? 170 : 218;
  let ly = y - 190 * u;
  for (let i = lines.length - 1; i >= 0; i--) {
    const q = pop((sec - 0.05 - i * 0.1) / 0.5);
    g.save();
    g.globalAlpha = k * q;
    g.translate(0, (1 - q) * 50 * u);
    txt(
      h,
      lines[i],
      L.x0 - 4 * u,
      ly,
      size,
      i === lines.length - 1 ? look.gold : h.ink,
      {
        max: W,
      },
    );
    g.restore();
    ly -= size * 0.86 * u;
  }
  ly += (size * 0.86 - size * 0.74 - 40) * u;
  g.beginPath();
  g.arc(L.x0 + 9 * u, ly - 10 * u, 9 * u, 0, TAU);
  g.fillStyle = look.scan;
  g.fill();
  txt(h, "STORM CHASING OUTLOOK", L.x0 + 32 * u, ly, 33, look.scan, {
    space: 4,
  });
  g.restore();
}

/** How the model's moves are counted out loud. */
export const movedText = (f: TFilm) =>
  f.moved === 1
    ? "THE MODEL RETARGETED ONCE"
    : `THE MODEL RETARGETED ${times(f.moved)}`;

/** How far up from the foot the closing words can come. */
export const closingRoom = (L: Lay, f: TFilm) =>
  (f.lanes.length * 104 +
    (L.shape === "wide" ? 90 : 34) +
    Math.min(3, Math.ceil(f.day.verdict.headline.length / 27)) * 82 +
    70) *
  L.u;

export function closing(
  h: HudCtx,
  L: Lay,
  look: TLook,
  f: TFilm,
  age: number,
  /** The grade on its own dial beside the words. */
  dial = true,
) {
  const k = ramp(0, 0.45, age);
  if (k <= 0) return;
  const { g, u } = h;
  const v = f.day.verdict;
  const W = Math.min(L.x1 - L.x0, 1000 * u);
  g.save();
  g.globalAlpha = k;
  shade(h, "bottom", (L.shape === "wide" ? 700 : 800) * u, 0.97);
  g.translate(0, (1 - pop(age / 0.5)) * 60 * u);
  /* Each target's own result, from the bottom up. */
  const H = 92 * u;
  const gap = 12 * u;
  const rows = f.lanes;
  const top = L.y1 - rows.length * (H + gap) + gap;
  rows.forEach((l, i) => {
    const kk = pop((age - 0.45 - i * 0.18) / 0.4);
    if (kk <= 0) return;
    const y = top + i * (H + gap);
    const c = look.lane[i];
    const word = hitWord(l);
    const s = l.best;
    g.save();
    g.globalAlpha = k * kk;
    g.translate((1 - kk) * 70 * u, 0);
    panel(h, L.x0, y, W, H, 20 * u, { edge: alpha(c, 0.5), light: c, a: 0.84 });
    rankBadge(h, i + 1, L.x0 + 44 * u, y + H / 2, 25 * u, c);
    const wc = wordColor(look, word);
    const ww = wide(h, word, 46, { space: 2 });
    txt(h, word, L.x0 + W - 24 * u, y + H / 2 + 16 * u, 46, wc, {
      align: "right",
      space: 2,
    });
    const max = W - 84 * u - 48 * u - ww;
    const been = l.at.filter((q, j) => !j || l.moves[j]?.moved);
    txt(
      h,
      been.length > 1 && been[0].name !== l.end.name
        ? `${been[0].name} to ${l.end.name}`
        : l.end.name,
      L.x0 + 86 * u,
      y + 43 * u,
      40,
      h.ink,
      { max },
    );
    const n = s.to ? Math.round(s.to.mi) : 0;
    const what = s.to
      ? `Closest ${KIND_LONG[s.to.r.k]}: ${s.to.mi < 1 ? "under 1 mile" : `${n} ${n === 1 ? "mile" : "miles"}`} ${s.name === l.end.name ? s.to.dir : `from ${s.name}`}`
      : f.reports.length
        ? "Nothing reported while it was the target"
        : "No storm reports this day";
    txt(h, what, L.x0 + 87 * u, y + 76 * u, 27, alpha(h.ink, 0.84), {
      fam: "body",
      max,
    });
    g.restore();
  });
  /* The day in one line, beside its grade. */
  const D = 210 * u;
  const graded = dial && v.grade != null && !!v.letter;
  const tw = W - (graded ? D + 34 * u : 0);
  const T = fitLines(h, v.headline.toUpperCase(), 82, tw, 3);
  const lh = T.size * 0.98 * u;
  const base = top - 44 * u;
  T.lines.forEach((l, i) =>
    txt(h, l, L.x0, base - (T.lines.length - 1 - i) * lh, T.size, h.ink),
  );
  const ky = base - T.lines.length * lh - 26 * u;
  pill(
    h,
    f.moved ? `RETARGETED ${times(f.moved)}` : "IT KEPT ITS TARGETS",
    L.x0,
    ky - 30 * u,
    28,
    f.moved ? look.scan : look.gold,
    { dot: true },
  );
  if (!dial && v.grade != null)
    txt(
      h,
      `${Math.round(v.grade * pop((age - 0.5) / 0.9))} / 100`,
      L.x0 + W,
      ky + 6 * u,
      50,
      gradeColor(look, v.grade),
      { align: "right", space: 0.6 },
    );
  if (graded)
    gradeDial(
      h,
      look,
      L.x0 + W - D / 2,
      base - D / 2 + 14 * u,
      D / 2,
      v.grade!,
      v.letter!,
      (age - 0.35) / 1.1,
    );
  g.restore();
}

/** Green for a good day, gold for a fair one, red for a poor one. */
export const gradeColor = (look: TLook, n: number) =>
  n >= 80 ? look.hit : n >= 60 ? look.gold : look.miss;

/** The grade as a dial that fills to it. */
export function gradeDial(
  h: HudCtx,
  look: TLook,
  x: number,
  y: number,
  r: number,
  grade: number,
  letter: string,
  k: number,
) {
  if (k <= 0) return;
  const { g, u } = h;
  const c = gradeColor(look, grade);
  const q = pop(k);
  g.save();
  g.globalAlpha *= clamp01(k * 4);
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fillStyle = "rgba(5,8,15,0.88)";
  g.fill();
  g.lineCap = "round";
  g.lineWidth = r * 0.13;
  g.strokeStyle = "rgba(255,255,255,0.13)";
  g.beginPath();
  g.arc(x, y, r * 0.88, 0, TAU);
  g.stroke();
  g.strokeStyle = c;
  g.shadowColor = c;
  g.shadowBlur = 18 * u;
  g.beginPath();
  g.arc(
    x,
    y,
    r * 0.88,
    -Math.PI / 2,
    -Math.PI / 2 + TAU * clamp01(grade / 100) * q,
  );
  g.stroke();
  g.shadowBlur = 0;
  const z = back(clamp01((k - 0.3) / 0.5));
  if (k > 0.3) {
    g.save();
    g.translate(x, y);
    g.scale(z, z);
    txt(h, letter, 0, r * 0.22, (r / u) * 0.98, h.ink, { align: "center" });
    g.restore();
  }
  txt(h, `${Math.round(grade * q)} / 100`, x, y + r * 0.6, (r / u) * 0.27, c, {
    align: "center",
    space: 0.6,
  });
  g.restore();
}

/* ---------- On the map */

/** A target's name standing over its spot. Where it is drawn comes back. */
export function flag(
  h: HudCtx,
  look: TLook,
  s: { lane: number; name: string; note?: string; ghost?: boolean },
  x: number,
  y: number,
  k: number,
  /** Above the spot (1) or under it (-1). */
  side: 1 | -1 = 1,
): Box | null {
  if (k <= 0.01) return null;
  const { g, u } = h;
  const c = look.lane[s.lane];
  const size = s.ghost ? 27 : 36;
  const w = wide(h, s.name, size) + (s.ghost ? 30 : 84) * u;
  const nw = s.note
    ? wide(h, s.note, 23, { fam: "body" }) + (s.ghost ? 30 : 84) * u
    : 0;
  const W = Math.max(w, nw);
  const H = (s.note ? 78 : s.ghost ? 44 : 54) * u;
  const lift = (s.ghost ? 6 : 58) * u;
  const bx = Math.min(h.w - W - 16 * u, Math.max(16 * u, x - W / 2));
  const by = side > 0 ? y - lift - H : y + lift;
  g.save();
  g.globalAlpha *= k;
  const z = back(k);
  g.translate(x, y);
  g.scale(z, z);
  g.translate(-x, -y);
  if (!s.ghost) {
    g.strokeStyle = alpha(c, 0.9);
    g.lineWidth = 3 * u;
    g.beginPath();
    g.moveTo(x, side > 0 ? by + H : by);
    g.lineTo(x, y);
    g.stroke();
  }
  panel(h, bx, by, W, H, (s.note ? 18 : H / u / 2) * u, {
    edge: alpha(c, s.ghost ? 0.4 : 0.95),
    a: s.ghost ? 0.62 : 0.88,
  });
  const tx = bx + (s.ghost ? 15 : 60) * u;
  if (!s.ghost) rankBadge(h, s.lane + 1, bx + 31 * u, by + H / 2, 20 * u, c);
  txt(
    h,
    s.name,
    tx,
    by + (s.note ? 40 : H / u / 2 + size * 0.35) * u,
    size,
    s.ghost ? alpha(h.ink, 0.72) : h.ink,
  );
  if (s.note)
    txt(h, s.note, tx, by + 65 * u, 23, alpha(h.ink, 0.8), { fam: "body" });
  g.restore();
  return { x: bx, y: by, w: W, h: H };
}

/** What the ring is: written once along its near edge. */
export function ringMark(
  h: HudCtx,
  color: string,
  x: number,
  y: number,
  k: number,
) {
  if (k <= 0.01) return;
  const { g, u } = h;
  g.save();
  g.globalAlpha *= k;
  g.font = `800 ${25 * u}px ${h.font.display}`;
  g.textAlign = "center";
  g.lineJoin = "round";
  g.lineWidth = 7 * u;
  g.strokeStyle = "rgba(4,7,13,0.9)";
  g.strokeText("50 MILES", x, y + 9 * u);
  g.fillStyle = color;
  g.fillText("50 MILES", x, y + 9 * u);
  g.restore();
}

/** One storm report on the map: its icon beside a target, a small mark anywhere else. */
export function report(
  h: HudCtx,
  look: TLook,
  kind: VKind,
  x: number,
  y: number,
  near: boolean,
  age: number,
  a: number,
) {
  if (a <= 0.01) return;
  const { g, u } = h;
  const c = look.kind[kind];
  const k = age < 0 ? 1 : back(age / 0.32);
  const was = g.globalAlpha;
  if (age >= 0 && age < 0.75) {
    const q = age / 0.75;
    g.globalAlpha = was * a * (1 - q);
    g.beginPath();
    g.arc(x, y, (8 + pop(q) * (near ? 74 : 34)) * u, 0, TAU);
    g.lineWidth = (near ? 5 : 3) * u * (1 - q * 0.6);
    g.strokeStyle = c;
    g.stroke();
  }
  g.globalAlpha = was * a;
  if (near) {
    const r = (kind === "t" ? 25 : 21) * u * k;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fillStyle = "rgba(5,8,15,0.86)";
    g.fill();
    g.lineWidth = 2.6 * u;
    g.strokeStyle = c;
    g.stroke();
    icon(h, kind, x, y, (kind === "t" ? 33 : 27) * k, c);
  } else if (kind === "t") icon(h, kind, x, y, 25 * k, c);
  else {
    g.beginPath();
    const r = 5.4 * u * k;
    if (kind === "w") g.rect(x - r, y - r, r * 2, r * 2);
    else g.arc(x, y, r, 0, TAU);
    g.fillStyle = c;
    g.fill();
    g.lineWidth = 1.6 * u;
    g.strokeStyle = "rgba(3,5,10,0.85)";
    g.stroke();
  }
  g.globalAlpha = was;
}

/** The line a report inside the ring sends back to its target. */
export function ping(
  h: HudCtx,
  color: string,
  a: { x: number; y: number },
  b: { x: number; y: number },
  age: number,
) {
  if (age < 0 || age > 1.3) return;
  const { g, u } = h;
  const run = pop(age / 0.35);
  const k = 1 - ramp(0.7, 1.3, age);
  g.save();
  g.globalAlpha *= k;
  g.lineCap = "round";
  g.beginPath();
  g.moveTo(b.x, b.y);
  g.lineTo(lerp(b.x, a.x, run), lerp(b.y, a.y, run));
  g.lineWidth = 7 * u;
  g.strokeStyle = alpha(color, 0.25);
  g.stroke();
  g.lineWidth = 2.6 * u;
  g.strokeStyle = color;
  g.setLineDash([9 * u, 9 * u]);
  g.lineDashOffset = -h.sec * 60 * u;
  g.stroke();
  g.restore();
}

/* ---------- Loading */

export type LoadState = {
  p: number;
  have: number;
  want: number;
  map: number;
  trouble: boolean;
  shot: HTMLCanvasElement | null;
  t: number;
  title: string;
  sub: string;
  rows: [name: string, far: string, p: number][];
};

export function loading(h: HudCtx, look: TLook, s: LoadState, k: number) {
  if (k <= 0) return;
  const { g, u, w } = h;
  g.save();
  g.globalAlpha = k;
  g.fillStyle = "#05070d";
  g.fillRect(0, 0, w, h.h);
  if (s.shot) {
    g.globalAlpha = k * 0.35;
    g.drawImage(s.shot, 0, 0, w, h.h);
    g.globalAlpha = k;
  }
  const cx = w / 2;
  const cy = h.h * 0.36;
  const R = Math.min(w, h.h) * 0.23;
  // The two rings turn while the day comes in; the outer one closes as it does.
  for (let i = 0; i < 2; i++) {
    const r = R * (i ? 0.62 : 1);
    g.lineWidth = 2 * u;
    g.strokeStyle = "rgba(255,255,255,0.12)";
    g.beginPath();
    g.arc(cx, cy, r, 0, TAU);
    g.stroke();
    g.lineCap = "round";
    g.lineWidth = (i ? 5 : 8) * u;
    g.strokeStyle = look.lane[i];
    g.beginPath();
    const a = -Math.PI / 2 + (i ? -s.t * 1.7 : 0);
    g.arc(cx, cy, r, a, a + TAU * (i ? 0.3 : Math.max(0.015, s.p)));
    g.stroke();
  }
  const beam = s.t * 2.1;
  for (let i = 0; i < 26; i++) {
    g.beginPath();
    g.moveTo(cx, cy);
    g.arc(cx, cy, R * 0.97, beam - i * 0.034, beam - i * 0.034 + 0.036);
    g.closePath();
    g.fillStyle = alpha(look.scan, 0.2 * (1 - i / 26));
    g.fill();
  }
  txt(h, `${Math.round(s.p * 100)}%`, cx, cy + 30 * u, 92, h.ink, {
    align: "center",
  });
  txt(h, s.title, cx, cy + R + 96 * u, 74, h.ink, {
    align: "center",
    max: w * 0.88,
  });
  txt(h, s.sub, cx, cy + R + 146 * u, 32, alpha(h.ink, 0.78), {
    align: "center",
    fam: "body",
    max: w * 0.88,
  });
  const rw = Math.min(w * 0.76, 800 * u);
  s.rows.forEach(([name, far, p], i) => {
    const x = cx - rw / 2;
    const y = cy + R + (230 + i * 86) * u;
    txt(h, name, x, y, 31, h.ink, { fam: "body" });
    txt(h, far, x + rw, y, 31, h.ink, { fam: "body", align: "right" });
    rr(g, x, y + 17 * u, rw, 9 * u, 4.5 * u);
    g.fillStyle = "rgba(255,255,255,0.13)";
    g.fill();
    if (p > 0) {
      rr(g, x, y + 17 * u, Math.max(9 * u, rw * clamp01(p)), 9 * u, 4.5 * u);
      g.fillStyle = i ? look.lane[1] : look.lane[0];
      g.fill();
    }
  });
  if (s.trouble)
    txt(
      h,
      "The radar archive is slow to answer right now.",
      cx,
      cy + R + (250 + s.rows.length * 86) * u,
      30,
      look.close,
      { align: "center", fam: "body", max: w * 0.88 },
    );
  g.restore();
}

/** A line of plain words near the foot of the map. */
export function notice(h: HudCtx, R: Room, s: string) {
  const { u } = h;
  pill(h, s, h.w / 2, R.cards[0].y - 70 * u, 25, h.ink, { align: "center" });
}

export { partAt };
