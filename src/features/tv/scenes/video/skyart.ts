import { alpha } from "./clip";

/** Small drawing pieces for the sky videos (Z2 17 and 18): colors, a steady random, clouds and a horizon. */
const hex = (c: string) => {
  const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})/i.exec(c.trim());
  return m
    ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)]
    : [128, 128, 128];
};

/** A color between two hex colors (0 gives `a`, 1 gives `b`), as hex. */
export function mix(a: string, b: string, t: number) {
  const q = Math.min(1, Math.max(0, t));
  const [r0, g0, b0] = hex(a);
  const [r1, g1, b1] = hex(b);
  const h = (x: number, y: number) =>
    Math.round(x + (y - x) * q)
      .toString(16)
      .padStart(2, "0");
  return `#${h(r0, r1)}${h(g0, g1)}${h(b0, b1)}`;
}

/** The same numbers every time for a seed (a sky that never jumps between frames). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A soft cumulus: a flat dark base, then many overlapping puffs that fade out at their edges (no
 * visible discs), a lit top on the bigger ones, and a shaded underside. `a` is how opaque.
 */
export function cloud(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  lit: string,
  shade: string,
  a: number,
  seed = 1,
) {
  const r = rng(seed);
  const n = 13;
  const puffs: { px: number; py: number; rad: number }[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const env = Math.pow(Math.sin(t * Math.PI), 0.7);
    const rad = h * (0.2 + 0.34 * env * (0.65 + 0.5 * r()));
    puffs.push({
      px: x + (t - 0.5) * w * 0.9 + (r() - 0.5) * w * 0.05,
      py: y - env * h * (0.18 + 0.2 * r()) + rad * 0.15,
      rad,
    });
  }
  const body = mix(lit, shade, 0.5);
  g.save();
  g.globalAlpha *= a;
  const blob = (
    px: number,
    py: number,
    rx: number,
    ry: number,
    c: string,
    o: number,
  ) => {
    const rg = g.createRadialGradient(px, py, 0, px, py, rx);
    rg.addColorStop(0, alpha(c, o));
    rg.addColorStop(0.55, alpha(c, o * 0.55));
    rg.addColorStop(1, alpha(c, 0));
    g.fillStyle = rg;
    g.save();
    g.translate(px, py);
    g.scale(1, ry / rx);
    g.translate(-px, -py);
    g.beginPath();
    g.arc(px, py, rx, 0, Math.PI * 2);
    g.fill();
    g.restore();
  };
  // The shaded underside, flat and wide.
  blob(x, y + h * 0.12, w * 0.5, h * 0.22, shade, 0.55);
  // The body, then the sunlit tops.
  for (const p of puffs) blob(p.px, p.py, p.rad * 1.7, p.rad * 1.05, body, 0.7);
  for (const p of puffs)
    if (p.rad > h * 0.3)
      blob(
        p.px - p.rad * 0.1,
        p.py - p.rad * 0.32,
        p.rad * 1.15,
        p.rad * 0.7,
        lit,
        0.7,
      );
  g.restore();
}

/** A long thin streak of high cloud, the kind that holds sunset color longest. */
export function streak(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  a: number,
  tilt = -0.08,
) {
  g.save();
  g.translate(x, y);
  g.rotate(tilt);
  const rg = g.createRadialGradient(0, 0, 0, 0, 0, w / 2);
  rg.addColorStop(0, alpha(color, a));
  rg.addColorStop(0.6, alpha(color, a * 0.4));
  rg.addColorStop(1, alpha(color, 0));
  g.fillStyle = rg;
  g.scale(1, h / w);
  g.beginPath();
  g.arc(0, 0, w / 2, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

/** Hills with a pine tree line along the bottom of a window, in one dark color. */
export function horizon(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  seed = 7,
) {
  const r = rng(seed);
  const hillAt = (t: number) =>
    y +
    h *
      (0.62 -
        0.16 * Math.sin(t * 4.1 + seed) -
        0.07 * Math.sin(t * 9.7 + seed * 2) -
        0.03 * Math.sin(t * 21 + seed * 3));
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(x, y + h);
  const steps = 120;
  for (let i = 0; i <= steps; i++)
    g.lineTo(x + (i / steps) * w, hillAt(i / steps));
  g.lineTo(x + w, y + h);
  g.closePath();
  g.fill();
  // Pines in clusters with gaps between, each a narrow spire standing on the hill.
  const unit = w / 90;
  let px = x;
  while (px < x + w) {
    const t = (px - x) / w;
    const dense = 0.5 + 0.5 * Math.sin(t * 13 + seed * 5);
    const gap = r() < 0.12 * (1.1 - dense);
    const tw = unit * (0.5 + 0.9 * r());
    if (!gap) {
      const th = h * (0.1 + 0.3 * dense * (0.4 + 0.6 * r()));
      const base = hillAt(t) + 3;
      g.beginPath();
      g.moveTo(px - tw, base);
      g.lineTo(px - tw * 0.55, base - th * 0.45);
      g.lineTo(px - tw * 0.8, base - th * 0.45);
      g.lineTo(px, base - th);
      g.lineTo(px + tw * 0.8, base - th * 0.45);
      g.lineTo(px + tw * 0.55, base - th * 0.45);
      g.lineTo(px + tw, base);
      g.closePath();
      g.fill();
    }
    px += tw * (0.9 + 0.8 * r());
  }
}
