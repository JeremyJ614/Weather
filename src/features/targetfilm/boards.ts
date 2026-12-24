import { alpha, rr, type HudCtx } from "@/features/tv/scenes/video/clip";
import type { Lay } from "@/features/chasefilm/hud";
import { clamp01, lerp } from "@/lib/chasefilm/story";
import type { VKind } from "@/lib/chase/verify";
import {
  GAUGES,
  between,
  deltaOf,
  fillOf,
  flaps,
  ringsOf,
  sayValue,
  sumOf,
  turnOf,
  type Blip,
  type Count,
  type DayLine,
  type Flap,
  type Gauge,
  type Slice,
} from "@/lib/targetfilm/board";
import type { Spot, Turn } from "@/lib/targetfilm/story";
import { gradeColor, hourCT, timeCT } from "./hud";
import {
  TAU,
  back,
  easeIO,
  icon,
  milesOf,
  panel,
  pill,
  pop,
  ramp,
  rankBadge,
  stamped,
  txt,
  upTo,
  wide,
  wrap,
  type TLook,
} from "./ink";

/**
 * The instruments of the Data film (ZW5): a board for each target with its score and what the
 * model measured there, the scope its back turns into when storms arrive, the departure board of
 * a retarget, the day's own timeline, the race between staying and moving, and the grade taken
 * apart. Each draws one moment into one box; none of them keeps anything between frames.
 */
export type Box = { x: number; y: number; w: number; h: number };
export type Rooms = {
  /** A line of words on what is happening. */
  strip: Box;
  /** Both boards, one each, the timeline under them, and all of it together. */
  main: Box;
  lane: Box[];
  dock: Box;
  /** The boards and the timeline: what a retarget opens over. */
  full: Box;
  all: Box;
};

export function roomsOf(L: Lay, lanes: number): Rooms {
  const { u, x0, x1, y0, y1 } = L;
  const gap = 14 * u;
  const W = x1 - x0;
  const top = y0 + 98 * u + gap;
  const strip: Box = { x: x0, y: top, w: W, h: 50 * u };
  const dh =
    (L.shape === "tall" ? 290 : L.shape === "portrait" ? 226 : 176) * u;
  const dock: Box = { x: x0, y: y1 - dh, w: W, h: dh };
  const my = strip.y + strip.h + gap;
  const main: Box = { x: x0, y: my, w: W, h: dock.y - gap - my };
  const each = lanes > 1 ? (W - gap) / 2 : W;
  return {
    strip,
    main,
    lane: Array.from({ length: Math.max(1, lanes) }, (_, i) => ({
      x: x0 + (each + gap) * i,
      y: main.y,
      w: each,
      h: main.h,
    })),
    dock,
    full: { x: x0, y: main.y, w: W, h: y1 - main.y },
    all: { x: x0, y: strip.y, w: W, h: y1 - strip.y },
  };
}
export const mix = (a: Box, b: Box, k: number): Box => ({
  x: lerp(a.x, b.x, k),
  y: lerp(a.y, b.y, k),
  w: lerp(a.w, b.w, k),
  h: lerp(a.h, b.h, k),
});
const cut = (b: Box, l: number, t: number, r = l, d = t): Box => ({
  x: b.x + l,
  y: b.y + t,
  w: b.w - l - r,
  h: b.h - t - d,
});
/* ---------- What is happening, in words */

export function strip(
  h: HudCtx,
  b: Box,
  look: TLook,
  s: { say: string; side: string; color: string; age: number },
  k: number,
) {
  if (k <= 0) return;
  const { g, u } = h;
  const q = pop(s.age / 0.35);
  g.save();
  g.globalAlpha = k * q;
  g.translate((1 - q) * -50 * u, 0);
  const y = b.y + b.h / 2;
  g.fillStyle = s.color;
  rr(g, b.x, b.y + 5 * u, 7 * u, b.h - 10 * u, 3.5 * u);
  g.fill();
  const sw = s.side ? wide(h, s.side, 30, { space: 0.6 }) + 24 * u : 0;
  txt(h, s.say, b.x + 24 * u, y + 15 * u, 43, h.ink, {
    max: b.w - 24 * u - sw,
    space: 0.5,
  });
  if (s.side)
    txt(h, s.side, b.x + b.w, y + 12 * u, 30, s.color, {
      align: "right",
      space: 0.6,
    });
  g.restore();
}

/* ---------- One target's board */

/** A board's inside under its heading, and the scope on its back. */
function insideOf(b: Box, u: number) {
  const p = cut(b, 24 * u, 20 * u);
  const small = b.h < 640 * u;
  const name = p.y + (small ? 96 : 104) * u;
  const top = name + 34 * u;
  const body: Box = { x: p.x, y: top, w: p.w, h: p.y + p.h - top };
  return { p, small, name, body };
}
export function scopeAt(b: Box, u: number) {
  const { body: q } = insideOf(b, u);
  const side = q.w > q.h * 1.15;
  const foot = Math.min(226 * u, q.h * 0.34);
  const r =
    (side
      ? Math.min(q.h / 2, q.w * 0.31)
      : Math.min(q.w / 2, (q.h - foot) / 2)) -
    2 * u;
  return {
    x: side ? q.x + r + 2 * u : q.x + q.w / 2,
    y: side ? q.y + q.h / 2 : q.y + r + 2 * u,
    r,
    side,
  };
}

export type BoardState = {
  lane: number;
  spot: Spot;
  /** What it showed before this look, and how far the numbers have rolled over. */
  from: Spot | null;
  count: number;
  /** The place's name on its way in. */
  name: string;
  k: number;
  lit: number;
  /** 0 shows the instruments, 1 the scope on its back. */
  face: number;
  note: string;
  noteColor: string;
  /** How much of each number's change shows, 0 to 1. */
  delta: number;
  scope: ScopeState;
};

export function board(h: HudCtx, b: Box, look: TLook, s: BoardState) {
  if (s.k <= 0) return;
  const { g, u } = h;
  const c = look.lane[s.lane];
  const q = pop(s.k);
  g.save();
  g.globalAlpha *= q * s.lit;
  g.translate(0, (1 - q) * 80 * u);
  const turn = clamp01(s.face);
  if (turn > 0 && turn < 1) {
    // Turns over about its own upright middle, a little darker edge on.
    const z = Math.abs(Math.cos(turn * Math.PI));
    g.translate(b.x + b.w / 2, 0);
    g.scale(Math.max(0.02, z), 1);
    g.translate(-b.x - b.w / 2, 0);
    g.globalAlpha *= 0.55 + 0.45 * z;
  }
  panel(h, b.x, b.y, b.w, b.h, 26 * u, {
    edge: alpha(c, 0.5),
    light: c,
    a: 0.72,
  });
  const { p, small, name: ny, body } = insideOf(b, u);
  /* Who and where. */
  const by = p.y + 22 * u;
  rankBadge(h, s.lane + 1, p.x + 22 * u, by, 22 * u, c);
  txt(h, `TARGET ${s.lane + 1}`, p.x + 56 * u, by + 10 * u, 30, c, {
    space: 1.6,
  });
  if (turn >= 0.5) {
    const v = (s.spot.score / 10).toFixed(1);
    const vw = txt(h, v, p.x + p.w, by + 17 * u, 48, look.gold, {
      align: "right",
    });
    txt(
      h,
      "SCORE",
      p.x + p.w - vw - 12 * u,
      by + 11 * u,
      26,
      alpha(h.ink, 0.7),
      {
        align: "right",
        space: 1,
      },
    );
  } else if (s.note)
    pill(h, s.note, p.x + p.w, by - 19 * u, 24, s.noteColor, {
      align: "right",
      a: 0.5,
    });
  txt(h, s.name, p.x, ny, small ? 54 : 58, h.ink, { max: p.w });
  g.fillStyle = alpha(c, 0.28);
  g.fillRect(p.x, ny + 18 * u, p.w, 1.6 * u);
  if (turn < 0.5) instruments(h, body, look, s);
  else scopeFace(h, b, body, look, s);
  g.restore();
}

