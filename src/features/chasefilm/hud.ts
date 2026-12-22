import { alpha, rr, stamp, type HudCtx } from "@/features/tv/scenes/video/clip";
import { rampAt, type Stop } from "@/features/replay/radar/level2/palettes";
import type { PreparedTornado } from "@/features/replay/core/chase";
import { clamp01, lerp, type Film } from "@/lib/chasefilm/story";

/**
 * Everything drawn over the map in the Storm Chase Replay (W15): the opening title, the clock
 * with the radar scan's own time beside it, the dock with the day's timeline, the velocity
 * scope, the marks on the ground and the closing numbers. All of it is a picture of one moment
 * (nothing remembers the frame before), so a file and the preview are the same.
 */
export type Look = {
  gold: string;
  route: string;
  torn: string;
  meet: string;
  ef: Record<string, string>;
  ref: readonly Stop[];
  vel: readonly Stop[];
};

/** Where things sit for the picture's shape. All in CSS pixels. */
export type Lay = {
  u: number;
  shape: "tall" | "portrait" | "square" | "wide";
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  dock: { x: number; y: number; w: number; h: number };
  scope: { x: number; y: number; r: number };
};
export function layOf(w: number, h: number): Lay {
  const u = Math.min(w, h) / 1080;
  const a = h / w;
  const shape =
    a > 1.6 ? "tall" : a > 1.12 ? "portrait" : a > 0.86 ? "square" : "wide";
  const x0 = (shape === "wide" ? 48 : 40) * u;
  const x1 = w - x0;
  // Reels and Shorts lay their own buttons over the top and bottom of a tall picture.
  const y0 = shape === "tall" ? h * 0.075 : 40 * u;
  const y1 = shape === "tall" ? h * 0.86 : h - 58 * u;
  const dh = (shape === "wide" ? 104 : 168) * u;
  const r = (shape === "wide" ? 138 : shape === "square" ? 132 : 150) * u;
  return {
    u,
    shape,
    x0,
    x1,
    y0,
    y1,
    dock: { x: x0, y: y1 - dh, w: x1 - x0, h: dh },
    scope: { x: x1 - r, y: y1 - dh - 62 * u - r, r },
  };
}

const TAU = Math.PI * 2;
const pop = (k: number) => {
  // Comes in quickly and settles.
  const t = clamp01(k);
  return 1 - Math.pow(1 - t, 3);
};

export function glass(
  h: HudCtx,
  x: number,
  y: number,
  w: number,
  ht: number,
  r: number,
  edge = "rgba(255,255,255,0.13)",
  a = 0.76,
) {
  const { g, u } = h;
  rr(g, x, y, w, ht, r);
  g.fillStyle = `rgba(5,8,15,${a})`;
  g.fill();
  g.lineWidth = 1.4 * u;
  g.strokeStyle = edge;
  g.stroke();
}

/** Sets the largest type up to `size` units that fits `max` pixels on one line. */
export function fitType(
  h: HudCtx,
  text: string,
  size: number,
  max: number,
  weight = 800,
  family = h.font.display,
) {
  const { g, u } = h;
  g.font = `${weight} ${size * u}px ${family}`;
  const w = g.measureText(text).width;
  if (w > max) g.font = `${weight} ${(size * u * max) / w}px ${family}`;
}

function label(
  h: HudCtx,
  text: string,
  x: number,
  y: number,
  size: number,
  color: string,
  o: { align?: CanvasTextAlign; space?: number; weight?: number } = {},
) {
  const { g, u } = h;
  g.font = `${o.weight ?? 700} ${size * u}px ${h.font.body}`;
  g.letterSpacing = `${(o.space ?? size * 0.12) * u}px`;
  g.textAlign = o.align ?? "left";
  g.fillStyle = color;
  g.fillText(text, x, y);
  g.letterSpacing = "0px";
}

/** A title on at most two lines, as large as fits. */
function twoLines(h: HudCtx, text: string, size: number, max: number) {
  const { g, u } = h;
  const set = (s: number) => {
    g.font = `800 ${s * u}px ${h.font.display}`;
  };
  set(size);
  if (g.measureText(text).width <= max) return { lines: [text], size };
  // A chase is often named "Here - There": break at the dash first.
  const words = text.split(/\s+/);
  let best: { lines: string[]; w: number } | null = null;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(" ");
    const b = words.slice(i).join(" ");
    const w = Math.max(g.measureText(a).width, g.measureText(b).width);
    const dash = /[-–,]$/.test(a) ? 0.86 : 1;
    if (!best || w * dash < best.w) best = { lines: [a, b], w: w * dash };
  }
  if (!best)
    return { lines: [text], size: (size * max) / g.measureText(text).width };
  const wide = Math.max(...best.lines.map((l) => g.measureText(l).width));
  return { lines: best.lines, size: Math.min(size, (size * max) / wide) };
}

