import type { Mark } from "@/lib/newsroom/show";
import { project, unproject, type Cam } from "../map/camera";
import { alpha, easeIO, ramp, TAU, type Frame } from "./pen";

/** Drawing on a board, the way a meteorologist does on air (9.2b). */
const inkOf = (f: Frame, m: Mark) =>
  [f.look.accent, "#ffffff", f.look.hot][m.ink];
/** How long a mark takes to draw itself. */
const LONG = { pen: 0.9, arrow: 0.75, ring: 0.8, spot: 0.6 };
type P = [number, number];

/** A drawn line with the wobble of a finger taken out, and no more spots than it needs. */
export function tidy(pts: P[], step: number): P[] {
  const out: P[] = [pts[0]];
  for (const p of pts) {
    const q = out[out.length - 1];
    if (Math.hypot(p[0] - q[0], p[1] - q[1]) >= step) out.push(p);
  }
  const end = pts[pts.length - 1];
  if (out[out.length - 1] !== end) out.push(end);
  const soft = out.map((p, i): P => {
    const [a, b] = [out[i - 1], out[i + 1]];
    return a && b
      ? [(a[0] + p[0] * 2 + b[0]) / 4, (a[1] + p[1] * 2 + b[1]) / 4]
      : p;
  });
  const skip = Math.ceil(soft.length / 64);
  return soft.filter((_, i) => i % skip === 0 || i === soft.length - 1);
}
/** Spots in the picture (broadcast pixels) as they are kept: on the map, or on the picture. */
export function kept(pts: P[], cam: Cam | undefined, w: number, h: number) {
  return pts.map(([x, y]): P =>
    cam ? unproject(cam, x, y, w, h) : [x / w, y / h],
  );
}
/** A curve through every spot. */
function smooth(p: P[]): P[] {
  if (p.length < 3) return p;
  const out: P[] = [];
  for (let i = 0; i < p.length - 1; i++) {
    const [a, b, c, d] = [
      p[i - 1] ?? p[i],
      p[i],
      p[i + 1],
      p[i + 2] ?? p[i + 1],
    ];
    for (let k = 0; k < 6; k++) {
      const t = k / 6;
      const [t2, t3] = [t * t, t * t * t];
      const at = (q: 0 | 1) =>
        0.5 *
        (2 * b[q] +
          (c[q] - a[q]) * t +
          (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 +
          (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3);
      out.push([at(0), at(1)]);
    }
  }
  out.push(p[p.length - 1]);
  return out;
}
/** The part of a line drawn so far. */
function some(p: P[], k: number): P[] {
  if (k >= 1) return p;
  let long = 0;
  for (let i = 1; i < p.length; i++)
    long += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
  let left = long * k;
  const out = [p[0]];
  for (let i = 1; i < p.length; i++) {
    const d = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
    if (d >= left) {
      const q = d ? left / d : 0;
      out.push([
        p[i - 1][0] + (p[i][0] - p[i - 1][0]) * q,
        p[i - 1][1] + (p[i][1] - p[i - 1][1]) * q,
      ]);
      return out;
    }
    left -= d;
    out.push(p[i]);
  }
  return out;
}
function trace(f: Frame, p: P[]) {
  f.g.beginPath();
  p.forEach(([x, y], i) => (i ? f.g.lineTo(x, y) : f.g.moveTo(x, y)));
}
/** One stroke: dark under it so it reads on any map, a glow, the ink, and light along the middle. */
function stroke(f: Frame, p: P[], ink: string, wide = 11) {
  if (p.length < 2) return;
  const { g } = f;
  g.lineCap = g.lineJoin = "round";
  trace(f, p);
  for (const [w, c] of [
    [wide * 3.4, alpha(ink, 0.16)],
    [wide * 1.9, "rgba(0,0,0,0.42)"],
    [wide, ink],
    [wide * 0.28, "rgba(255,255,255,0.65)"],
  ] as const) {
    g.lineWidth = w;
    g.strokeStyle = c;
    g.stroke();
  }
}
function head(f: Frame, p: P[], ink: string, k: number) {
  const [x, y] = p[p.length - 1];
  // Aimed along the last stretch, not the last twitch of a finger.
  let i = p.length - 2;
  while (i > 0 && Math.hypot(p[i][0] - x, p[i][1] - y) < 46) i--;
  const a = Math.atan2(y - p[i][1], x - p[i][0]);
  const { g } = f;
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.scale(k, k);
  g.beginPath();
  g.moveTo(34, 0);
  g.lineTo(-26, 30);
  g.lineTo(-13, 0);
  g.lineTo(-26, -30);
  g.closePath();
  g.lineJoin = "round";
  g.lineWidth = 12;
  g.strokeStyle = "rgba(0,0,0,0.45)";
  g.stroke();
  g.fillStyle = ink;
  g.fill();
  g.restore();
}
/** A ring's edge: just past once around and never quite round, like a marker. */
const round = (a: P, b: P, turns: number, n: number): P[] =>
  Array.from({ length: n + 1 }, (_, i): P => {
    const q = (i / n) * TAU * turns - 2.2;
    const r =
      1 + 0.02 * Math.sin(q * 1.7) + 0.05 * (i / n - 0.5) * (turns - 1) * 9;
    return [
      (a[0] + b[0]) / 2 + (Math.abs(b[0] - a[0]) / 2) * r * Math.cos(q),
      (a[1] + b[1]) / 2 + (Math.abs(b[1] - a[1]) / 2) * r * Math.sin(q),
    ];
  });

let veil: HTMLCanvasElement | null = null;
/** Everything goes dim but the spots being talked about. */
function spots(f: Frame, all: { edge: P[]; k: number }[]) {
  const most = Math.max(...all.map((x) => x.k));
  if (most <= 0) return;
  const W = 240;
  const H = Math.round((W * f.h) / f.w);
  veil ??= document.createElement("canvas");
  if (veil.width !== W || veil.height !== H) [veil.width, veil.height] = [W, H];
  const g = veil.getContext("2d")!;
  g.globalCompositeOperation = "source-over";
  g.clearRect(0, 0, W, H);
  g.fillStyle = `rgba(2,5,14,${0.66 * most})`;
  g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = "destination-out";
  const s = W / f.w;
  for (const { edge, k } of all) {
    const grow = 1.5 - 0.5 * k;
    const [cx, cy] = [0, 1].map(
      (q) => edge.reduce((n, p) => n + p[q], 0) / edge.length,
    );
    // The same shape three times, a little smaller each, makes a soft edge.
    for (const [r, a] of [
      [1.12, 0.35],
      [1.05, 0.5],
      [0.98, 1],
    ]) {
      g.beginPath();
      edge.forEach(([x, y], i) => {
        const X = (cx + (x - cx) * r * grow) * s;
        const Y = (cy + (y - cy) * r * grow) * s;
        if (i) g.lineTo(X, Y);
        else g.moveTo(X, Y);
      });
      g.fillStyle = `rgba(0,0,0,${a * k})`;
      g.fill();
    }
  }
  f.g.save();
  f.g.imageSmoothingQuality = "high";
  f.g.drawImage(veil, 0, 0, f.w, f.h);
  f.g.restore();
}
/** Times for marks nobody set: one after another once the board has settled. */
export const timed = (marks: Mark[]) =>
  marks.map((m, i) => ({ ...m, at: m.at ?? 2.6 + i * 1.5 }));

export function drawMarks(f: Frame, marks: Mark[], t: number) {
  const { g, w, h, cam } = f;
  const put = (m: Mark, p: P): P => {
    if (!m.map) return [p[0] * w, p[1] * h];
    const [x, y] = project(cam!, p[0], p[1], w, h);
    return [x, y];
  };
  const live = timed(marks)
    .filter((m) => t > m.at && (!m.map || cam) && m.pts.length > 1)
    .map((m) => ({ m, k: ramp(m.at, m.at + LONG[m.kind], t) }));
  if (!live.length) return;
  g.save();
  const lit = live.filter((x) => x.m.kind === "spot");
  if (lit.length)
    spots(
      f,
      lit.map(({ m, k }) => ({
        k: easeIO(k),
        edge: round(m.pts[0], m.pts[1], 1, 48).map((p) => put(m, p)),
      })),
    );
  for (const { m, k } of live) {
    const ink = inkOf(f, m);
    if (m.kind === "spot") continue;
    if (m.kind === "ring") {
      const edge = round(m.pts[0], m.pts[1], 1.07, 90).map((p) => put(m, p));
      stroke(f, some(edge, easeIO(k)), ink);
      continue;
    }
    const line = some(smooth(m.pts.map((p) => put(m, p))), easeIO(k));
    stroke(f, line, ink);
    if (m.kind === "arrow" && line.length > 1)
      head(f, line, ink, 0.55 + 0.45 * k);
  }
  g.restore();
}