/** The front: the score, what kind of day it looked like, and the six things it was made of. */
function instruments(h: HudCtx, b: Box, look: TLook, s: BoardState) {
  const { u } = h;
  const c = look.lane[s.lane];
  const side = b.w > b.h * 1.15;
  const small = b.h < 560 * u;
  const dh = side ? b.h : (small ? 156 : 226) * u;
  const dw = side ? Math.min(b.w * 0.46, 470 * u) : b.w;
  const r = Math.min(dh / 2, side ? dw * 0.27 : 107 * u, 150 * u);
  const score = s.from
    ? lerp(s.from.score, s.spot.score, s.count)
    : s.spot.score * s.count;
  const cy = b.y + (side ? r + 6 * u : dh / 2);
  dial(h, look, b.x + r + 4 * u, cy, r, score, c);
  const risk = s.spot.torn ? `${s.spot.torn}%` : "Under 2%";
  const facts: [string, string][] = [
    ["BEST NEAR", hourCT(Date.parse(s.spot.peak))],
    ["SPC TORNADO RISK", risk],
    ["BUST RISK", `${Math.round(s.spot.bust)}%`],
  ];
  const shown = clamp01(s.count * 1.6);
  const fx = b.x + r * 2 + 34 * u;
  const fw = b.x + dw - fx;
  const fh = (side ? r * 2 : dh) / 3;
  facts.forEach(([l, v], i) => {
    const kk = s.from ? 1 : pop(shown * 1.6 - i * 0.25);
    if (kk <= 0) return;
    const y = cy - (fh * 3) / 2 + fh * i;
    h.g.save();
    h.g.globalAlpha *= kk;
    if (fh < 62 * u) {
      // No room for two lines each: the word and its number side by side.
      const vw = txt(h, v, fx + fw, y + fh / 2 + 13 * u, 38, h.ink, {
        align: "right",
      });
      txt(h, l, fx, y + fh / 2 + 11 * u, 23, alpha(h.ink, 0.72), {
        space: 0.6,
        max: fw - vw - 12 * u,
      });
    } else {
      txt(h, l, fx, y + fh * 0.36, 23, alpha(h.ink, 0.68), {
        space: 0.8,
        max: fw,
      });
      txt(h, v, fx, y + fh * 0.36 + 41 * u, 45, h.ink, { max: fw });
    }
    h.g.restore();
  });
  /* The kind of storm it expected. */
  const my = side ? cy + r + 54 * u : b.y + dh + (small ? 28 : 32) * u;
  txt(h, s.spot.mode, b.x, my, 28, alpha(h.ink, 0.9), {
    fam: "body",
    max: side ? dw - 20 * u : b.w,
  });
  const gb: Box = side
    ? { x: b.x + dw + 26 * u, y: b.y, w: b.w - dw - 26 * u, h: b.h }
    : { x: b.x, y: my + 16 * u, w: b.w, h: b.y + b.h - my - 16 * u };
  gauges(h, gb, look, s);
}

/** A score out of ten in a ring that fills to it. */
export function dial(
  h: HudCtx,
  look: TLook,
  x: number,
  y: number,
  r: number,
  score: number,
  c: string,
) {
  const { g, u } = h;
  const a0 = Math.PI * 0.75;
  const all = Math.PI * 1.5;
  g.save();
  g.lineCap = "round";
  g.lineWidth = r * 0.12;
  g.strokeStyle = "rgba(255,255,255,0.12)";
  g.beginPath();
  g.arc(x, y, r * 0.88, a0, a0 + all);
  g.stroke();
  const k = clamp01(score / 100);
  if (k > 0.004) {
    g.strokeStyle = c;
    g.shadowColor = c;
    g.shadowBlur = 16 * u;
    g.beginPath();
    g.arc(x, y, r * 0.88, a0, a0 + all * k);
    g.stroke();
    g.shadowBlur = 0;
  }
  g.restore();
  txt(h, (score / 10).toFixed(1), x, y + r * 0.27, (r / u) * 0.86, look.gold, {
    align: "center",
  });
  txt(h, "OUT OF 10", x, y + r * 0.66, (r / u) * 0.22, alpha(h.ink, 0.7), {
    align: "center",
    space: 0.8,
  });
}

function gauges(h: HudCtx, b: Box, look: TLook, s: BoardState) {
  const { g, u } = h;
  const c = look.lane[s.lane];
  const H = b.h / GAUGES.length;
  // Where the rows are close together, the letters come down with them.
  const tight = H < 58 * u;
  const z = tight ? 0.84 : Math.min(1, Math.max(0.84, H / (70 * u)));
  GAUGES.forEach((q, i) => {
    const kk = s.from ? 1 : pop(clamp01(s.count * 2.2 - i * 0.16));
    if (kk <= 0) return;
    const y = b.y + H * i;
    const v = between(q, s.from, s.spot, s.count);
    const base = y + H * (tight ? 0.6 : 0.5) + (tight ? 1 : 4) * u;
    g.save();
    g.globalAlpha *= kk;
    const val = sayValue(q, v);
    const uw = q.unit
      ? txt(h, q.unit, b.x + b.w, base, 24 * z, alpha(h.ink, 0.66), {
          align: "right",
          fam: "body",
        }) +
        6 * u
      : 0;
    const vw = txt(h, val, b.x + b.w - uw, base, 41 * z, h.ink, {
      align: "right",
    });
    const nw = txt(h, q.name.toUpperCase(), b.x, base, 27 * z, h.ink, {
      space: 0.6,
    });
    const room = b.w - nw - vw - uw - 30 * u;
    const d = s.from ? deltaOf(q, s.from, s.spot) : "";
    if (s.delta > 0 && d && d !== "same") {
      const up = d[0] === "+";
      g.globalAlpha *= s.delta;
      txt(
        h,
        `${up ? "▲" : "▼"} ${d.slice(1)}`,
        b.x + nw + 16 * u,
        base,
        27 * z,
        up ? look.hit : look.miss,
        { max: room },
      );
      g.globalAlpha /= s.delta || 1;
    } else if (room > 60 * u)
      txt(
        h,
        q.read(s.spot[q.id]),
        b.x + nw + 14 * u,
        base,
        24 * z,
        alpha(h.ink, 0.62),
        { fam: "body", max: room },
      );
    bar(
      h,
      b.x,
      base + (tight ? 8 : 13) * u,
      b.w,
      (tight ? 5 : 9 * z) * u,
      fillOf(q, v),
      c,
    );
    g.restore();
  });
}

function bar(
  h: HudCtx,
  x: number,
  y: number,
  w: number,
  ht: number,
  k: number,
  c: string,
) {
  const { g } = h;
  rr(g, x, y, w, ht, ht / 2);
  g.fillStyle = "rgba(255,255,255,0.11)";
  g.fill();
  if (k <= 0.002) return;
  const len = Math.max(ht, w * k);
  rr(g, x, y, len, ht, ht / 2);
  const q = g.createLinearGradient(x, 0, x + len, 0);
  q.addColorStop(0, alpha(c, 0.42));
  q.addColorStop(1, c);
  g.fillStyle = q;
  g.fill();
}