export const niceTitle = (t: string) =>
  t.replace(/\s+-\s+/g, " – ").replace(/\s+EF[0-5U]\+?$/i, "");

const longDate = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
const milesText = (m: number) =>
  m < 0.15 ? "UNDER 0.1" : m < 9.95 ? m.toFixed(1) : String(Math.round(m));

/* ---------- Opening and closing */

/** The big numbers of the day, `k` 0 to 1 as they count up. */
export function dayStats(
  f: Film,
): { v: number; dec: number; t: string; l: string }[] {
  const c = f.chase;
  const near = f.approaches.slice().sort((a, b) => a.metres - b.metres)[0];
  const out = [
    { v: c.miles, dec: 0, t: "", l: "MILES" },
    {
      v: c.tornadoes ?? f.torn.length,
      dec: 0,
      t: "",
      l: (c.tornadoes ?? f.torn.length) === 1 ? "TORNADO" : "TORNADOES",
    },
  ];
  if (c.strongest)
    out.push({ v: 0, dec: 0, t: c.strongest.toUpperCase(), l: "STRONGEST" });
  if (near && near.metres < 48_000)
    out.push({
      v: near.metres / 1609.34,
      dec: 1,
      t: near.metres < 160 ? "<0.1" : "",
      l: "CLOSEST, MILES",
    });
  return out;
}

export function hero(h: HudCtx, L: Lay, f: Film, look: Look, k: number) {
  if (k <= 0) return;
  const { g, w, u } = h;
  g.save();
  const out = 1 - k;
  g.globalAlpha = k;
  const top = L.y1 - (L.shape === "wide" ? 420 : 560) * u;
  const sh = g.createLinearGradient(0, top - 80 * u, 0, h.h);
  sh.addColorStop(0, "rgba(3,5,10,0)");
  sh.addColorStop(0.45, "rgba(3,5,10,0.72)");
  sh.addColorStop(1, "rgba(3,5,10,0.94)");
  g.fillStyle = sh;
  g.fillRect(0, top - 80 * u, w, h.h - top + 80 * u);
  g.translate(0, out * 46 * u);
  const max = L.shape === "wide" ? w * 0.62 : L.x1 - L.x0;
  const T = twoLines(
    h,
    niceTitle(f.chase.title).toUpperCase(),
    L.shape === "wide" ? 104 : 124,
    max,
  );
  const lh = T.size * 0.94 * u;
  const statH = 132 * u;
  let y = L.y1 - statH - 26 * u;
  label(h, longDate(f.chase.day), L.x0, y, 30, alpha(h.ink, 0.86), {
    space: 0.2,
    weight: 600,
  });
  y -= 44 * u;
  g.textAlign = "left";
  g.textBaseline = "alphabetic";
  g.fillStyle = h.ink;
  for (let i = T.lines.length - 1; i >= 0; i--) {
    g.font = `800 ${T.size * u}px ${h.font.display}`;
    g.fillStyle =
      i === T.lines.length - 1 && T.lines.length > 1 ? look.gold : h.ink;
    g.fillText(T.lines[i], L.x0 - 2 * u, y);
    y -= lh;
  }
  y -= 4 * u;
  g.beginPath();
  g.arc(L.x0 + 8 * u, y - 8 * u, 8 * u, 0, TAU);
  g.fillStyle = look.torn;
  g.fill();
  label(h, "STORM CHASE REPLAY", L.x0 + 28 * u, y, 24, look.gold, {
    space: 4.4,
  });
  bigStats(h, L, f, look, L.y1 - statH + 12 * u, 1);
  g.restore();
}

function bigStats(
  h: HudCtx,
  L: Lay,
  f: Film,
  look: Look,
  y: number,
  k: number,
) {
  const { g, u } = h;
  const S = dayStats(f);
  const W = L.shape === "wide" ? Math.min(980 * u, L.x1 - L.x0) : L.x1 - L.x0;
  const cw = W / S.length;
  S.forEach((s, i) => {
    const x = L.x0 + cw * i;
    if (i) {
      g.fillStyle = "rgba(255,255,255,0.16)";
      g.fillRect(x - 18 * u, y + 6 * u, 1.5 * u, 92 * u);
    }
    const kk = pop(k * 1.5 - i * 0.12);
    const txt =
      s.t ||
      (s.v * kk).toLocaleString("en-US", {
        minimumFractionDigits: s.dec,
        maximumFractionDigits: s.dec,
      });
    fitType(h, s.t || txt, 86, cw - 34 * u);
    g.textAlign = "left";
    g.fillStyle = s.l === "STRONGEST" ? (look.ef[s.t] ?? h.ink) : h.ink;
    g.fillText(txt, x, y + 68 * u);
    label(
      h,
      s.l,
      x + 2 * u,
      y + 100 * u,
      cw < 230 * u ? 15.5 : 18,
      alpha(h.ink, 0.66),
      {
        space: 1.4,
      },
    );
  });
}

