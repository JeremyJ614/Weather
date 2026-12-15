import { alpha, rr, type HudCtx } from "./clip";

/**
 * The big moments the redesigned Social Corner videos share (owner, 2026-12-15): lightning bolts,
 * screen flashes, light sweeps across type, glass cards, spark bursts and a camera that glides.
 * Everything is a pure function of the clip's clock and a seed, so every frame of a file is the
 * same each time it is made.
 */

/** A small seeded random source (mulberry32). */
export function seeded(seed: number) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A stable number for a string (seeds per place name). */
export function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++)
    h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Smooth step in and out, 0 to 1. */
export const smooth = (k: number) => {
  const t = Math.min(1, Math.max(0, k));
  return t * t * (3 - 2 * t);
};

/** Overshoots a little before settling (for things that pop in). */
export const pop = (k: number) => {
  const t = Math.min(1, Math.max(0, k));
  const c = 1.70158 * 1.3;
  return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
};

type Pt = [number, number];

/** The jagged points of a bolt from a to b, with a few forks. Same seed, same bolt. */
function boltPath(a: Pt, b: Pt, seed: number, rough: number) {
  const r = seeded(seed);
  const main: Pt[] = [a];
  const n = 14;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  for (let i = 1; i < n; i++) {
    const k = i / n;
    const off = (r() - 0.5) * rough * len * 0.22 * Math.sin(Math.PI * k);
    main.push([a[0] + dx * k + nx * off, a[1] + dy * k + ny * off]);
  }
  main.push(b);
  const forks: Pt[][] = [];
  for (let f = 0; f < 3; f++) {
    const at = 3 + Math.floor(r() * (n - 6));
    const p = main[at];
    const fork: Pt[] = [p];
    const side = r() < 0.5 ? -1 : 1;
    let [x, y] = p;
    const steps = 4 + Math.floor(r() * 3);
    for (let s = 0; s < steps; s++) {
      x += (dx / n) * 0.8 + nx * side * len * 0.035 * (0.6 + r());
      y += (dy / n) * 0.8 + ny * side * len * 0.035 * (0.6 + r());
      fork.push([x, y]);
    }
    forks.push(fork);
  }
  return { main, forks };
}

function strokePts(g: CanvasRenderingContext2D, pts: Pt[], upto: number) {
  const last = Math.max(1, Math.floor((pts.length - 1) * upto));
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i <= last; i++) g.lineTo(pts[i][0], pts[i][1]);
  g.stroke();
}

/**
 * A lightning bolt from `a` to `b`. `age` is seconds since it struck: it races down in the first
 * 0.12 s, glows, flickers once and fades by `life`.
 */
export function bolt(
  h: HudCtx,
  a: Pt,
  b: Pt,
  age: number,
  o: { seed: number; color: string; width?: number; life?: number },
) {
  const life = o.life ?? 0.9;
  if (age < 0 || age > life) return;
  const { g, u } = h;
  const { main, forks } = boltPath(a, b, o.seed, 1);
  const draw = Math.min(1, age / 0.12);
  const flick = age > 0.22 && age < 0.3 ? 0.35 : 1;
  const fade = 1 - Math.max(0, (age - 0.3) / (life - 0.3));
  const w = (o.width ?? 3) * u;
  g.save();
  g.lineCap = "round";
  g.lineJoin = "round";
  g.globalCompositeOperation = "lighter";
  g.globalAlpha = flick * fade;
  g.shadowColor = o.color;
  g.shadowBlur = 26 * u;
  g.strokeStyle = alpha(o.color, 0.85);
  g.lineWidth = w * 2.4;
  strokePts(g, main, draw);
  g.lineWidth = w * 0.9;
  for (const f of forks) strokePts(g, f, draw);
  g.shadowBlur = 8 * u;
  g.strokeStyle = "#ffffff";
  g.lineWidth = w;
  strokePts(g, main, draw);
  g.restore();
}

/** A full frame flash, brightest at `at` and gone by `at + len`. */
export function flash(
  h: HudCtx,
  at: number,
  color: string,
  len = 0.45,
  peak = 0.55,
) {
  const age = h.sec - at;
  if (age < 0 || age > len) return;
  const k = age < 0.05 ? age / 0.05 : 1 - (age - 0.05) / (len - 0.05);
  const { g, w, h: H } = h;
  g.save();
  g.globalCompositeOperation = "lighter";
  g.globalAlpha = Math.max(0, k) * peak;
  const rg = g.createRadialGradient(
    w / 2,
    H * 0.4,
    0,
    w / 2,
    H * 0.4,
    Math.max(w, H),
  );
  rg.addColorStop(0, "#ffffff");
  rg.addColorStop(0.35, alpha(color, 0.8));
  rg.addColorStop(1, alpha(color, 0));
  g.fillStyle = rg;
  g.fillRect(0, 0, w, H);
  g.restore();
}

