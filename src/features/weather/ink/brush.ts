/**
 * The brush behind the hand-drawn weather icons (upgrade 10.1). Every line is a shape with its own
 * weight: it swells, thins out at its ends and leans the way a real nib does. Everything is drawn
 * on a 100 by 100 sheet and moves with `t`, 0 to 1 around one loop, so the last frame meets the
 * first.
 */
export type G = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export type P = [number, number];
export type Inks = Record<
  | "sun"
  | "hot"
  | "moon"
  | "cloud"
  | "dark"
  | "rain"
  | "snow"
  | "ice"
  | "bolt"
  | "fog"
  | "wind"
  | "smoke"
  | "dust",
  string
>;
export type Pen = {
  g: G;
  /** 0 to 1 around the loop. */
  t: number;
  /** Room for the fine lines: curls, hatching, small drops. */
  fine: boolean;
  /** The weight of a main line. */
  w: number;
  c: Inks;
};

/** Seconds in one loop. */
export const LOOP = 4;
export const TAU = Math.PI * 2;
/** A swing that fits the loop `n` times. */
export const wave = (t: number, n = 1, at = 0) => Math.sin(TAU * (t * n + at));
export const frac = (x: number) => x - Math.floor(x);
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const ramp = (x: number, a: number, b: number) => {
  const k = clamp((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};

const seen = new Map<string, [number, number, number]>();
function rgb(hex: string) {
  let v = seen.get(hex);
  if (!v) {
    const h = hex.replace("#", "");
    const n = (i: number) => parseInt(h.slice(i, i + 2), 16) || 0;
    v = [n(0), n(2), n(4)];
    seen.set(hex, v);
  }
  return v;
}
export const fade = (hex: string, a: number) => {
  const [r, g, b] = rgb(hex);
  return `rgba(${r},${g},${b},${clamp(a).toFixed(3)})`;
};
export const mix = (a: string, b: string, k: number) => {
  const [x, y] = [rgb(a), rgb(b)];
  return `#${x
    .map((v, i) =>
      Math.round(v + (y[i] - v) * k)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
};

/** One brush line. `a` and `b`: how much of it goes into swelling and thinning. */
export function ink(
  g: G,
  p: P[],
  w: number,
  { a = 0.25, b = 0.35, nib = 0.28, tip = 0.12 } = {},
) {
  const n = p.length - 1;
  if (n < 1) return;
  const back: P[] = [];
  g.beginPath();
  for (let i = 0; i <= n; i++) {
    const [q, r] = [p[Math.max(0, i - 1)], p[Math.min(n, i + 1)]];
    const [dx, dy] = [r[0] - q[0], r[1] - q[1]];
    const d = Math.hypot(dx, dy) || 1;
    const u = i / n;
    const swell = Math.min(
      a ? ramp(u, -0.001, a) : 1,
      b ? ramp(1 - u, -0.001, b) : 1,
    );
    const lean = 1 - nib + (nib * Math.abs(dx * 0.45 + dy * 0.89)) / d;
    const k = (w / 2) * (tip + (1 - tip) * swell) * lean;
    const [x, y] = [(-dy / d) * k, (dx / d) * k];
    if (i) g.lineTo(p[i][0] + x, p[i][1] + y);
    else g.moveTo(p[i][0] + x, p[i][1] + y);
    back.push([p[i][0] - x, p[i][1] - y]);
  }
  for (let i = n; i >= 0; i--) g.lineTo(back[i][0], back[i][1]);
  g.closePath();
  g.fill();
}
/** The same line in a color of its own. The light around it comes from `bloom`, all at once. */
export function lit(
  g: G,
  p: P[],
  w: number,
  color: string,
  o?: Parameters<typeof ink>[3],
) {
  g.fillStyle = color;
  ink(g, p, w, o);
}
/** Light spilling off everything drawn: small soft copies laid behind the picture. */
export function bloom(
  g: G,
  size: number,
  a: OffscreenCanvas,
  b: OffscreenCanvas,
) {
  const spread = (to: OffscreenCanvas, from: CanvasImageSource) => {
    const q = to.getContext("2d", { willReadFrequently: true })!;
    q.clearRect(0, 0, to.width, to.height);
    q.imageSmoothingQuality = "high";
    q.drawImage(from, 0, 0, to.width, to.height);
  };
  spread(a, g.canvas);
  spread(b, a);
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = "destination-over";
  g.imageSmoothingQuality = "high";
  g.globalAlpha = 0.45;
  g.drawImage(a, 0, 0, size, size);
  g.globalAlpha = 0.55;
  g.drawImage(b, 0, 0, size, size);
  g.restore();
}

export function arc(
  x: number,
  y: number,
  r: number,
  from: number,
  to: number,
  n = 16,
  ry = r,
): P[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / n;
    return [x + Math.cos(a) * r, y + Math.sin(a) * ry];
  });
}
/** A smooth line through a few points. */
export function curve(pts: P[], per = 7): P[] {
  const out: P[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [a, b, c, d] = [
      pts[Math.max(0, i - 1)],
      pts[i],
      pts[i + 1],
      pts[Math.min(pts.length - 1, i + 2)],
    ];
    for (let j = 0; j < per; j++) {
      const u = j / per;
      const at = (k: 0 | 1) =>
        0.5 *
        (2 * b[k] +
          (c[k] - a[k]) * u +
          (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u * u +
          (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u * u * u);
      out.push([at(0), at(1)]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}
/** The stretch of a line between two shares of it. */
export function part(p: P[], from: number, to: number, n = 18): P[] {
  const [a, b] = [clamp(from), clamp(to)];
  if (b - a < 0.01) return [];
  const last = p.length - 1;
  return Array.from({ length: n + 1 }, (_, i) => {
    const u = (a + ((b - a) * i) / n) * last;
    const j = Math.min(last - 1, Math.floor(u));
    const k = u - j;
    return [
      p[j][0] + (p[j + 1][0] - p[j][0]) * k,
      p[j][1] + (p[j + 1][1] - p[j][1]) * k,
    ];
  });
}
/** The tiny change between one hand-drawn frame and the next: eight drawings a second. */
export function alive(pen: Pen, p: P[], seed: number, amp = 0.32): P[] {
  if (!pen.fine) return p;
  const f = (Math.floor(pen.t * LOOP * 8 + 0.001) % 4) * 2.3 + seed * 1.7;
  const n = p.length - 1;
  return p.map(([x, y], i) => {
    const u = (i / n) * TAU;
    return [
      x + amp * (Math.sin(u * 1.3 + f) + 0.5 * Math.sin(u * 2.7 + f * 1.7)),
      y + amp * (Math.sin(u * 1.6 + f * 1.9) + 0.5 * Math.sin(u * 3.1 + f)),
    ];
  });
}
export function glow(
  g: G,
  x: number,
  y: number,
  r: number,
  color: string,
  a: number,
  mid = 0.4,
) {
  // Light must be gone before the edge of the sheet, or the edge shows.
  r = Math.min(r, Math.max(r * 0.3, Math.min(x, y, 100 - x, 100 - y)));
  const q = g.createRadialGradient(x, y, 0, x, y, r);
  q.addColorStop(0, fade(color, a));
  q.addColorStop(mid, fade(color, a * 0.42));
  q.addColorStop(1, fade(color, 0));
  g.fillStyle = q;
  g.fillRect(x - r, y - r, r * 2, r * 2);
}
export function dot(g: G, x: number, y: number, r: number) {
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
}