/** The close: the route is whole again and the day's numbers count up under it. */
export function finale(
  h: HudCtx,
  L: Lay,
  f: Film,
  look: Look,
  k: number,
  age: number,
) {
  if (k <= 0) return;
  const { g, w, u } = h;
  g.save();
  g.globalAlpha = k;
  const statH = 132 * u;
  const top = L.y1 - statH - 170 * u;
  const sh = g.createLinearGradient(0, top - 90 * u, 0, h.h);
  sh.addColorStop(0, "rgba(3,5,10,0)");
  sh.addColorStop(0.5, "rgba(3,5,10,0.78)");
  sh.addColorStop(1, "rgba(3,5,10,0.95)");
  g.fillStyle = sh;
  g.fillRect(0, top - 90 * u, w, h.h - top + 90 * u);
  g.translate(0, (1 - pop(k)) * 40 * u);
  const y = L.y1 - statH - 26 * u;
  label(h, longDate(f.chase.day), L.x0, y, 26, alpha(h.ink, 0.8), {
    space: 0.2,
    weight: 600,
  });
  fitType(h, niceTitle(f.chase.title).toUpperCase(), 74, L.x1 - L.x0);
  g.textAlign = "left";
  g.fillStyle = look.gold;
  g.fillText(niceTitle(f.chase.title).toUpperCase(), L.x0 - 1 * u, y - 38 * u);
  bigStats(h, L, f, look, L.y1 - statH + 12 * u, age / 1.1);
  g.restore();
}

/* ---------- While it plays */

/** The small title that stays up while the chase runs. */
export function header(h: HudCtx, L: Lay, f: Film, look: Look, k: number) {
  if (k <= 0) return;
  const { g, u } = h;
  g.save();
  g.globalAlpha = k;
  const max = (L.shape === "wide" ? 620 : 560) * u;
  const t = niceTitle(f.chase.title);
  fitType(h, t, 44, max);
  const tw = g.measureText(t).width;
  const x = L.x0;
  const y = L.y0;
  glass(h, x, y, Math.max(tw, 300 * u) + 48 * u, 98 * u, 18 * u);
  g.fillStyle = look.torn;
  g.beginPath();
  g.arc(x + 30 * u, y + 30 * u, 6 * u, 0, TAU);
  g.fill();
  label(h, "STORM CHASE REPLAY", x + 46 * u, y + 36.5 * u, 17, look.gold, {
    space: 2.6,
  });
  fitType(h, t, 44, max);
  g.textAlign = "left";
  g.fillStyle = h.ink;
  g.fillText(t, x + 24 * u, y + 79 * u);
  g.restore();
}

/** The chase's clock, and under it the radar's own: how old the picture on the map is. */
export function clock(
  h: HudCtx,
  L: Lay,
  f: Film,
  look: Look,
  t: number,
  scan: { site: string; time: number } | null,
  k: number,
) {
  if (k <= 0) return;
  const { g, u } = h;
  g.save();
  g.globalAlpha = k;
  const s = stamp((f.chase.T0 + t) * 1000, f.chase.tz);
  const [num, ap] = s.time.includes(":")
    ? s.time.split(" ")
    : [s.time.split(" ")[0] + ":00", s.time.split(" ")[1]];
  const W = 292 * u;
  const H = (scan ? 134 : 98) * u;
  const x = L.x1 - W;
  const y = L.y0;
  glass(h, x, y, W, H, 18 * u);
  g.font = `800 ${72 * u}px ${h.font.display}`;
  g.textAlign = "right";
  g.fillStyle = h.ink;
  // The digits keep their places: the colon never moves as the minutes run.
  g.fillText(num, x + W - 92 * u, y + 73 * u);
  g.textAlign = "left";
  g.font = `800 ${34 * u}px ${h.font.display}`;
  g.fillStyle = look.gold;
  g.fillText(ap ?? "", x + W - 82 * u, y + 47 * u);
  label(h, s.zone, x + W - 81 * u, y + 73 * u, 17, alpha(h.ink, 0.62), {
    space: 1,
  });
  if (scan) {
    const z = stamp(scan.time * 1000, f.chase.tz);
    g.fillStyle = "rgba(255,255,255,0.12)";
    g.fillRect(x + 20 * u, y + 90 * u, W - 40 * u, 1.4 * u);
    // A sweep that goes round once a scan.
    const cx = x + 32 * u;
    const cy = y + 112 * u;
    g.strokeStyle = alpha(look.route, 0.55);
    g.lineWidth = 1.6 * u;
    g.beginPath();
    g.arc(cx, cy, 9 * u, 0, TAU);
    g.stroke();
    const a = ((f.chase.T0 + t) / 180) * TAU;
    g.strokeStyle = look.route;
    g.lineWidth = 2.4 * u;
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(cx + Math.cos(a) * 9 * u, cy + Math.sin(a) * 9 * u);
    g.stroke();
    label(
      h,
      `K${scan.site} RADAR`,
      x + 50 * u,
      y + 118 * u,
      17,
      alpha(h.ink, 0.74),
      {
        space: 1,
      },
    );
    label(h, z.time, x + W - 20 * u, y + 118 * u, 17, h.ink, {
      space: 0.6,
      align: "right",
    });
  }
  g.restore();
}