/* ---------- The scope */

export type ScopeState = {
  /** The film's second. */
  sec: number;
  reach: number;
  lines: [number, number][][];
  blips: Blip[];
  /** Reports count as landed this many seconds after they are sent from the timeline. */
  lag: number;
  got: Count;
  /** It is over: nothing pops or sweeps any more. */
  still: boolean;
};

/** A target from above: rings by the mile, the borders, and every report where it fell. */
export function scope(
  h: HudCtx,
  look: TLook,
  c: string,
  rank: number,
  x: number,
  y: number,
  r: number,
  s: ScopeState,
  o: { names?: boolean } = {},
) {
  const { g, u } = h;
  const z = r / s.reach;
  g.save();
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fillStyle = "rgba(4,8,15,0.82)";
  g.fill();
  g.save();
  g.clip();
  const glow = g.createRadialGradient(x, y, 0, x, y, r);
  glow.addColorStop(0, alpha(c, 0.17));
  glow.addColorStop(0.6, alpha(c, 0.045));
  glow.addColorStop(1, alpha(c, 0));
  g.fillStyle = glow;
  g.fillRect(x - r, y - r, r * 2, r * 2);
  g.lineWidth = 2 * u;
  g.lineJoin = "round";
  g.strokeStyle = alpha(h.ink, 0.34);
  g.beginPath();
  for (const l of s.lines)
    l.forEach(([e, n], i) =>
      i ? g.lineTo(x + e * z, y - n * z) : g.moveTo(x + e * z, y - n * z),
    );
  g.stroke();
  if (!s.still && g.createConicGradient) {
    const a = h.sec * 1.5;
    const q = g.createConicGradient(a, x, y);
    q.addColorStop(0, alpha(look.scan, 0));
    q.addColorStop(0.84, alpha(look.scan, 0));
    q.addColorStop(0.96, alpha(look.scan, 0.07));
    q.addColorStop(0.997, alpha(look.scan, 0.3));
    q.addColorStop(1, alpha(look.scan, 0));
    g.fillStyle = q;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.restore();
  const rings = ringsOf(s.reach);
  for (const mi of rings) {
    const near = mi === 50;
    g.beginPath();
    g.arc(x, y, mi * z, 0, TAU);
    g.lineWidth = (near ? 3 : 1.4) * u;
    g.strokeStyle = near ? c : alpha(h.ink, 0.24);
    g.stroke();
  }
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.lineWidth = 2 * u;
  g.strokeStyle = alpha(c, 0.55);
  g.stroke();
  if (o.names !== false)
    for (const mi of rings) {
      if (mi * z < 34 * u) continue;
      const near = mi === 50;
      const s1 = `${mi} MI`;
      const w = wide(h, s1, 22, { space: 0.4 }) + 12 * u;
      // Down the lower right, off the way north and south.
      const [ax, ay] = [Math.sin(2.5), -Math.cos(2.5)];
      const px = x + ax * mi * z;
      const py = y + ay * mi * z;
      rr(g, px - w / 2, py - 13 * u, w, 26 * u, 8 * u);
      g.fillStyle = "rgba(4,8,15,0.88)";
      g.fill();
      txt(h, s1, px, py + 8 * u, 22, near ? c : alpha(h.ink, 0.72), {
        align: "center",
        space: 0.4,
      });
    }
  /* The closest one so far, tied to its target. */
  const done = s.blips.filter((q) => s.still || s.sec - q.at >= s.lag);
  let best: Blip | null = null;
  let was: Blip | null = null;
  for (const q of done)
    if (!best || q.mi < best.mi) {
      was = best;
      best = q;
    }
  if (best) {
    const age = s.still ? 9 : s.sec - best.at - s.lag;
    const k = easeIO(age / 0.4);
    const [x0, y0] = was ? [was.x, was.y] : [0, 0];
    g.lineCap = "round";
    g.lineWidth = 3.4 * u;
    g.strokeStyle = c;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + lerp(x0, best.x, k) * z, y - lerp(y0, best.y, k) * z);
    g.stroke();
  }
  const pulse = s.still ? 0 : (h.sec * 0.7) % 1;
  if (pulse) {
    g.beginPath();
    g.arc(x, y, (16 + 34 * pulse) * u, 0, TAU);
    g.lineWidth = 2.4 * u;
    g.strokeStyle = alpha(c, 0.6 * (1 - pulse));
    g.stroke();
  }
  const size = Math.min(40, Math.max(24, (r / u) * 0.17));
  for (const kind of ["h", "w", "t"] as const)
    for (const q of done) {
      if (q.k !== kind) continue;
      const age = s.still ? 9 : s.sec - q.at - s.lag;
      const px = x + q.x * z;
      const py = y - q.y * z;
      const near = q.mi <= 50;
      if (age < 0.9) {
        g.beginPath();
        g.arc(px, py, 10 * u + r * 0.24 * pop(age / 0.9), 0, TAU);
        g.lineWidth = 3 * u;
        g.strokeStyle = alpha(look.kind[kind], 0.8 * (1 - age / 0.9));
        g.stroke();
      }
      icon(
        h,
        kind,
        px,
        py,
        size * (near ? 1 : 0.78) * back(clamp01(age / 0.3 + 0.2)),
        look.kind[kind],
        near ? 1 : 0.72,
      );
    }
  rankBadge(h, rank, x, y, 17 * u, c);
  g.restore();
}

/** The back of a board: the scope and what has come of it so far. */
function scopeFace(h: HudCtx, all: Box, b: Box, look: TLook, s: BoardState) {
  const { u } = h;
  const c = look.lane[s.lane];
  const q = scopeAt(all, u);
  scope(h, look, c, s.lane + 1, q.x, q.y, q.r, s.scope);
  const used = q.r * 2 + 4 * u;
  const cb: Box = q.side
    ? { x: b.x + used + 34 * u, y: b.y, w: b.w - used - 34 * u, h: b.h }
    : { x: b.x, y: b.y + used + 8 * u, w: b.w, h: b.h - used - 8 * u };
  counters(h, cb, look, c, s.scope);
}

