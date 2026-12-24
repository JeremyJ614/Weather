import { alpha, rr, type HudCtx } from "@/features/tv/scenes/video/clip";
import {
  back,
  easeIO,
  pop,
  ramp,
  TAU,
  txt,
  wide,
  wrap,
} from "@/features/targetfilm/ink";
import type { Look } from "@/lib/newsroom/looks";
import type { Relief, Scene } from "../map/relief";
import { project, type Cam } from "../map/camera";

export { alpha, back, easeIO, pop, ramp, rr, TAU, txt, wide, wrap };

/**
 * One picture of the show being drawn (9.1). `h` is measured in broadcast pixels: 1920 by 1080, or
 * 1080 wide for tall pictures, whatever size it is really drawn at.
 */
export type Frame = HudCtx & {
  look: Look;
  relief: Relief;
  /** Taller than wide. */
  tall: boolean;
  logo: HTMLImageElement | null;
  /** The picture so far, small and soft, for glass to show through. */
  frost: Frost;
  /** Real pixels for each broadcast one. */
  dots: number;
  /** Leave the words out (a clean picture for a station's own titles). */
  bare: boolean;
  /** Where this board's map was looked at from, once it has drawn one. */
  cam?: Cam;
};

/** Title-safe edges: nothing that must be read goes outside them. */
export const SAFE = { x: 96, top: 60, bottom: 60 };

/** A blurred copy of the picture, made once a frame when the first glass asks for it. */
export class Frost {
  private a: HTMLCanvasElement | null = null;
  private b: HTMLCanvasElement | null = null;
  private made = false;
  private w = 0;
  private h = 0;
  constructor(private src: () => HTMLCanvasElement) {}
  /** The picture changed: the next glass looks again. */
  fresh() {
    this.made = false;
  }
  take() {
    const src = this.src();
    if (!this.a || !this.b) {
      this.a = document.createElement("canvas");
      this.b = document.createElement("canvas");
    }
    const w = 160;
    const h = Math.max(40, Math.round((w * src.height) / src.width));
    if (this.w !== w || this.h !== h) {
      this.a.width = this.b.width = this.w = w;
      this.a.height = this.b.height = this.h = h;
      this.made = false;
    }
    if (this.made) return this.b;
    this.made = true;
    const g = this.a.getContext("2d")!;
    const q = this.b.getContext("2d")!;
    g.imageSmoothingQuality = "high";
    g.globalAlpha = 1;
    g.drawImage(src, 0, 0, w, h);
    // Copies a step apart add up to a soft blur; the picture is tiny, so they cost nothing.
    const pass = (
      to: CanvasRenderingContext2D,
      from: HTMLCanvasElement,
      d: number,
    ) => {
      to.globalAlpha = 1;
      to.drawImage(from, 0, 0);
      let n = 1;
      for (const [x, y] of [
        [-d, 0],
        [d, 0],
        [0, -d],
        [0, d],
        [-d, -d],
        [d, d],
        [d, -d],
        [-d, d],
      ]) {
        n++;
        to.globalAlpha = 1 / n;
        to.drawImage(from, x, y);
      }
      to.globalAlpha = 1;
    };
    pass(q, this.a, 1.5);
    pass(g, this.b, 3);
    pass(q, this.a, 2);
    return this.b;
  }
}

/** The studio's map, drawn under everything at this moment. */
export function ground(f: Frame, s: Scene) {
  const { g, relief, dots, w, h } = f;
  f.cam = s.cam;
  relief.onto(g, s, w, h, dots);
  f.frost.fresh();
}
export const spotOn = (f: Frame, cam: Cam, x: number, y: number) =>
  project(cam, x, y, f.w, f.h);