/** A bright diagonal band sliding across a box (over type or a card) as `k` goes 0 to 1. */
export function sweep(
  h: HudCtx,
  x: number,
  y: number,
  w: number,
  ht: number,
  k: number,
  o: { color?: string; a?: number; r?: number } = {},
) {
  if (k <= 0 || k >= 1) return;
  const { g, u } = h;
  const band = Math.max(w, ht) * 0.35;
  const cx = x - band + (w + 2 * band) * k;
  g.save();
  rr(g, x, y, w, ht, (o.r ?? 0) * u);
  g.clip();
  g.globalCompositeOperation = "lighter";
  const gr = g.createLinearGradient(cx - band, y, cx + band, y + ht * 0.4);
  const c = o.color ?? "#ffffff";
  gr.addColorStop(0, alpha(c, 0));
  gr.addColorStop(0.5, alpha(c, o.a ?? 0.32));
  gr.addColorStop(1, alpha(c, 0));
  g.fillStyle = gr;
  g.fillRect(x, y, w, ht);
  g.restore();
}

/**
 * A frosted glass card: a dark see-through body with a soft top sheen, a lit rim in `edge`,
 * a faint inner line and an optional glow.
 */
export function glass(
  h: HudCtx,
  x: number,
  y: number,
  w: number,
  ht: number,
  o: { edge: string; a?: number; r?: number; glow?: number; tint?: string },
) {
  const { g, u } = h;
  const r = (o.r ?? 22) * u;
  g.save();
  if (o.glow) {
    g.shadowColor = alpha(o.edge, 0.7);
    g.shadowBlur = o.glow * u;
  }
  rr(g, x, y, w, ht, r);
  const body = g.createLinearGradient(0, y, 0, y + ht);
  body.addColorStop(0, alpha(o.tint ?? "#141c2e", (o.a ?? 0.86) * 0.92));
  body.addColorStop(1, alpha("#05070d", o.a ?? 0.86));
  g.fillStyle = body;
  g.fill();
  g.shadowBlur = 0;
  g.save();
  rr(g, x, y, w, ht, r);
  g.clip();
  const sheen = g.createLinearGradient(0, y, 0, y + Math.min(ht, 90 * u));
  sheen.addColorStop(0, "rgba(255,255,255,0.10)");
  sheen.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = sheen;
  g.fillRect(x, y, w, Math.min(ht, 90 * u));
  g.restore();
  const rim = g.createLinearGradient(x, y, x + w, y + ht);
  rim.addColorStop(0, alpha(o.edge, 0.95));
  rim.addColorStop(0.5, alpha(o.edge, 0.25));
  rim.addColorStop(1, alpha(o.edge, 0.7));
  rr(g, x, y, w, ht, r);
  g.lineWidth = 2 * u;
  g.strokeStyle = rim;
  g.stroke();
  g.restore();
}