const KINDS: [VKind, one: string, many: string][] = [
  ["t", "TORNADO", "TORNADOES"],
  ["w", "WIND", "WIND"],
  ["h", "HAIL", "HAIL"],
];
/** Reports inside the ring by kind, and the closest of all. */
export function counters(
  h: HudCtx,
  b: Box,
  look: TLook,
  c: string,
  s: Pick<ScopeState, "got" | "sec" | "blips" | "lag" | "still">,
) {
  const { g, u } = h;
  // Never spread thin: a tall box holds them in its middle.
  const H = Math.min(b.h, 260 * u);
  const top = b.y + (b.h - H) * 0.45;
  const tight = H < 190 * u;
  txt(
    h,
    "WITHIN 50 MILES",
    b.x,
    top + (tight ? 22 : 28) * u,
    25,
    alpha(h.ink, 0.7),
    {
      space: 1.2,
    },
  );
  const cw = b.w / 3;
  const base = tight ? top + 74 * u : top + H * 0.58;
  const size = tight ? 54 : Math.min(84, (H / u) * 0.42);
  KINDS.forEach(([k, one, many], i) => {
    const n = s.got[k];
    const x = b.x + cw * i;
    let fresh = 9;
    if (!s.still)
      for (const q of s.blips)
        if (q.k === k && q.mi <= 50 && s.sec - q.at >= s.lag)
          fresh = Math.min(fresh, s.sec - q.at - s.lag);
    const bump = Math.exp(-fresh * 4.5);
    const on = n > 0;
    const nw = txt(
      h,
      String(n),
      x,
      base,
      size * (1 + bump * 0.2),
      on ? h.ink : alpha(h.ink, 0.4),
    );
    icon(
      h,
      k,
      x + nw + size * 0.38 * u,
      base - size * 0.32 * u,
      size * 0.5 * (1 + bump * 0.3),
      look.kind[k],
      on ? 1 : 0.4,
    );
    if (!tight)
      txt(h, n === 1 ? one : many, x, base + 29 * u, 24, alpha(h.ink, 0.78), {
        space: 0.6,
        max: cw - 12 * u,
      });
  });
  const near = s.got.near;
  const y = top + H - (tight ? 6 : 14) * u;
  g.fillStyle = alpha(c, 0.22);
  g.fillRect(b.x, y - (tight ? 38 : 42) * u, b.w, 1.4 * u);
  txt(h, "CLOSEST", b.x, y, 26, alpha(h.ink, 0.7), { space: 1.2 });
  txt(
    h,
    near == null
      ? "NOTHING YET"
      : `${milesOf(near)} ${near < 1.5 ? "MILE" : "MILES"}`,
    b.x + b.w,
    y + 4 * u,
    near == null ? 30 : 42,
    near == null
      ? alpha(h.ink, 0.6)
      : near <= 25
        ? look.hit
        : near <= 50
          ? look.close
          : h.ink,
    { align: "right" },
  );
}

/* ---------- A retarget */

/** One letter of a departure board, mid-fall. */
function flapCell(
  h: HudCtx,
  f: Flap,
  x: number,
  y: number,
  w: number,
  ht: number,
) {
  if (f.was === " " && f.now === " ") return;
  const { g, u } = h;
  const r = w * 0.13;
  const half = ht / 2;
  const face = (s: string, top: boolean, z: number, dark: number) => {
    g.save();
    g.translate(x, y + half);
    g.scale(1, z);
    g.beginPath();
    g.rect(0, top ? -half : 0, w, half);
    g.clip();
    rr(g, 0, -half, w, ht, r);
    const q = g.createLinearGradient(0, -half, 0, half);
    q.addColorStop(0, "#1d2942");
    q.addColorStop(0.495, "#141d31");
    q.addColorStop(0.505, "#10182a");
    q.addColorStop(1, "#0b1120");
    g.fillStyle = q;
    g.fill();
    if (s !== " ")
      txt(h, s, w / 2, ht * 0.325, (ht / u) * 0.86, h.ink, {
        align: "center",
        max: w * 0.88,
      });
    if (dark > 0) {
      g.fillStyle = `rgba(2,4,9,${dark})`;
      g.fillRect(0, -half, w, ht);
    }
    g.restore();
  };
  if (f.k >= 1 || f.was === f.now) {
    face(f.now, true, 1, 0);
    face(f.now, false, 1, 0);
  } else {
    // Behind: the new top and the old bottom. In front: the flap, first the old top, then the new bottom.
    face(f.now, true, 1, 0.3 * (1 - f.k));
    face(f.was, false, 1, 0.45 * f.k);
    const z = Math.cos(f.k * Math.PI);
    if (z > 0) face(f.was, true, Math.max(0.02, z), 0.4 * (1 - z));
    else face(f.now, false, Math.max(0.02, -z), 0.4 * (1 + z));
  }
  g.fillStyle = "rgba(1,3,8,0.9)";
  g.fillRect(x, y + half - 1.2 * u, w, 2.4 * u);
}
/** A name on the departure board, as large as `b` allows. */
export function flapBoard(h: HudCtx, b: Box, list: Flap[]) {
  const n = Math.max(1, list.length);
  const w = Math.min(b.w / n, b.h * 0.66);
  const ht = Math.min(b.h, w * 1.62);
  const y = b.y + (b.h - ht) / 2;
  list.forEach((f, i) =>
    flapCell(h, f, b.x + i * w, y, w - Math.max(2, w * 0.07), ht),
  );
  return { w: w * n, h: ht, y };
}

export type MoveState = {
  lane: number;
  from: Spot;
  to: Spot;
  mi: number;
  dir: string;
  why: string;
  /** Seconds since it began, and how long it has. */
  age: number;
  len: number;
  /** How far the board has grown to its full size, 0 to 1. */
  grow: number;
};

/** The board of a target that has just been sent somewhere else, grown over both. */
export function retarget(h: HudCtx, b: Box, look: TLook, L: Lay, s: MoveState) {
  const { g, u } = h;
  const c = look.lane[s.lane];
  const T = (a: number, d: number) => clamp01((s.age / s.len - a) / d);
  const tall = b.h / (820 * u);
  const z = Math.min(1.12, Math.max(0.74, tall));
  g.save();
  panel(h, b.x, b.y, b.w, b.h, 28 * u, {
    edge: alpha(look.scan, 0.75),
    light: c,
    a: lerp(0.8, 0.94, s.grow),
  });
  // Its name is on it as it grows; everything has gone by the time it folds away.
  const in1 =
    s.age > s.len / 2 ? ramp(0.35, 0.85, s.grow) : ramp(0.08, 0.4, s.grow);
  if (in1 <= 0) return g.restore();
  g.beginPath();
  g.rect(b.x, b.y, b.w, b.h);
  g.clip();
  g.globalAlpha *= in1;
  const p = cut(b, 28 * u, 22 * u * z);
  /* Which target, and how far it went. */
  const by = p.y + 24 * u;
  rankBadge(h, s.lane + 1, p.x + 24 * u, by, 24 * u, c);
  const tw = txt(h, `TARGET ${s.lane + 1}`, p.x + 62 * u, by + 13 * u, 38, c, {
    space: 1.4,
  });
  txt(
    h,
    "NEW TARGET",
    p.x + 62 * u + tw + 22 * u,
    by + 12 * u,
    32,
    alpha(h.ink, 0.72 * T(0.34, 0.08)),
    { space: 1.4 },
  );
  const fb: Box = { x: p.x, y: p.y + 58 * u * z, w: p.w, h: 126 * u * z };
  const a = s.from.name.toUpperCase();
  const d = s.to.name.toUpperCase();
  const begin = s.len * 0.13;
  // The letters are always in place by a little over a third of the way.
  const most = Math.max(a.length, d.length) * 0.03 + 0.52;
  const speed = Math.max(1, most / (s.len * 0.27));
  const fl = flapBoard(h, fb, flaps(a, d, s.age - begin, speed));
  const under = fl.y + fl.h + 40 * u * z;
  const kk = T(0.3, 0.1);
  if (kk > 0) {
    g.save();
    g.globalAlpha *= kk;
    const lw = txt(h, "LEFT", p.x, under, 27, alpha(h.ink, 0.6), {
      space: 1.2,
    });
    const nw = txt(
      h,
      s.from.name,
      p.x + lw + 14 * u,
      under + 1 * u,
      34,
      alpha(h.ink, 0.72),
    );
    g.fillStyle = alpha(look.miss, 0.9);
    g.fillRect(
      p.x + lw + 10 * u,
      under - 11 * u,
      (nw + 8 * u) * pop(T(0.32, 0.12)),
      3 * u,
    );
    g.restore();
  }
  const top = under + 22 * u * z;
  const flat = L.shape === "wide";
  const rest: Box = { x: p.x, y: top, w: p.w, h: p.y + p.h - top };
  const text = s.why
    ? wrap(h, s.why, 28, flat ? p.w * 0.47 : p.w, 4, { fam: "body" })
    : [];
  const wh = text.length ? (text.length * 36 + 14) * u : 0;
  const left: Box = flat
    ? { ...rest, w: rest.w * 0.47 }
    : { ...rest, h: Math.min(196 * u * z, rest.h * 0.32) };
  const mb: Box = flat ? { ...left, h: left.h - wh } : left;
  compass(h, look, c, mb, s, T);
  const table: Box = flat
    ? { x: rest.x + rest.w * 0.51, y: rest.y, w: rest.w * 0.49, h: rest.h }
    : {
        x: rest.x,
        y: left.y + left.h + 12 * u,
        w: rest.w,
        h: rest.h - left.h - 12 * u - wh,
      };
  dumbbells(h, look, c, table, s, T);
  const wk = T(0.44, 0.1);
  if (text.length && wk > 0) {
    g.save();
    g.globalAlpha *= wk;
    const y = p.y + p.h - (text.length - 1) * 36 * u - 6 * u;
    text.forEach((l, i) =>
      txt(h, l, p.x, y + i * 36 * u, 28, alpha(h.ink, 0.94), {
        fam: "body",
        max: flat ? p.w * 0.47 : p.w,
      }),
    );
    g.restore();
  }
  g.restore();
}