export type Tick = { p: number; label: string };
export type DockState = {
  p: number;
  mph: number;
  miles: number;
  count: number;
  /** Miles and compass point to the nearest tornado on the ground, or null. */
  near: { mi: number; dir: string; ef: string } | null;
  ticks: Tick[];
  marks: { p: number; ef: string; near: boolean }[];
  storm: [number, number];
};

export function dock(h: HudCtx, L: Lay, look: Look, s: DockState, k: number) {
  if (k <= 0) return;
  const { g, u } = h;
  const D = L.dock;
  g.save();
  g.globalAlpha = k;
  g.translate(0, (1 - pop(k)) * 60 * u);
  glass(h, D.x, D.y, D.w, D.h, 22 * u);
  const wide = L.shape === "wide";
  const pad = 28 * u;
  const statW = wide ? Math.min(D.w * 0.5, 900 * u) : D.w - pad * 2;
  const cells: { v: string; l: string; c: string; ww: number }[] = [
    { v: String(Math.round(s.mph)), l: "MPH", c: h.ink, ww: 0.8 },
    {
      v: Math.round(s.miles).toLocaleString("en-US"),
      l: "MILES DRIVEN",
      c: h.ink,
      ww: 1.15,
    },
    {
      v: String(s.count),
      l: s.count === 1 ? "TORNADO SO FAR" : "TORNADOES SO FAR",
      c: s.count ? look.gold : h.ink,
      ww: 1.3,
    },
    s.near
      ? {
          v: `${milesText(s.near.mi)} mi ${s.near.dir}`,
          l: "NEAREST TORNADO",
          c: look.torn,
          ww: 1.75,
        }
      : { v: "–", l: "NEAREST TORNADO", c: alpha(h.ink, 0.45), ww: 1.75 },
  ];
  const sum = cells.reduce((a, c) => a + c.ww, 0);
  let x = D.x + pad;
  for (const c of cells) {
    const cw = (statW * c.ww) / sum;
    fitType(h, c.v, 52, cw - 16 * u);
    g.textAlign = "left";
    g.fillStyle = c.c;
    g.fillText(c.v, x, D.y + 58 * u);
    label(h, c.l, x + 1 * u, D.y + 82 * u, 14.5, alpha(h.ink, 0.62), {
      space: 1,
    });
    x += cw;
  }
  /* The whole film on one line: the storm part lit, a mark for each tornado, the hours under it. */
  const rx = wide ? D.x + pad + statW + 26 * u : D.x + pad;
  const rw = D.x + D.w - pad - rx;
  const ry = wide ? D.y + 46 * u : D.y + 122 * u;
  const at = (p: number) => rx + rw * clamp01(p);
  rr(g, rx, ry - 3 * u, rw, 6 * u, 3 * u);
  g.fillStyle = "rgba(255,255,255,0.16)";
  g.fill();
  if (s.storm[1] > s.storm[0]) {
    rr(
      g,
      at(s.storm[0]),
      ry - 3 * u,
      at(s.storm[1]) - at(s.storm[0]),
      6 * u,
      3 * u,
    );
    g.fillStyle = alpha(look.torn, 0.34);
    g.fill();
  }
  rr(g, rx, ry - 3 * u, Math.max(6 * u, at(s.p) - rx), 6 * u, 3 * u);
  g.fillStyle = look.route;
  g.fill();
  for (const m of s.marks) {
    const mx = at(m.p);
    const on = m.p <= s.p;
    const c = look.ef[m.ef] ?? h.ink;
    const sz = (m.near ? 9 : 6) * u;
    // A small funnel for each tornado, lit once it has happened.
    g.beginPath();
    g.moveTo(mx - sz, ry - 8 * u - sz * 1.9);
    g.lineTo(mx + sz, ry - 8 * u - sz * 1.9);
    g.lineTo(mx + sz * 0.18, ry - 7 * u);
    g.lineTo(mx - sz * 0.18, ry - 7 * u);
    g.closePath();
    g.fillStyle = on ? c : alpha(c, 0.35);
    g.fill();
  }
  let last = -1e9;
  for (const t of s.ticks) {
    const tx = at(t.p);
    if (tx - last < 74 * u || tx < rx + 18 * u || tx > rx + rw - 18 * u)
      continue;
    last = tx;
    g.fillStyle = "rgba(255,255,255,0.4)";
    g.fillRect(tx - 0.8 * u, ry + 6 * u, 1.6 * u, 6 * u);
    label(h, t.label, tx, ry + 30 * u, 15, alpha(h.ink, 0.6), {
      align: "center",
      space: 0.6,
    });
  }
  g.beginPath();
  g.arc(at(s.p), ry, 9 * u, 0, TAU);
  g.fillStyle = "#fff";
  g.fill();
  g.lineWidth = 3 * u;
  g.strokeStyle = look.route;
  g.stroke();
  g.restore();
}