/** Sparks thrown out from a point: `age` seconds since the burst. */
export function sparks(
  h: HudCtx,
  x: number,
  y: number,
  age: number,
  o: { seed: number; color: string; n?: number; reach?: number; life?: number },
) {
  const life = o.life ?? 1.1;
  if (age < 0 || age > life) return;
  const { g, u } = h;
  const r = seeded(o.seed);
  const k = age / life;
  g.save();
  g.globalCompositeOperation = "lighter";
  for (let i = 0; i < (o.n ?? 26); i++) {
    const ang = r() * Math.PI * 2;
    const sp = (0.4 + r() * 0.6) * (o.reach ?? 160) * u;
    const d = sp * (1 - (1 - k) ** 2.4);
    const px = x + Math.cos(ang) * d;
    const py = y + Math.sin(ang) * d + 40 * u * k * k;
    const s = (1.2 + r() * 2.6) * u * (1 - k);
    g.globalAlpha = (1 - k) * (0.5 + r() * 0.5);
    g.fillStyle = r() < 0.35 ? "#ffffff" : o.color;
    g.beginPath();
    g.arc(px, py, s, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

/** Drifting embers or dust over a whole frame, for depth in quiet moments. */
export function motes(
  h: HudCtx,
  color: string,
  o: { seed?: number; n?: number; a?: number } = {},
) {
  const { g, w, h: H, u, sec } = h;
  const r = seeded(o.seed ?? 7);
  g.save();
  g.globalCompositeOperation = "lighter";
  for (let i = 0; i < (o.n ?? 40); i++) {
    const x0 = r() * w;
    const y0 = r() * H;
    const sp = 6 + r() * 18;
    const ph = r() * 6.28;
    const x = (x0 + Math.sin(sec * 0.4 + ph) * 18 * u + w) % w;
    const y = (((y0 - sec * sp * u) % H) + H) % H;
    g.globalAlpha =
      (o.a ?? 0.35) * (0.4 + 0.6 * Math.abs(Math.sin(sec * 0.8 + ph)));
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, y, (0.8 + r() * 1.8) * u, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

/**
 * Type that rises into place letter by letter with a short blur of light, as `k` goes 0 to 1.
 * Returns the width it took.
 */
export function riseText(
  h: HudCtx,
  txt: string,
  x: number,
  y: number,
  k: number,
  o: {
    size: number;
    color: string;
    align?: CanvasTextAlign;
    glow?: string;
    weight?: number;
    family?: string;
  },
) {
  const { g, u } = h;
  g.save();
  g.font = `${o.weight ?? 800} ${o.size * u}px ${o.family ?? h.font.display}`;
  g.textBaseline = "alphabetic";
  const full = g.measureText(txt).width;
  let cx =
    o.align === "center" ? x - full / 2 : o.align === "right" ? x - full : x;
  const chars = [...txt];
  chars.forEach((ch, i) => {
    const t = Math.min(1, Math.max(0, (k * (chars.length + 6)) / 7 - i / 7));
    const cw = g.measureText(ch).width;
    if (t > 0) {
      g.globalAlpha = t;
      g.textAlign = "left";
      if (o.glow) {
        g.shadowColor = o.glow;
        g.shadowBlur = (6 + 30 * (1 - t)) * u;
      }
      g.fillStyle = o.color;
      g.fillText(ch, cx, y + (1 - pop(t)) * o.size * 0.5 * u);
    }
    cx += cw;
  });
  g.restore();
  return full;
}

/** Linear blend of two numbers. */
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/**
 * A hurricane seen from above: three spiral bands turning counterclockwise (the northern
 * hemisphere way) around a bright core and a dark eye. `a` fades the whole storm.
 */
export function spiral(
  h: HudCtx,
  x: number,
  y: number,
  r: number,
  rot: number,
  color: string,
  a = 1,
) {
  if (a <= 0 || r <= 0) return;
  const { g } = h;
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.globalCompositeOperation = "lighter";
  g.lineCap = "round";
  for (let arm = 0; arm < 3; arm++) {
    const off = (arm * Math.PI * 2) / 3;
    g.beginPath();
    for (let t = 0; t <= 1.0001; t += 0.025) {
      const ang = off + t * Math.PI * 2.3;
      const rr = r * (0.14 + t * 0.86);
      const px = Math.cos(ang) * rr;
      const py = Math.sin(ang) * rr;
      if (t === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.lineWidth = r * 0.2;
    g.strokeStyle = alpha(color, 0.12 * a);
    g.stroke();
    g.lineWidth = r * 0.07;
    g.strokeStyle = alpha(color, 0.28 * a);
    g.stroke();
    g.lineWidth = r * 0.018;
    g.strokeStyle = alpha("#ffffff", 0.3 * a);
    g.stroke();
  }
  const core = g.createRadialGradient(0, 0, 0, 0, 0, r * 0.42);
  core.addColorStop(0, alpha("#ffffff", 0.55 * a));
  core.addColorStop(0.35, alpha(color, 0.4 * a));
  core.addColorStop(1, alpha(color, 0));
  g.fillStyle = core;
  g.beginPath();
  g.arc(0, 0, r * 0.42, 0, Math.PI * 2);
  g.fill();
  g.globalCompositeOperation = "source-over";
  g.fillStyle = `rgba(4,6,12,${0.85 * a})`;
  g.beginPath();
  g.arc(0, 0, r * 0.065, 0, Math.PI * 2);
  g.fill();
  g.restore();
}
