import { D, placeAt, R, S, SHOWN } from "./diamondRing";

/**
 * The light behind Storm Diamonds as it opens: a lattice of squares the size of the pages, a wave
 * running out through it, streaks behind each page, and lightning along the seam as it docks.
 * Two canvases, one under the pages and one over them, drawn only while something moves.
 */

type Rgb = string;
/** The original's timing: each page takes half a second, a fifth of a second after the last. */
const EVERY = 200;
const SLIDE = 500;
export const OPEN_MS = EVERY * (SHOWN - 1) + SLIDE;
const LAST = OPEN_MS + 900;

/** CSS `ease`, so a streak keeps up with its page. */
function ease(x: number) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  let t = x;
  for (let i = 0; i < 6; i++) {
    const u = 1 - t;
    const X = 3 * u * u * t * 0.25 + 3 * u * t * t * 0.25 + t * t * t - x;
    const d = 0.75 * u * u + 1.5 * t * t;
    t = Math.min(1, Math.max(0, t - X / (d || 1)));
  }
  const u = 1 - t;
  return 3 * u * u * t * 0.1 + 3 * u * t * t + t * t * t;
}

/** Repeatable noise, 0 to 1. */
const noise = (n: number) => {
  const v = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
};

function diamond(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.beginPath();
  g.moveTo(x, y - r);
  g.lineTo(x + r, y);
  g.lineTo(x, y + r);
  g.lineTo(x - r, y);
  g.closePath();
}

export type Scene = {
  /** The button's middle, once risen, in the canvas's own px. */
  x: number;
  y: number;
  w: number;
  h: number;
  left: boolean;
  accent: Rgb;
  /** The color of the page docking at each place, bottom to top; undefined where none does. */
  colors: (Rgb | undefined)[];
};

function begin(g: CanvasRenderingContext2D, c: Scene, k: number) {
  g.setTransform(k, 0, 0, k, 0, 0);
  g.clearRect(0, 0, c.w, c.h);
  g.translate(c.x, c.y);
  g.globalCompositeOperation = "lighter";
  g.lineJoin = "round";
  g.lineCap = "round";
}

/** A crackle between two points, new every few frames. */
function arc(
  g: CanvasRenderingContext2D,
  [ax, ay]: number[],
  [bx, by]: number[],
  seed: number,
  rgb: Rgb,
  a: number,
) {
  const n = 20;
  const len = Math.hypot(bx - ax, by - ay);
  const nx = -(by - ay) / len;
  const ny = (bx - ax) / len;
  g.beginPath();
  for (let m = 0; m <= n; m++) {
    const f = m / n;
    // A wide wander with a fine crackle on it, pinned at both ends.
    const w0 = Math.floor(m / 4);
    const w1 = noise(seed * 13.7 + w0 * 3.3);
    const w2 = noise(seed * 13.7 + (w0 + 1) * 3.3);
    const wide = w1 + ((w2 - w1) * (m % 4)) / 4 - 0.5;
    const fine = noise(seed * 7.1 + m * 5.9) - 0.5;
    const jag = (wide * 17 + fine * 7) * (1 - Math.abs(f * 2 - 1) ** 4);
    const x = ax + (bx - ax) * f + nx * jag;
    const y = ay + (by - ay) * f + ny * jag;
    if (m) g.lineTo(x, y);
    else g.moveTo(x, y);
  }
  for (const [w, o] of [
    [11, 0.16],
    [4.5, 0.55],
    [1.5, 1],
  ]) {
    g.lineWidth = w;
    g.strokeStyle =
      w < 2 ? `rgba(255, 255, 255, ${a * o})` : `rgba(${rgb}, ${a * o})`;
    g.stroke();
  }
}

/** Under the pages, `t` ms after the tap: the lattice with its wave, and the streaks. */
export function drawUnder(
  g: CanvasRenderingContext2D,
  c: Scene,
  t: number,
  k: number,
) {
  begin(g, c, k);

  // The lattice: squares in line with the pages, brighter where the wave is passing.
  const far = 6;
  const wave = (t / 1000) * 620;
  const rise = Math.min(1, t / 500);
  for (let i = -far; i <= far; i++)
    for (let j = -far; j <= far; j++) {
      if (Math.abs(i) <= 1 && Math.abs(j) <= 1) continue;
      const x = ((i - j) * R) / 2;
      const y = ((i + j) * R) / 2;
      if (
        c.x + x < -D ||
        c.x + x > c.w + D ||
        c.y + y < -D ||
        c.y + y > c.h + D
      )
        continue;
      const d = Math.hypot(x, y);
      const fade = Math.max(0, 1 - d / 470);
      if (!fade) continue;
      const off = (wave - d) / 70;
      const crest = off > -1 && off < 2.6 ? Math.exp(-off * off * 0.9) : 0;
      const n = noise(i * 31 + j * 7);
      const still = 0.1 * rise * fade * (0.45 + 0.55 * n);
      const a = still + crest * fade * 0.5;
      diamond(g, x, y, D * 0.95);
      if (crest > 0.05) {
        g.fillStyle = `rgba(${c.accent}, ${crest * fade * 0.13 * (0.3 + n)})`;
        g.fill();
      }
      g.lineWidth = 1;
      g.strokeStyle = `rgba(${c.accent}, ${a})`;
      g.stroke();
    }

  c.colors.forEach((rgb, p) => {
    if (!rgb) return;
    const [sx, sy] = placeAt(p, c.left);
    const t0 = p * EVERY;
    const go = (t - t0) / SLIDE;
    const len = Math.hypot(sx, sy);
    const ux = sx / len;
    const uy = sy / len;

    // Streaks behind the page as it slides out.
    if (go > 0 && go < 1.7) {
      const at = ease(go);
      const a = Math.min(1, go * 4) * Math.max(0, 1 - Math.max(0, go - 0.7));
      for (const side of [-0.62, -0.3, 0, 0.3, 0.62]) {
        const ox = -uy * S * side;
        const oy = ux * S * side;
        const hx = sx * at + ox;
        const hy = sy * at + oy;
        const bx = hx - ux * len * 0.95 * Math.min(1, at * 1.2);
        const by = hy - uy * len * 0.95 * Math.min(1, at * 1.2);
        const l = g.createLinearGradient(bx, by, hx, hy);
        l.addColorStop(0, `rgba(${rgb}, 0)`);
        l.addColorStop(1, `rgba(${rgb}, ${0.55 * a})`);
        g.strokeStyle = l;
        g.lineWidth = side ? 1.5 : 3;
        g.beginPath();
        g.moveTo(bx, by);
        g.lineTo(hx, hy);
        g.stroke();
      }
    }
  });
}