/** The scale of whatever the radar shows. */
export function legend(
  h: HudCtx,
  L: Lay,
  look: Look,
  kind: "ref" | "vel",
  k: number,
  x: number,
  y: number,
) {
  if (k <= 0) return;
  const { g, u } = h;
  const W = 330 * u;
  const H = 58 * u;
  g.save();
  g.globalAlpha = k;
  glass(h, x, y, W, H, 14 * u);
  const [lo, hi, stops, marks, name] =
    kind === "ref"
      ? ([10, 70, look.ref, [20, 30, 40, 50, 60], "REFLECTIVITY, dBZ"] as const)
      : ([
          -50,
          50,
          look.vel,
          [-40, -20, 0, 20, 40],
          "STORM-RELATIVE VELOCITY, MPH",
        ] as const);
  const bx = x + 16 * u;
  const bw = W - 32 * u;
  label(h, name, bx, y + 18 * u, 11.5, alpha(h.ink, 0.72), { space: 0.9 });
  const gr = g.createLinearGradient(bx, 0, bx + bw, 0);
  for (let i = 0; i <= 24; i++) {
    const c = rampAt(stops, lo + ((hi - lo) * i) / 24);
    const o = (v: number) => Math.round(v * c.a + 18 * (1 - c.a));
    gr.addColorStop(i / 24, `rgb(${o(c.r)},${o(c.g)},${o(c.b)})`);
  }
  rr(g, bx, y + 25 * u, bw, 11 * u, 4 * u);
  g.fillStyle = gr;
  g.fill();
  for (const m of marks) {
    const mx = bx + (bw * (m - lo)) / (hi - lo);
    const v =
      kind === "ref" ? String(m) : String(Math.abs(Math.round(m * 2.237)));
    label(h, v, mx, y + 51 * u, 12, alpha(h.ink, 0.74), {
      align: "center",
      space: 0,
    });
  }
  g.restore();
}

export type CardState = {
  t: PreparedTornado;
  mi: number;
  dir: string;
  /** Seconds since touchdown (negative before it). */
  age: number;
  over: boolean;
  /** Fastest turn the radar measured beside it (mph), when it could see it. */
  spin: number | null;
};

/** The tornado on the ground nearest the car. */
export function card(
  h: HudCtx,
  look: Look,
  c: CardState,
  k: number,
  x: number,
  y: number,
  W: number,
) {
  if (k <= 0) return;
  const { g, u } = h;
  g.save();
  g.globalAlpha = clamp01(k * 1.4);
  g.translate((pop(k) - 1) * 70 * u, 0);
  const H = 124 * u;
  const col = look.ef[c.t.ef] ?? h.ink;
  glass(h, x, y, W, H, 18 * u, alpha(col, 0.55), 0.82);
  // The rating
  rr(g, x + 14 * u, y + 14 * u, 96 * u, 96 * u, 14 * u);
  g.fillStyle = alpha(col, 0.16);
  g.fill();
  g.strokeStyle = alpha(col, 0.8);
  g.lineWidth = 2 * u;
  g.stroke();
  g.textAlign = "center";
  fitType(h, c.t.ef, 50, 84 * u);
  g.fillStyle = col;
  g.fillText(c.t.ef, x + 62 * u, y + 79 * u);
  const tx = x + 128 * u;
  const tw = W - 128 * u - 18 * u;
  label(
    h,
    c.over
      ? "TORNADO LIFTED"
      : c.age < 0
        ? "ABOUT TO TOUCH DOWN"
        : "TORNADO ON THE GROUND",
    tx,
    y + 36 * u,
    15.5,
    c.over ? alpha(h.ink, 0.7) : look.torn,
    { space: 1.6 },
  );
  const name = c.t.name.replace(/\s+-\s+/g, " – ");
  fitType(h, name, 38, tw);
  g.textAlign = "left";
  g.fillStyle = h.ink;
  g.fillText(name, tx, y + 74 * u);
  const bits = [
    `${milesText(c.mi)} mi ${c.dir} of me`,
    c.t.maxwind > 0 ? `${Math.round(c.t.maxwind)} mph` : "",
    c.spin != null && c.spin > 60
      ? `${Math.round(c.spin)} mph of rotation`
      : "",
  ].filter(Boolean);
  let line = bits.join("  ·  ");
  g.font = `600 ${19 * u}px ${h.font.body}`;
  while (bits.length > 1 && g.measureText(line).width > tw) {
    bits.pop();
    line = bits.join("  ·  ");
  }
  g.fillStyle = alpha(h.ink, 0.78);
  g.fillText(line, tx, y + 103 * u, tw);
  g.restore();
}