/** Which way and how far, and what that did to the score. */
function compass(
  h: HudCtx,
  look: TLook,
  c: string,
  b: Box,
  s: MoveState,
  T: (a: number, d: number) => number,
) {
  const { g, u } = h;
  const k = T(0.16, 0.12);
  if (k <= 0) return;
  g.save();
  g.globalAlpha *= pop(k);
  const r = Math.min(b.h / 2 - 2 * u, 104 * u);
  const x = b.x + r + 2 * u;
  const y = b.y + b.h / 2;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fillStyle = "rgba(4,8,15,0.8)";
  g.fill();
  g.lineWidth = 2 * u;
  g.strokeStyle = alpha(c, 0.55);
  g.stroke();
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU;
    const big = i % 6 === 0;
    const r1 = r * (big ? 0.84 : 0.91);
    g.beginPath();
    g.moveTo(x + Math.sin(a) * r1, y - Math.cos(a) * r1);
    g.lineTo(x + Math.sin(a) * r * 0.965, y - Math.cos(a) * r * 0.965);
    g.lineWidth = (big ? 3 : 1.6) * u;
    g.strokeStyle = alpha(h.ink, big ? 0.7 : 0.32);
    g.stroke();
  }
  (["N", "E", "S", "W"] as const).forEach((n, i) => {
    const a = (i / 4) * TAU;
    txt(
      h,
      n,
      x + Math.sin(a) * r * 0.68,
      y - Math.cos(a) * r * 0.68 + (r / u) * 0.085 * u,
      (r / u) * 0.24,
      alpha(h.ink, n === "N" ? 0.95 : 0.6),
      { align: "center" },
    );
  });
  // The needle swings past its mark and settles.
  const q = T(0.2, 0.26);
  const swing = Math.exp(-6 * q) * Math.cos(11 * q);
  g.save();
  g.translate(x, y);
  g.rotate((turnOf(s.dir) - 250 * swing) * (Math.PI / 180));
  g.shadowColor = c;
  g.shadowBlur = 14 * u;
  g.fillStyle = c;
  g.beginPath();
  g.moveTo(0, -r * 0.8);
  g.lineTo(r * 0.17, r * 0.1);
  g.lineTo(0, 0);
  g.lineTo(-r * 0.17, r * 0.1);
  g.closePath();
  g.fill();
  g.shadowBlur = 0;
  g.fillStyle = alpha(h.ink, 0.35);
  g.beginPath();
  g.moveTo(0, r * 0.5);
  g.lineTo(r * 0.1, 0);
  g.lineTo(-r * 0.1, 0);
  g.closePath();
  g.fill();
  g.restore();
  g.beginPath();
  g.arc(x, y, r * 0.075, 0, TAU);
  g.fillStyle = h.ink;
  g.fill();

  const x1 = b.x + r * 2 + 30 * u;
  const fw = b.x + b.w - x1;
  const half = fw * 0.42;
  const big = Math.min(112, (b.h / u) * 0.6);
  const base = y + big * 0.2 * u;
  const n = String(Math.round(s.mi * easeIO(T(0.2, 0.26))));
  txt(h, "MOVED", x1, base - big * 0.76 * u, 26, alpha(h.ink, 0.66), {
    space: 1.2,
  });
  const room = half - 10 * u;
  txt(h, n, x1, base, big, h.ink, { max: room });
  txt(
    h,
    `${s.mi === 1 ? "MILE" : "MILES"} ${s.dir}`,
    x1,
    base + 38 * u,
    34,
    c,
    { max: room, space: 0.6 },
  );
  /* The score before and after, and what else changed. */
  const x2 = x1 + half + 6 * u;
  const w2 = b.x + b.w - x2;
  const sk = T(0.3, 0.2);
  const old = (s.from.score / 10).toFixed(1);
  const now = (lerp(s.from.score, s.to.score, easeIO(sk)) / 10).toFixed(1);
  txt(h, "CHASE SCORE", x2, base - big * 0.76 * u, 26, alpha(h.ink, 0.66), {
    space: 1.2,
  });
  const ow = txt(h, old, x2, base, big * 0.62, alpha(h.ink, 0.5));
  arrow(h, x2 + ow + 16 * u, base - big * 0.22 * u, 46 * u, look.scan);
  txt(h, now, x2 + ow + 78 * u, base, big, look.gold, {
    max: w2 - ow - 78 * u,
  });
  const say = `Best near ${hourCT(Date.parse(s.to.peak))}, bust risk ${Math.round(s.to.bust)}%`;
  txt(h, say, x2, base + 37 * u, 26, alpha(h.ink, 0.84), {
    fam: "body",
    max: w2,
  });
  g.restore();
}

export function arrow(
  h: HudCtx,
  x: number,
  y: number,
  w: number,
  c: string,
  size = 1,
) {
  const { g, u } = h;
  g.strokeStyle = c;
  g.lineWidth = 4.4 * u * size;
  g.lineCap = "round";
  g.lineJoin = "round";
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x + w, y);
  g.moveTo(x + w - 13 * u * size, y - 11 * u * size);
  g.lineTo(x + w, y);
  g.lineTo(x + w - 13 * u * size, y + 11 * u * size);
  g.stroke();
}