/**
 * Over the pages: as each one docks, a flash its own shape, sparks, and lightning that welds the
 * seams it shares with the button and with the page before it.
 */
export function drawOver(
  g: CanvasRenderingContext2D,
  c: Scene,
  t: number,
  k: number,
) {
  begin(g, c, k);
  c.colors.forEach((rgb, p) => {
    if (!rgb) return;
    const [sx, sy] = placeAt(p, c.left);
    const len = Math.hypot(sx, sy);
    const ux = sx / len;
    const uy = sy / len;
    // `ease` is all but still before its end, so the weld comes a little early.
    const s = t - p * EVERY - SLIDE * 0.7;
    if (s < 0 || s > 760) return;
    const q = s / 760;
    diamond(g, sx, sy, D * (0.98 + 0.5 * (1 - (1 - q) ** 3)));
    g.lineWidth = 2.2 * (1 - q) + 0.3;
    g.strokeStyle = `rgba(${rgb}, ${0.9 * (1 - q) ** 1.6})`;
    g.stroke();

    if (s < 380) {
      const beat = Math.floor(s / 48);
      const a = (1 - s / 380) ** 0.7 * (0.5 + 0.5 * noise(beat * 3 + p * 9));
      const before = p > 0 && c.colors[p - 1] ? placeAt(p - 1, c.left) : null;
      // Beside the button they share a whole side; above, below and across from it, a corner.
      if (p % 2) {
        const mx = sx / 2;
        const my = sy / 2;
        const w = S * 0.5;
        arc(
          g,
          [mx - uy * w, my + ux * w],
          [mx + uy * w, my - ux * w],
          beat + p * 17,
          rgb,
          a,
        );
      }
      if (before) {
        const mx = (sx + before[0]) / 2;
        const my = (sy + before[1]) / 2;
        const l = Math.hypot(sx - before[0], sy - before[1]);
        const vx = ((sx - before[0]) / l) * S * 0.5;
        const vy = ((sy - before[1]) / l) * S * 0.5;
        arc(
          g,
          [mx - vy, my + vx],
          [mx + vy, my - vx],
          beat + p * 41,
          rgb,
          a * 0.9,
        );
      }
      // The corner where the light first jumps from the button.
      const hx = ux * D * (p % 2 ? S / 2 / D : 1);
      const hy = uy * D * (p % 2 ? S / 2 / D : 1);
      const spot = g.createRadialGradient(hx, hy, 0, hx, hy, 26);
      spot.addColorStop(0, `rgba(255, 255, 255, ${a * 0.9})`);
      spot.addColorStop(0.25, `rgba(${rgb}, ${a * 0.55})`);
      spot.addColorStop(1, `rgba(${rgb}, 0)`);
      g.fillStyle = spot;
      g.fillRect(hx - 26, hy - 26, 52, 52);
    }
    for (let m = 0; m < 14; m++) {
      const n1 = noise(p * 50 + m * 1.7);
      const n2 = noise(p * 90 + m * 2.9 + 4);
      const life = 340 + 380 * n2;
      if (s > life) continue;
      const f = s / life;
      const dir = Math.atan2(uy, ux) + ((m + n1) / 14 - 0.5) * 3.9;
      const out = D * 0.7 + (18 + 58 * n2) * (1 - (1 - f) ** 2);
      const x = sx + Math.cos(dir) * out;
      const y = sy + Math.sin(dir) * out + 16 * f * f;
      const tail = 7 * (1 - f) + 1;
      g.lineWidth = 1.7 * (1 - f) + 0.3;
      g.strokeStyle = `rgba(${m % 3 ? rgb : "255, 255, 255"}, ${(1 - f) * 0.95})`;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x - Math.cos(dir) * tail, y - Math.sin(dir) * tail);
      g.stroke();
    }
  });
}

/** Plays the opening on both canvases; the function it returns stops it. `still` leaves only the lattice. */
export function playDiamonds(
  under: HTMLCanvasElement,
  over: HTMLCanvasElement,
  scene: Scene,
  still = false,
) {
  const k = Math.min(2, devicePixelRatio || 1);
  const [a, b] = [under, over].map((c) => {
    c.width = Math.round(scene.w * k);
    c.height = Math.round(scene.h * k);
    return c.getContext("2d");
  });
  if (!a || !b) return () => {};
  if (still) {
    drawUnder(a, scene, 1e6, k);
    return () => {};
  }
  let raf = 0;
  const t0 = performance.now();
  const step = (now: number) => {
    const t = now - t0 < LAST ? now - t0 : 1e6;
    drawUnder(a, scene, t, k);
    drawOver(b, scene, t, k);
    if (t < LAST) raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return () => cancelAnimationFrame(raf);
}