/* ---------- The velocity scope */

export type ScopeState = {
  /** The spot in the middle, the car and the tornado, latitude and longitude. */
  at: [number, number];
  car: [number, number];
  foe: { at: [number, number]; ef: string } | null;
  kind: "vel" | "ref";
  /** Kilometers from the middle to the rim. */
  km: number;
  spin: number | null;
};

const KM_LAT = 111.195;
/** How big the scope is as it opens (0 to 1). */
export const scopeSize = (k: number) => 0.86 + 0.14 * pop(k);
export const scopeAlpha = (k: number) => clamp01(k * 1.3);
/** The rings, marks and name over the scope's radar (which the map draws, features/chasefilm/RadarFilm). */
export function scope(h: HudCtx, L: Lay, look: Look, s: ScopeState, k: number) {
  if (k <= 0) return;
  const { g, u } = h;
  const { x, y, r } = L.scope;
  g.save();
  g.globalAlpha = scopeAlpha(k);
  const z = scopeSize(k);
  g.translate(x, y);
  g.scale(z, z);
  g.beginPath();
  g.arc(0, 0, r, 0, TAU);
  g.save();
  g.clip();
  const px = r / s.km;
  const cos = Math.cos((s.at[0] * Math.PI) / 180);
  const to = (lat: number, lon: number): [number, number] => [
    (lon - s.at[1]) * KM_LAT * cos * px,
    -(lat - s.at[0]) * KM_LAT * px,
  ];
  // Rings at 5, 10 and 15 miles.
  g.strokeStyle = "rgba(255,255,255,0.16)";
  g.lineWidth = 1.2 * u;
  for (const m of [5, 10, 15]) {
    const q = m * 1.609 * px;
    if (q >= r) continue;
    g.beginPath();
    g.arc(0, 0, q, 0, TAU);
    g.stroke();
  }
  if (s.foe) {
    const [fx, fy] = to(s.foe.at[0], s.foe.at[1]);
    g.strokeStyle = "#fff";
    g.lineWidth = 2.6 * u;
    g.beginPath();
    g.arc(fx, fy, 15 * u, 0, TAU);
    g.stroke();
    funnel(g, fx, fy, 9 * u, look.ef[s.foe.ef] ?? "#fff");
  }
  const [cx, cy] = to(s.car[0], s.car[1]);
  if (Math.hypot(cx, cy) < r - 6 * u) {
    g.beginPath();
    g.arc(cx, cy, 7.5 * u, 0, TAU);
    g.fillStyle = look.route;
    g.fill();
    g.lineWidth = 2.4 * u;
    g.strokeStyle = "#04060c";
    g.stroke();
  }
  g.restore();
  g.lineWidth = 3 * u;
  g.strokeStyle = alpha(look.gold, 0.9);
  g.beginPath();
  g.arc(0, 0, r, 0, TAU);
  g.stroke();
  g.lineWidth = 1.2 * u;
  g.strokeStyle = "rgba(0,0,0,0.6)";
  g.beginPath();
  g.arc(0, 0, r - 2.5 * u, 0, TAU);
  g.stroke();
  // What it is, on a plate across the bottom of the ring.
  const title = s.kind === "vel" ? "STORM-RELATIVE VELOCITY" : "REFLECTIVITY";
  g.font = `700 ${14.5 * u}px ${h.font.body}`;
  g.letterSpacing = `${1.1 * u}px`;
  const tw = g.measureText(title).width + 30 * u;
  glass(
    h,
    -tw / 2,
    r - 16 * u,
    tw,
    32 * u,
    16 * u,
    alpha(look.gold, 0.6),
    0.92,
  );
  g.textAlign = "center";
  g.fillStyle = h.ink;
  g.fillText(title, 0, r + 5 * u);
  g.letterSpacing = "0px";
  if (s.kind === "vel" && s.spin != null && s.spin > 60)
    label(
      h,
      `${Math.round(s.spin)} MPH OF ROTATION`,
      0,
      r + 40 * u,
      15,
      look.gold,
      {
        align: "center",
        space: 1,
      },
    );
  g.restore();
}