/** Frosted glass over the map: the picture shows through soft, with light along the top edge. */
export function glass(
  f: Frame,
  x: number,
  y: number,
  w: number,
  h: number,
  o: {
    r?: number;
    /** How much of the glass's own color. */
    a?: number;
    /** 0 to 1 as it comes in. */
    k?: number;
    tint?: string;
    edge?: string;
  } = {},
) {
  const { g, look } = f;
  const k = o.k ?? 1;
  if (k <= 0.004 || w < 2 || h < 2) return;
  const r = o.r ?? 22;
  g.save();
  g.globalAlpha *= k;
  g.shadowColor = "rgba(0,0,0,0.5)";
  g.shadowBlur = 38 * f.dots;
  g.shadowOffsetY = 14 * f.dots;
  rr(g, x, y, w, h, r);
  g.fillStyle = look.glass;
  g.fill();
  g.shadowColor = "transparent";
  g.shadowBlur = 0;
  g.shadowOffsetY = 0;
  g.save();
  rr(g, x, y, w, h, r);
  g.clip();
  const soft = f.frost.take();
  const q = soft.width / f.w;
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = "high";
  g.drawImage(soft, x * q, y * q, w * q, h * q, x, y, w, h);
  g.fillStyle = alpha(look.glass, o.a ?? 0.66);
  g.fillRect(x, y, w, h);
  const top = g.createLinearGradient(x, y, x + w * 0.35, y + h);
  top.addColorStop(0, alpha(o.tint ?? look.second, 0.2));
  top.addColorStop(0.45, alpha(o.tint ?? look.second, 0.05));
  top.addColorStop(1, "rgba(0,0,0,0.12)");
  g.fillStyle = top;
  g.fillRect(x, y, w, h);
  g.restore();
  const rim = g.createLinearGradient(x, y, x + w * 0.6, y + h);
  rim.addColorStop(0, alpha(o.edge ?? look.ink, 0.55));
  rim.addColorStop(0.3, alpha(o.edge ?? look.ink, 0.16));
  rim.addColorStop(0.75, alpha(o.edge ?? look.ink, 0.08));
  rim.addColorStop(1, alpha(o.edge ?? look.ink, 0.3));
  rr(g, x + 0.75, y + 0.75, w - 1.5, h - 1.5, r - 0.75);
  g.lineWidth = 1.5;
  g.strokeStyle = rim;
  g.stroke();
  g.restore();
}

/** Darkness from an edge for words to stand on. */
export function scrim(
  f: Frame,
  from: "left" | "right" | "top" | "bottom",
  reach: number,
  a = 0.8,
) {
  const { g, w, h, look } = f;
  const line =
    from === "left"
      ? [0, 0, reach, 0]
      : from === "right"
        ? [w, 0, w - reach, 0]
        : from === "top"
          ? [0, 0, 0, reach]
          : [0, h, 0, h - reach];
  const q = g.createLinearGradient(line[0], line[1], line[2], line[3]);
  for (const [at, s] of [
    [0, 1],
    [0.35, 0.86],
    [0.7, 0.4],
    [1, 0],
  ])
    q.addColorStop(at, alpha(look.haze, a * s));
  g.fillStyle = q;
  g.fillRect(0, 0, w, h);
}

/** Words that read over anything. */
export function clear(f: Frame, size = 10, a = 0.75) {
  f.g.shadowColor = `rgba(0,0,0,${a})`;
  f.g.shadowBlur = size * f.dots;
  f.g.shadowOffsetY = 2 * f.dots;
}
export function plain(f: Frame) {
  f.g.shadowColor = "transparent";
  f.g.shadowBlur = 0;
  f.g.shadowOffsetY = 0;
}

/** A line of words that rises out of a slot, letter group by letter group. */
export function rise(
  f: Frame,
  s: string,
  x: number,
  y: number,
  size: number,
  color: string,
  k: number,
  o: Parameters<typeof txt>[6] = {},
) {
  if (k <= 0) return 0;
  const { g } = f;
  if (k >= 1) return txt(f, s, x, y, size, color, o);
  const w = Math.min(o.max ?? 1e6, wide(f, s, size, o));
  const left =
    o.align === "right" ? x - w : o.align === "center" ? x - w / 2 : x;
  g.save();
  g.beginPath();
  g.rect(left - 20, y - size * 1.02, w + 40, size * 1.32);
  g.clip();
  g.globalAlpha *= Math.min(1, k * 1.8);
  txt(f, s, x, y + size * 1.1 * (1 - pop(k)), size, color, o);
  g.restore();
  return w;
}

/* ---------- the front: the show's own mark */

/**
 * A weather front as it is drawn on a map: teeth for cold air coming, half circles for warm. It
 * draws itself along a line from `x0` to `x1`; the show wears it under every title and wipes from
 * scene to scene with it.
 */
export function frontLine(
  f: Frame,
  x0: number,
  x1: number,
  y: number,
  k: number,
  o: {
    warm?: boolean;
    size?: number;
    weight?: number;
    /** Pips only from here on (0 to 1 along it). */
    from?: number;
    color?: string;
  } = {},
) {
  if (k <= 0) return;
  const { g, look } = f;
  const color = o.color ?? look.accent;
  const len = (x1 - x0) * easeIO(k);
  const size = o.size ?? 13;
  g.save();
  g.strokeStyle = g.fillStyle = color;
  g.lineWidth = o.weight ?? 5;
  g.lineCap = "round";
  g.beginPath();
  g.moveTo(x0, y);
  g.lineTo(x0 + len, y);
  g.stroke();
  const step = size * 3.1;
  const start = x0 + (x1 - x0) * (o.from ?? 0.66);
  for (let x = start; x < x1 - size; x += step) {
    const on = back((x0 + len - x) / (size * 4));
    if (on <= 0) continue;
    pip(g, x, y, size * on, 0, !!o.warm);
  }
  g.restore();
}
/** One tooth (or half circle) standing on the line, pointing `turn` radians from up. */
export function pip(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  turn: number,
  warm: boolean,
) {
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  g.beginPath();
  if (warm) g.arc(0, 0, s, Math.PI, 0);
  else {
    g.moveTo(-s, 0);
    g.lineTo(0, -s * 1.35);
    g.lineTo(s, 0);
  }
  g.closePath();
  g.fill();
  g.restore();
}