/** Each thing it weighed: where the old spot stood on its scale, and the new one. */
function dumbbells(
  h: HudCtx,
  look: TLook,
  c: string,
  b: Box,
  s: MoveState,
  T: (a: number, d: number) => number,
) {
  const { g, u } = h;
  const H = b.h / GAUGES.length;
  const z = Math.min(1.1, Math.max(0.74, H / (54 * u)));
  const names = Math.max(
    ...GAUGES.map((q) => wide(h, q.name.toUpperCase(), 27 * z, { space: 0.6 })),
  );
  const vw = 350 * u * Math.min(1, z + 0.04);
  const x0 = b.x + names + 26 * u;
  const x1 = b.x + b.w - vw - 26 * u;
  GAUGES.forEach((q: Gauge, i) => {
    const k = T(0.3 + i * 0.035, 0.09);
    if (k <= 0) return;
    const run = easeIO(T(0.36 + i * 0.035, 0.16));
    const y = b.y + H * (i + 0.5);
    g.save();
    g.globalAlpha *= k;
    const base = y + 10 * u * z;
    txt(h, q.name.toUpperCase(), b.x, base, 27 * z, h.ink, { space: 0.6 });
    const at = (v: number) => lerp(x0, x1, fillOf(q, v));
    rr(g, x0, y - 2 * u, x1 - x0, 4 * u, 2 * u);
    g.fillStyle = "rgba(255,255,255,0.13)";
    g.fill();
    const xa = at(s.from[q.id]);
    const xb = lerp(xa, at(s.to[q.id]), run);
    g.lineCap = "round";
    g.lineWidth = 8 * u;
    g.strokeStyle = alpha(c, 0.55);
    g.beginPath();
    g.moveTo(xa, y);
    g.lineTo(xb, y);
    g.stroke();
    g.beginPath();
    g.arc(xa, y, 9 * u, 0, TAU);
    g.fillStyle = "#0a101c";
    g.fill();
    g.lineWidth = 3 * u;
    g.strokeStyle = alpha(h.ink, 0.66);
    g.stroke();
    g.beginPath();
    g.arc(xb, y, 11 * u, 0, TAU);
    g.fillStyle = c;
    g.fill();
    g.lineWidth = 3 * u;
    g.strokeStyle = "#0a101c";
    g.stroke();
    const xv = b.x + b.w - vw;
    txt(
      h,
      sayValue(q, s.from[q.id]),
      xv + 86 * u,
      base,
      30 * z,
      alpha(h.ink, 0.56),
      { align: "right", max: 86 * u },
    );
    arrow(h, xv + 98 * u, y, 26 * u, alpha(h.ink, 0.5), 0.6);
    txt(
      h,
      sayValue(q, lerp(s.from[q.id], s.to[q.id], run)),
      xv + 138 * u,
      base + 2 * u,
      40 * z,
      h.ink,
      { max: 96 * u },
    );
    const d = deltaOf(q, s.from, s.to);
    const dk = T(0.46 + i * 0.03, 0.08);
    if (dk > 0) {
      g.globalAlpha *= dk;
      const up = d[0] === "+";
      txt(
        h,
        d === "same" ? "SAME" : `${up ? "▲" : "▼"} ${d.slice(1)}`,
        b.x + b.w,
        base,
        29 * z,
        d === "same" ? alpha(h.ink, 0.6) : up ? look.hit : look.miss,
        { align: "right", max: 108 * u },
      );
    }
    g.restore();
  });
}

/* ---------- The day on one line */

/** Where a moment stands on the timeline, and the middle of a bar's top. */
export function lineX(b: Box, d: DayLine, u: number, t: number) {
  const x0 = b.x + 26 * u;
  const w = b.w - 52 * u;
  return x0 + w * clamp01((t - d.from) / (d.to - d.from));
}
export const lineFoot = (b: Box, u: number) => b.y + b.h - 46 * u;
/** How tall `n` reports stand. */
export const lineUp = (b: Box, d: DayLine, u: number, n: number) =>
  ((lineFoot(b, u) - b.y - 66 * u) * n) / d.most;