/* ---------- Marks on the ground */

function funnel(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  color: string,
) {
  g.beginPath();
  g.moveTo(x - s, y - s);
  g.lineTo(x + s, y - s);
  g.lineTo(x + s * 0.16, y + s);
  g.lineTo(x - s * 0.16, y + s);
  g.closePath();
  g.fillStyle = color;
  g.fill();
}

export type Spot = { x: number; y: number };

/** The car: an arrow lying on the ground, so it leans with the map. */
export function car(
  h: HudCtx,
  p: Spot,
  /** The ground a little ahead of it and a little to its right, on the picture. */
  ahead: Spot,
  right: Spot,
  color: string,
  beat: number,
  k: number,
) {
  if (k <= 0) return;
  const { g, u } = h;
  g.save();
  const fx = ahead.x - p.x;
  const fy = ahead.y - p.y;
  const sx = right.x - p.x;
  const sy = right.y - p.y;
  const at = (f: number, s: number): [number, number] => [
    p.x + fx * f + sx * s,
    p.y + fy * f + sy * s,
  ];
  g.globalAlpha = k * (1 - beat) * 0.75;
  g.strokeStyle = color;
  g.lineWidth = 3 * u;
  g.beginPath();
  for (let i = 0; i <= 40; i++) {
    const a = (i / 40) * TAU;
    const q = 0.8 + beat * 1.9;
    const [x, y] = at(Math.cos(a) * q, Math.sin(a) * q);
    if (i) g.lineTo(x, y);
    else g.moveTo(x, y);
  }
  g.stroke();
  g.globalAlpha = k;
  const shape = (z: number) => {
    g.beginPath();
    g.moveTo(...at(1.12 * z, 0));
    g.lineTo(...at(-0.78 * z, 0.76 * z));
    g.lineTo(...at(-0.4 * z, 0));
    g.lineTo(...at(-0.78 * z, -0.76 * z));
    g.closePath();
  };
  g.lineJoin = "round";
  shape(1);
  g.strokeStyle = "#03050a";
  g.lineWidth = 9 * u;
  g.stroke();
  g.strokeStyle = "#ffffff";
  g.lineWidth = 4 * u;
  g.stroke();
  g.fillStyle = color;
  g.fill();
  g.restore();
}

/** A tornado's name tag, its foot on the spot. */
export function tag(
  h: HudCtx,
  look: Look,
  p: Spot,
  o: { ef: string; name?: string; live: boolean; lift: number },
  k: number,
) {
  if (k <= 0) return;
  const { g, u } = h;
  const col = look.ef[o.ef] ?? h.ink;
  g.save();
  g.globalAlpha = k;
  const size = o.live ? 25 : 20;
  g.font = `800 ${size * u}px ${h.font.display}`;
  const ew = g.measureText(o.ef).width;
  const nw = o.name ? g.measureText(o.name).width + 12 * u : 0;
  const W = ew + nw + 24 * u;
  const H = (size + 13) * u;
  const y = p.y - o.lift - H;
  const x = p.x - W / 2;
  g.strokeStyle = alpha(col, 0.85);
  g.lineWidth = 1.8 * u;
  g.beginPath();
  g.moveTo(p.x, y + H);
  g.lineTo(p.x, p.y - 3 * u);
  g.stroke();
  glass(h, x, y, W, H, H / 2, alpha(col, 0.9), 0.86);
  g.textAlign = "left";
  g.fillStyle = col;
  g.fillText(o.ef, x + 12 * u, y + H - 10.5 * u);
  if (o.name) {
    g.fillStyle = h.ink;
    g.fillText(o.name, x + 12 * u + ew + 10 * u, y + H - 10.5 * u);
  }
  g.restore();
}

/** Where a tornado touches the ground on a flat map: a turning mark. */
export function spinner(
  h: HudCtx,
  p: Spot,
  color: string,
  sec: number,
  k: number,
) {
  if (k <= 0) return;
  const { g, u } = h;
  g.save();
  g.globalAlpha = k;
  g.translate(p.x, p.y);
  g.beginPath();
  g.arc(0, 0, 21 * u, 0, TAU);
  g.fillStyle = "rgba(4,6,12,0.72)";
  g.fill();
  g.rotate(-sec * 7);
  g.strokeStyle = color;
  g.lineCap = "round";
  g.lineWidth = 4.4 * u;
  for (const s of [0, Math.PI]) {
    g.beginPath();
    for (let i = 0; i <= 14; i++) {
      const a = s + (i / 14) * 2.5;
      const q = (4 + (i / 14) * 12) * u;
      if (i) g.lineTo(Math.cos(a) * q, Math.sin(a) * q);
      else g.moveTo(Math.cos(a) * q, Math.sin(a) * q);
    }
    g.stroke();
  }
  g.restore();
}