/** What a board is, top left: a small line, the title, and when it is for. */
export function title(
  f: Frame,
  t: number,
  o: {
    over: string;
    name: string;
    when?: string;
    warm?: boolean;
    max?: number;
  },
) {
  if (f.bare) return;
  const { g, look } = f;
  const x = f.tall ? 60 : SAFE.x;
  const y = f.tall ? 96 : SAFE.top + 34;
  // A shade in the corner, so the words read over snow, storms and city lights alike.
  const r = f.tall ? f.w * 1.05 : 1180;
  const shade = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  for (const [at, a] of [
    [0, 0.82],
    [0.4, 0.6],
    [0.75, 0.2],
    [1, 0],
  ])
    shade.addColorStop(at, alpha(look.haze, a * ramp(0, 0.5, t)));
  g.save();
  g.scale(r, f.tall ? 420 : 430);
  g.fillStyle = shade;
  g.fillRect(0, 0, 1, 1);
  g.restore();
  const max = o.max ?? (f.tall ? f.w - 120 : 1180);
  const big = f.tall ? 92 : 96;
  clear(f, 14, 0.7);
  rise(f, o.over.toUpperCase(), x, y, 30, look.accent, ramp(0.1, 0.55, t), {
    space: 5,
    weight: 700,
    max,
  });
  rise(f, o.name, x - 3, y + big * 0.94, big, look.ink, ramp(0.2, 0.75, t), {
    max,
    space: -0.5,
  });
  if (o.when)
    rise(f, o.when, x, y + big * 0.94 + 52, 35, look.soft, ramp(0.35, 0.9, t), {
      fam: "body",
      weight: 600,
      max,
    });
  plain(f);
  frontLine(
    f,
    x,
    x + (f.tall ? 420 : 520),
    y + big * 0.94 + (o.when ? 84 : 30),
    ramp(0.3, 1.15, t),
    { warm: o.warm },
  );
}

/** A scale from low to high with its numbers. */
export function keyBar(
  f: Frame,
  x: number,
  y: number,
  w: number,
  o: {
    name: string;
    ink: Uint8Array;
    row?: number;
    range: [number, number];
    marks: { at: number; label: string }[];
    /** The part of the scale to show. */
    show?: [number, number];
    k: number;
  },
) {
  if (f.bare || o.k <= 0) return;
  const { g, look } = f;
  const [lo, hi] = o.show ?? o.range;
  const h = 20;
  g.save();
  g.globalAlpha *= Math.min(1, o.k * 1.5);
  glass(f, x - 26, y - 50, w + 52, 116, { r: 20 });
  txt(f, o.name, x, y - 16, 25, look.soft, { weight: 700, space: 1.4 });
  g.save();
  rr(g, x, y, w * easeIO(o.k), h, h / 2);
  g.clip();
  const n = Math.round(w / 3);
  for (let i = 0; i < n; i++) {
    const v = lo + ((hi - lo) * (i + 0.5)) / n;
    const s = Math.max(
      1,
      Math.min(
        255,
        Math.round(1 + ((v - o.range[0]) / (o.range[1] - o.range[0])) * 254),
      ),
    );
    const p = ((o.row ?? 0) * 256 + s) * 4;
    g.fillStyle = `rgba(${o.ink[p]},${o.ink[p + 1]},${o.ink[p + 2]},${Math.max(0.12, o.ink[p + 3] / 255)})`;
    g.fillRect(x + (w * i) / n, y, w / n + 0.8, h);
  }
  g.restore();
  for (const m of o.marks) {
    const q = (m.at - lo) / (hi - lo);
    if (q < -0.001 || q > 1.001) continue;
    txt(f, m.label, x + w * q, y + h + 32, 25, look.ink, {
      align: q < 0.03 ? "left" : q > 0.97 ? "right" : "center",
      weight: 700,
    });
  }
  g.restore();
}

/** A number that counts up to where it is going. */
export const count = (to: number, k: number, digits = 0) =>
  (to * pop(k)).toFixed(digits);

export const deg = (n: number) => `${Math.round(n)}°`;