export function timeline(
  h: HudCtx,
  b: Box,
  look: TLook,
  d: DayLine,
  s: {
    t: number;
    /** 0 to 1: how much of each bar has been filled in, whatever the clock says. */
    full: number;
    ticks: number[];
  },
  k: number,
) {
  if (k <= 0) return;
  const { g, u } = h;
  g.save();
  g.globalAlpha *= pop(k);
  g.translate(0, (1 - pop(k)) * 70 * u);
  panel(h, b.x, b.y, b.w, b.h, 24 * u, { a: 0.76 });
  const x0 = b.x + 26 * u;
  const W = b.w - 52 * u;
  const y = lineFoot(b, u);
  /* What the bars are. */
  txt(h, "STORM REPORTS", x0, b.y + 38 * u, 26, alpha(h.ink, 0.8), {
    space: 1.2,
  });
  let lx = b.x + b.w - 26 * u;
  for (const [kind, , name] of [...KINDS].reverse()) {
    lx -= txt(h, name, lx, b.y + 38 * u, 25, alpha(h.ink, 0.8), {
      align: "right",
      space: 0.6,
    });
    lx -= 22 * u;
    rr(g, lx, b.y + 21 * u, 14 * u, 18 * u, 4 * u);
    g.fillStyle = look.kind[kind];
    g.fill();
    lx -= 20 * u;
  }
  const sw = wide(h, "STORM REPORTS", 26, { space: 1.2 });
  txt(
    h,
    "Bright: within 50 miles of a target",
    x0 + sw + 18 * u,
    b.y + 37 * u,
    23,
    alpha(h.ink, 0.62),
    { fam: "body", max: lx - x0 - sw - 26 * u },
  );
  const bw = (W * d.step) / (d.to - d.from);
  for (const q of d.bins) {
    const n = q.n.t + q.n.w + q.n.h;
    if (!n) continue;
    const x = lineX(b, d, u, q.t) + Math.min(1.5 * u, bw * 0.08);
    const w = Math.max(3 * u, bw - Math.min(3 * u, bw * 0.16));
    const on = Math.max(s.full, clamp01((s.t - q.t) / d.step));
    let base = y - 4 * u;
    for (const [kind] of KINDS) {
      if (!q.n[kind]) continue;
      // What fell beside a target stands at the foot of its color, bright; the rest is dim.
      for (const [m, bright] of [
        [q.near[kind], true],
        [q.n[kind] - q.near[kind], false],
      ] as const) {
        if (!m) continue;
        const ht = lineUp(b, d, u, m);
        const r = Math.min(3 * u, w / 3, ht / 3);
        rr(g, x, base - ht + 1 * u, w, Math.max(1, ht - 1.6 * u), r);
        g.fillStyle = alpha(look.kind[kind], 0.14);
        g.fill();
        if (on > 0) {
          g.save();
          g.beginPath();
          g.rect(x, base - ht, w * on, ht);
          g.clip();
          rr(g, x, base - ht + 1 * u, w, Math.max(1, ht - 1.6 * u), r);
          g.fillStyle = alpha(look.kind[kind], bright ? 1 : 0.42);
          g.fill();
          g.restore();
        }
        base -= ht;
      }
    }
  }
  /* When the model said each target would be at its best. */
  const word = "EXPECTED PEAK";
  const ww = wide(h, word, 21, { space: 0.4 });
  const tops = d.peaks
    .flatMap((t, i) => (t == null ? [] : [{ i, x: lineX(b, d, u, t) }]))
    .sort((a, b) => a.x - b.x);
  const py = b.y + 66 * u;
  let free = -1e9;
  tops.forEach(({ i, x }, n) => {
    const c = look.lane[i];
    const next = tops[n + 1];
    // Two at one hour stand side by side.
    const twin = n > 0 && x - tops[n - 1].x < 28 * u;
    const px = twin ? tops[n - 1].x + 28 * u : x;
    g.fillStyle = alpha(c, 0.7);
    g.fillRect(x + (twin ? 1.4 : -1.2) * u, py, 2.4 * u, y - py);
    const alone = !next || next.x - x > ww + 62 * u;
    const left = alone && px + ww + 40 * u > b.x + b.w - 20 * u;
    if (alone && (!left || px - ww - 40 * u > free))
      txt(
        h,
        word,
        px + (left ? -20 : 20) * u,
        py + 8 * u,
        21,
        alpha(h.ink, 0.8),
        {
          align: left ? "right" : "left",
          space: 0.4,
        },
      );
    rankBadge(h, i + 1, px, py, 13 * u, c);
    free = px + 20 * u;
  });
  /* The hours. */
  rr(g, x0, y - 2 * u, W, 4 * u, 2 * u);
  g.fillStyle = "rgba(255,255,255,0.2)";
  g.fill();
  const px = lineX(b, d, u, s.t);
  if (px > x0 + 2 * u) {
    rr(g, x0, y - 2 * u, px - x0, 4 * u, 2 * u);
    g.fillStyle = look.gold;
    g.fill();
  }
  let last = -1e9;
  for (const ms of s.ticks) {
    const x = lineX(b, d, u, ms);
    if (x - last < 82 * u || x < x0 + 22 * u || x > x0 + W - 22 * u) continue;
    last = x;
    g.fillStyle = "rgba(255,255,255,0.36)";
    g.fillRect(x - 0.8 * u, y + 7 * u, 1.6 * u, 6 * u);
    txt(h, hourCT(ms), x, y + 34 * u, 23, alpha(h.ink, 0.74), {
      align: "center",
      fam: "body",
    });
  }
  /* Every look; a retarget stands out. */
  for (const q of d.looks) {
    const x = lineX(b, d, u, q.t);
    const on = s.t >= q.t - 1;
    const c = q.turns ? look.scan : h.ink;
    const r = (q.turns ? 13 : 8) * u;
    if (q.turns) {
      g.fillStyle = alpha(c, on ? 0.8 : 0.28);
      g.fillRect(x - 1 * u, b.y + 62 * u, 2 * u, y - b.y - 62 * u);
    }
    g.save();
    g.translate(x, y);
    g.rotate(Math.PI / 4);
    g.fillStyle = on ? c : "#0a0f1a";
    g.strokeStyle = on ? "#05080f" : alpha(c, 0.7);
    g.lineWidth = 2.4 * u;
    g.beginPath();
    g.rect(-r / 1.42, -r / 1.42, (r * 2) / 1.42, (r * 2) / 1.42);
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

/* ---------- Did moving help? */

const PAID: Record<Turn["after"]["paid"], [string, (l: TLook) => string]> = {
  better: ["BETTER", (l) => l.hit],
  same: ["SAME", (l) => l.gold],
  worse: ["WORSE", (l) => l.miss],
};
export type Race = {
  turn: Turn;
  /** The look's own time. */
  at: number;
  was: ScopeState;
  now: ScopeState;
};

/** Every retarget: what the old spot saw after it, beside what the new one did. */
export function race(
  h: HudCtx,
  b: Box,
  look: TLook,
  rows: Race[],
  s: { age: number; len: number; title: string; kick: string },
) {
  const { g, u } = h;
  const k = ramp(0, 0.35, s.age) * (1 - ramp(s.len - 0.28, s.len, s.age));
  if (k <= 0) return;
  g.save();
  g.globalAlpha = k;
  pill(h, s.kick, b.x, b.y + 2 * u, 28, look.scan, { dot: true });
  txt(h, s.title, b.x, b.y + 132 * u, 92, h.ink, { max: b.w });
  const top = b.y + 160 * u;
  const gap = 14 * u;
  const n = rows.length;
  const cols = b.w > 1300 * u && n > 1 ? 2 : 1;
  const lines = Math.ceil(n / cols);
  const H = Math.min(
    (b.y + b.h - top - gap * (lines - 1)) / lines,
    cols > 1 || b.w > 1300 * u ? 700 * u : 900 * u,
  );
  const W = (b.w - gap * (cols - 1)) / cols;
  rows.forEach((r, i) => {
    const kk = pop((s.age - 0.2 - i * 0.14) / 0.4);
    if (kk <= 0) return;
    const q: Box = {
      x: b.x + (i % cols) * (W + gap),
      y: top + Math.floor(i / cols) * (H + gap),
      w: W,
      h: H,
    };
    const st = clamp01((s.age - s.len * 0.66 - i * 0.14) / 0.45);
    g.save();
    g.globalAlpha = k * kk;
    g.translate((1 - kk) * 80 * u, 0);
    rival(h, q, look, r, st);
    g.restore();
  });
  g.restore();
}

function rival(h: HudCtx, b: Box, look: TLook, r: Race, st: number) {
  const { g, u } = h;
  const t = r.turn;
  const c = look.lane[t.lane];
  const [word, wc] = PAID[t.after.paid];
  panel(h, b.x, b.y, b.w, b.h, 24 * u, {
    edge: alpha(c, 0.5),
    light: c,
    a: 0.76,
  });
  const p = cut(b, 22 * u, 16 * u);
  const big = b.h > 250 * u;
  const by = p.y + 22 * u;
  rankBadge(h, t.lane + 1, p.x + 21 * u, by, 21 * u, c);
  const when = `TARGET ${t.lane + 1} AT ${timeCT(r.at)}`;
  txt(h, when, p.x + 54 * u, by + 10 * u, 29, c, { space: 1 });
  const stamp = () => {
    if (st > 0)
      stamped(h, word, p.x + p.w - 98 * u, by + 9 * u, 46, wc(look), st, -0.05);
  };
  const top = by + (big ? 34 : 24) * u;
  const body: Box = { x: p.x, y: top, w: p.w, h: p.y + p.h - top };
  const cw = (body.w - 40 * u) / 2;
  [t.from, t.to].forEach((spot, j) => {
    const s = j ? r.now : r.was;
    const x = body.x + j * (cw + 40 * u);
    const col = j ? c : alpha(h.ink, 0.72);
    const label = j ? "WHERE IT WENT" : "IF IT HAD STAYED";
    const near = s.got.near;
    const far =
      near == null
        ? "Nothing after"
        : near < 1
          ? "Under a mile"
          : `${Math.round(near)} ${Math.round(near) === 1 ? "mile" : "miles"}`;
    if (!big) {
      // Only room for the words and the numbers.
      txt(
        h,
        spot.name,
        x,
        body.y + body.h * 0.42,
        36,
        j ? h.ink : alpha(h.ink, 0.72),
        {
          max: cw,
        },
      );
      marks(h, look, s, x, body.y + body.h - 6 * u, cw, 32);
      return;
    }
    const tall = body.h > cw * 0.98;
    const mid = !tall && body.h > cw * 0.66;
    const head = tall ? 96 * u : mid ? 84 * u : 0;
    const rad = tall
      ? Math.min(cw / 2, (body.h - 216 * u) / 2)
      : mid
        ? Math.min((body.h - head) / 2, (cw - 128 * u) / 2)
        : Math.min(body.h / 2, cw * 0.25);
    const cx = tall ? x + cw / 2 : x + rad;
    const cy = tall || mid ? body.y + head + rad : body.y + body.h / 2;
    const tx = tall || mid ? x : x + rad * 2 + 20 * u;
    const tw = tall || mid ? cw : cw - rad * 2 - 20 * u;
    const ty = tall || mid ? body.y + 26 * u : cy - rad * 0.62;
    txt(h, label, tx, ty, 24, col, { space: 0.8, max: tw });
    txt(
      h,
      spot.name,
      tx,
      ty + 46 * u,
      tall ? 50 : 44,
      j ? h.ink : alpha(h.ink, 0.78),
      { max: tw },
    );
    scope(h, look, j ? c : "#9aa7bd", t.lane + 1, cx, cy, rad - 2 * u, s, {
      names: rad > 120 * u,
    });
    if (mid) {
      // Beside the scope: one line for each kind, and how close the closest came.
      const mx = x + rad * 2 + 22 * u;
      const step = Math.min(58 * u, rad * 0.42);
      KINDS.forEach(([k], m) => {
        const n = s.got[k];
        const y = cy - rad + (m + 0.8) * step;
        icon(h, k, mx + 17 * u, y - 14 * u, 36, look.kind[k], n ? 1 : 0.38);
        txt(h, String(n), mx + 46 * u, y, 46, n ? h.ink : alpha(h.ink, 0.42));
      });
      const y = cy + rad * 0.52;
      txt(h, "CLOSEST", mx, y, 23, alpha(h.ink, 0.66), {
        space: 0.8,
        max: x + cw - mx,
      });
      txt(h, far, mx, y + 38 * u, 34, h.ink, { max: x + cw - mx });
      return;
    }
    const my = tall ? cy + rad + 62 * u : ty + 104 * u;
    marks(h, look, s, tx, my, tw, tall ? 60 : 40);
    txt(
      h,
      near == null ? "Nothing reported after" : `Closest: ${far.toLowerCase()}`,
      tx,
      my + (tall ? 42 : 38) * u,
      tall ? 30 : 27,
      alpha(h.ink, 0.86),
      { fam: "body", max: tw },
    );
  });
  if (big) {
    const x = body.x + cw + 20 * u;
    g.fillStyle = alpha(h.ink, 0.14);
    g.fillRect(x - 0.8 * u, body.y + 10 * u, 1.6 * u, body.h - 20 * u);
  }
  stamp();
}

/** What came inside the ring, in icons. */
function marks(
  h: HudCtx,
  look: TLook,
  s: ScopeState,
  x: number,
  y: number,
  max: number,
  size: number,
) {
  const { u } = h;
  if (!sumOf(s.got)) {
    txt(h, "0", x, y, size, alpha(h.ink, 0.5));
    txt(
      h,
      "within 50 miles",
      x + size * 0.72 * u,
      y - 2 * u,
      size * 0.52,
      alpha(h.ink, 0.62),
      { fam: "body", max: max - size * 0.8 * u },
    );
    return;
  }
  let at = x;
  for (const [k] of KINDS) {
    const n = s.got[k];
    if (!n) continue;
    icon(
      h,
      k,
      at + size * 0.4 * u,
      y - size * 0.34 * u,
      size * 0.78,
      look.kind[k],
    );
    at += size * 0.92 * u;
    at += txt(h, String(n), at, y, size, h.ink) + size * 0.42 * u;
  }
}

/* ---------- The grade, taken apart */

/** Every part as its own arc: as long as it weighs, filled as far as it scored. */
export function gradeRing(
  h: HudCtx,
  look: TLook,
  x: number,
  y: number,
  r: number,
  parts: Slice[],
  s: {
    grade: number;
    letter: string;
    /** 0 to 1 for each part as it is added. */
    in: number[];
    k: number;
    /** 0 to 1 as the letter lands. */
    done: number;
  },
) {
  if (s.k <= 0) return;
  const { g, u } = h;
  g.save();
  g.globalAlpha *= clamp01(s.k);
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fillStyle = "rgba(4,8,15,0.8)";
  g.fill();
  const w = r * 0.17;
  const rr1 = r - w / 2 - 4 * u;
  const pad = 0.012 * TAU;
  let sum = 0;
  parts.forEach((p, i) => {
    const a = -Math.PI / 2 + p.a * TAU + pad / 2;
    const b = -Math.PI / 2 + p.b * TAU - pad / 2;
    const k = pop(s.in[i] ?? 0);
    const c = gradeColor(look, p.score);
    sum += p.points * k;
    g.lineCap = "butt";
    g.lineWidth = w;
    g.strokeStyle = "rgba(255,255,255,0.1)";
    g.beginPath();
    g.arc(x, y, rr1, a, b);
    g.stroke();
    const e = a + (b - a) * clamp01(p.score / 100) * k;
    if (e - a < 0.004) return;
    g.strokeStyle = c;
    g.shadowColor = c;
    g.shadowBlur = 14 * u * (1 + 1.6 * Math.max(0, 1 - Math.abs(k - 0.7) * 3));
    g.beginPath();
    g.arc(x, y, rr1, a, e);
    g.stroke();
    g.shadowBlur = 0;
  });
  const c = gradeColor(look, s.grade);
  const z = back(clamp01(s.done));
  if (s.done > 0) {
    g.save();
    g.translate(x, y);
    g.scale(z, z);
    txt(h, s.letter, 0, r * 0.2, (r / u) * 0.86, h.ink, { align: "center" });
    g.restore();
  }
  const up = s.done > 0 ? s.grade : sum;
  const size = lerp(0.72, 0.26, easeIO(s.done));
  txt(
    h,
    String(Math.round(up)),
    x - (s.done > 0.5 ? r * 0.17 : 0),
    y + lerp(r * 0.26, r * 0.56, easeIO(s.done)),
    (r / u) * size,
    c,
    { align: "center" },
  );
  if (s.done > 0.5) {
    g.globalAlpha *= ramp(0.5, 1, s.done);
    txt(
      h,
      "/ 100",
      x + r * 0.17,
      y + r * 0.55,
      (r / u) * 0.2,
      alpha(h.ink, 0.7),
      {
        align: "center",
      },
    );
  }
  g.restore();
}

/** The words under a part of the grade, and how tall that makes its row. */
export function gradeNotes(h: HudCtx, notes: string[], w: number, z = 1) {
  return notes.map((n) => {
    const lines = wrap(h, n, 25 * z, w, 2, { fam: "body" });
    return { lines, h: (96 + (lines.length - 1) * 30) * z * h.u };
  });
}

/** One part of the grade: its name, what it gave, and why. Null points: it didn't count. */
export function gradeRow(
  h: HudCtx,
  b: Box,
  look: TLook,
  p: { label: string; lines: string[]; slice: Slice | null },
  k: number,
  z = 1,
) {
  if (k <= 0) return;
  const { g, u } = h;
  const q = pop(k * 1.4);
  const x = p.slice;
  const c = x ? gradeColor(look, x.score) : alpha(h.ink, 0.6);
  g.save();
  g.globalAlpha *= clamp01(q);
  g.translate((1 - q) * 60 * u, 0);
  const base = b.y + 31 * u * z;
  const say = (n: number) =>
    Math.abs(n - Math.round(n)) < 0.05 ? String(Math.round(n)) : n.toFixed(1);
  if (x) {
    const ow = txt(
      h,
      `of ${say(x.of)}`,
      b.x + b.w,
      base,
      27 * z,
      alpha(h.ink, 0.66),
      { align: "right", fam: "body" },
    );
    txt(
      h,
      say(upTo(x.points * 10, k * 1.2) / 10),
      b.x + b.w - ow - 9 * u,
      base + 1 * u,
      44 * z,
      c,
      { align: "right" },
    );
  } else
    txt(h, "Not counted", b.x + b.w, base, 27 * z, c, {
      align: "right",
      fam: "body",
    });
  txt(h, p.label.toUpperCase(), b.x, base, 36 * z, h.ink, {
    space: 0.6,
    max: b.w * 0.7,
  });
  bar(
    h,
    b.x,
    base + 12 * u * z,
    b.w,
    8 * u * z,
    x ? clamp01(x.score / 100) * easeIO(k * 1.1) : 0,
    c,
  );
  p.lines.forEach((l, i) =>
    txt(h, l, b.x, base + (47 + i * 30) * z * u, 25 * z, alpha(h.ink, 0.8), {
      fam: "body",
      max: b.w,
    }),
  );
  g.restore();
}