/** The line from the car to the tornado with how far it is. */
export function gap(
  h: HudCtx,
  a: Spot,
  b: Spot,
  miles: number,
  color: string,
  k: number,
) {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const { g, u } = h;
  const a01 = k * clamp01((d - 135 * u) / (70 * u));
  if (a01 <= 0) return;
  g.save();
  g.globalAlpha = a01;
  const t = `${miles < 9.95 ? miles.toFixed(1) : Math.round(miles)} mi`;
  g.setLineDash([10 * u, 9 * u]);
  g.lineCap = "round";
  g.strokeStyle = "rgba(3,5,10,0.85)";
  g.lineWidth = 7 * u;
  g.beginPath();
  g.moveTo(a.x, a.y);
  g.lineTo(b.x, b.y);
  g.stroke();
  g.strokeStyle = "#fff";
  g.lineWidth = 3 * u;
  g.stroke();
  g.setLineDash([]);
  g.font = `800 ${28 * u}px ${h.font.display}`;
  const w = g.measureText(t).width + 26 * u;
  const x = lerp(a.x, b.x, 0.5);
  const y = lerp(a.y, b.y, 0.5);
  glass(h, x - w / 2, y - 20 * u, w, 40 * u, 20 * u, alpha(color, 0.8), 0.9);
  g.textAlign = "center";
  g.fillStyle = "#fff";
  g.fillText(t, x, y + 10 * u);
  g.restore();
}

/** The slanted line between reflectivity and velocity while both are on the map. */
export function divide(
  h: HudCtx,
  L: Lay,
  look: Look,
  vel01: number,
  slant: number,
  names: boolean,
) {
  if (vel01 <= 0.001 || vel01 >= 0.999) return;
  const { g, w, u } = h;
  const lean = slant * w;
  const at = (1 - vel01) * (w + Math.abs(lean)) - Math.abs(lean) / 2;
  const bottom = at - lean / 2;
  const top = at + lean / 2;
  g.save();
  for (const [c, lw] of [
    ["rgba(3,5,10,0.6)", 9],
    [look.gold, 3.4],
  ] as const) {
    g.strokeStyle = c;
    g.lineWidth = lw * u;
    g.beginPath();
    g.moveTo(top, 0);
    g.lineTo(bottom, h.h);
    g.stroke();
  }
  if (names) {
    const y = L.y0 + 172 * u;
    const x = lerp(top, bottom, y / h.h);
    const put = (t: string, side: -1 | 1) => {
      g.font = `700 ${15 * u}px ${h.font.body}`;
      g.letterSpacing = `${1.2 * u}px`;
      const tw = g.measureText(t).width + 28 * u;
      const bx = side < 0 ? x - tw - 14 * u : x + 14 * u;
      glass(h, bx, y - 17 * u, tw, 34 * u, 17 * u, alpha(look.gold, 0.5), 0.88);
      g.textAlign = "center";
      g.fillStyle = h.ink;
      g.fillText(t, bx + tw / 2, y + 5.5 * u);
      g.letterSpacing = "0px";
    };
    put("REFLECTIVITY", -1);
    put("VELOCITY", 1);
  }
  g.restore();
}

/** While the scans arrive: never in a file, which waits for all of them. */
export function loading(
  h: HudCtx,
  L: Lay,
  look: Look,
  p: number,
  text: string,
) {
  const { g, u } = h;
  const W = 420 * u;
  const x = (h.w - W) / 2;
  const y = L.y0 + 150 * u;
  g.save();
  glass(h, x, y, W, 62 * u, 16 * u, "rgba(255,255,255,0.13)", 0.88);
  label(h, text, x + 22 * u, y + 28 * u, 17, h.ink, {
    space: 0.4,
    weight: 600,
  });
  rr(g, x + 22 * u, y + 40 * u, W - 44 * u, 7 * u, 3.5 * u);
  g.fillStyle = "rgba(255,255,255,0.16)";
  g.fill();
  rr(
    g,
    x + 22 * u,
    y + 40 * u,
    Math.max(7 * u, (W - 44 * u) * clamp01(p)),
    7 * u,
    3.5 * u,
  );
  g.fillStyle = look.route;
  g.fill();
  g.restore();
}
