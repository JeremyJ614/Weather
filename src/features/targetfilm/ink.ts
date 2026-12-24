import { alpha, rr, type HudCtx } from "@/features/tv/scenes/video/clip";
import type { Stop } from "@/features/replay/radar/level2/palettes";
import type { VKind } from "@/lib/chase/verify";
import { clamp01 } from "@/lib/chasefilm/story";

/** The pens both "How Close Was It?" films write with (ZW5): type, glass, badges and storm icons. */
export type TLook = {
  gold: string;
  /** Target 1's color and Target 2's. */
  lane: [string, string];
  kind: Record<VKind, string>;
  warn: Record<"TO" | "SV" | "FF", string>;
  hit: string;
  close: string;
  miss: string;
  /** The model's own scan. */
  scan: string;
  ref: readonly Stop[];
  /** The storm clouds behind the numbers. */
  sky?: string;
};

export const TAU = Math.PI * 2;
/** Comes in quickly and settles. */
export const pop = (k: number) => 1 - Math.pow(1 - clamp01(k), 3);
/** The same with a little too much, and back. */
export const back = (k: number) => {
  const t = clamp01(k) - 1;
  return 1 + 2.4 * t * t * t + 1.4 * t * t;
};
export const easeIO = (k: number) => {
  const t = clamp01(k);
  return t * t * (3 - 2 * t);
};
/** 0 before `a`, 1 after `b`, eased. */
export const ramp = (a: number, b: number, x: number) =>
  easeIO((x - a) / Math.max(1e-6, b - a));

export type Pen = {
  align?: CanvasTextAlign;
  weight?: number;
  space?: number;
  /** Fits into this many pixels, smaller if it has to be. */
  max?: number;
  fam?: "display" | "body" | "mono";
};
/** One line of type. Its width in pixels comes back. */
export function txt(
  h: HudCtx,
  s: string,
  x: number,
  y: number,
  size: number,
  color: string,
  o: Pen = {},
): number {
  const { g, u } = h;
  const fam = h.font[o.fam ?? "display"];
  const weight = o.weight ?? (o.fam === "body" ? 600 : 800);
  let px = size * u;
  g.letterSpacing = `${(o.space ?? 0) * u}px`;
  g.font = `${weight} ${px}px ${fam}`;
  let w = g.measureText(s).width;
  if (o.max && w > o.max) {
    px *= o.max / w;
    g.font = `${weight} ${px}px ${fam}`;
    w = o.max;
  }
  g.textAlign = o.align ?? "left";
  g.fillStyle = color;
  g.fillText(s, x, y);
  g.letterSpacing = "0px";
  return w;
}
export function wide(h: HudCtx, s: string, size: number, o: Pen = {}): number {
  const { g, u } = h;
  g.letterSpacing = `${(o.space ?? 0) * u}px`;
  g.font = `${o.weight ?? (o.fam === "body" ? 600 : 800)} ${size * u}px ${h.font[o.fam ?? "display"]}`;
  const w = g.measureText(s).width;
  g.letterSpacing = "0px";
  return w;
}
/** A sentence in lines no wider than `max` pixels, `most` of them. */
export function wrap(
  h: HudCtx,
  s: string,
  size: number,
  max: number,
  most: number,
  o: Pen = {},
): string[] {
  const out: string[] = [];
  let line = "";
  const words = s.split(/\s+/).filter(Boolean);
  for (let i = 0; i < words.length; i++) {
    const next = line ? `${line} ${words[i]}` : words[i];
    if (!line || wide(h, next, size, o) <= max) line = next;
    else {
      out.push(line);
      line = words[i];
      if (out.length === most) {
        out[most - 1] = `${out[most - 1].replace(/[,.;:]$/, "")}…`;
        return out;
      }
    }
  }
  if (line) out.push(line);
  return out;
}
/** The largest size whose lines still fit: `most` lines of `max` pixels. */
export function fitLines(
  h: HudCtx,
  s: string,
  size: number,
  max: number,
  most: number,
  o: Pen = {},
) {
  let z = size;
  for (let i = 0; i < 12; i++) {
    const lines = wrap(h, s, z, max, most, o);
    if (
      !lines.at(-1)!.endsWith("…") &&
      lines.every((l) => wide(h, l, z, o) <= max)
    )
      return { lines, size: z };
    z *= 0.92;
  }
  return { lines: wrap(h, s, z, max, most, o), size: z };
}

/** Dark glass with a lit edge. */
export function panel(
  h: HudCtx,
  x: number,
  y: number,
  w: number,
  ht: number,
  r: number,
  o: { edge?: string; a?: number; light?: string } = {},
) {
  const { g, u } = h;
  rr(g, x, y, w, ht, r);
  g.fillStyle = `rgba(5,8,15,${o.a ?? 0.8})`;
  g.fill();
  if (o.light) {
    const q = g.createLinearGradient(x, y, x, y + ht);
    q.addColorStop(0, alpha(o.light, 0.16));
    q.addColorStop(0.55, alpha(o.light, 0));
    g.fillStyle = q;
    g.fill();
  }
  g.lineWidth = 1.6 * u;
  g.strokeStyle = o.edge ?? "rgba(255,255,255,0.14)";
  g.stroke();
}

/** Darkness that comes in from the top or the bottom, for words to stand on. */
export function shade(
  h: HudCtx,
  from: "top" | "bottom",
  reach: number,
  a: number,
) {
  if (a <= 0.004) return;
  const { g, w } = h;
  const y0 = from === "top" ? 0 : h.h;
  const y1 = from === "top" ? reach : h.h - reach;
  const q = g.createLinearGradient(0, y0, 0, y1);
  q.addColorStop(0, `rgba(3,5,10,${a})`);
  q.addColorStop(0.5, `rgba(3,5,10,${a * 0.78})`);
  q.addColorStop(1, "rgba(3,5,10,0)");
  g.fillStyle = q;
  g.fillRect(0, Math.min(y0, y1), w, reach);
}

/** A target's number in its color. */
export function rankBadge(
  h: HudCtx,
  n: number,
  x: number,
  y: number,
  r: number,
  color: string,
) {
  const { g, u } = h;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fillStyle = "rgba(5,8,15,0.92)";
  g.fill();
  g.lineWidth = Math.max(2.2 * u, r * 0.13);
  g.strokeStyle = color;
  g.stroke();
  txt(h, String(n), x, y + (r * 0.5) / 1, (r / u) * 1.42, color, {
    align: "center",
  });
}

/* ---------- Storm icons, drawn once and kept */

const kept = new Map<string, HTMLCanvasElement>();
/** Room left round an icon for its glow, in its own sizes. */
const ROOM = 0.45;

function paintIcon(
  g: CanvasRenderingContext2D,
  k: VKind,
  s: number,
  color: string,
) {
  g.lineCap = "round";
  g.lineJoin = "round";
  g.strokeStyle = g.fillStyle = color;
  if (k === "t") {
    // A funnel in six turns, leaning.
    const rows = [
      [-0.44, 0.46, -0.42],
      [-0.33, 0.42, -0.24],
      [-0.2, 0.36, -0.07],
      [-0.1, 0.25, 0.1],
      [-0.06, 0.12, 0.27],
      [-0.08, 0.02, 0.43],
    ];
    g.lineWidth = s * 0.115;
    for (const [a, b, y] of rows) {
      g.beginPath();
      g.moveTo(a * s, y * s);
      g.quadraticCurveTo(((a + b) / 2) * s, (y + 0.05) * s, b * s, y * s);
      g.stroke();
    }
  } else if (k === "w") {
    // Three gusts, two of them curling over.
    g.lineWidth = s * 0.115;
    g.beginPath();
    g.moveTo(-0.46 * s, -0.13 * s);
    g.lineTo(0.12 * s, -0.13 * s);
    g.arc(0.12 * s, -0.27 * s, 0.14 * s, Math.PI / 2, -Math.PI * 0.95, true);
    g.stroke();
    g.beginPath();
    g.moveTo(-0.34 * s, 0.06 * s);
    g.lineTo(0.3 * s, 0.06 * s);
    g.arc(0.3 * s, -0.08 * s, 0.14 * s, Math.PI / 2, -Math.PI * 0.85, true);
    g.stroke();
    g.beginPath();
    g.moveTo(-0.46 * s, 0.25 * s);
    g.lineTo(0.06 * s, 0.25 * s);
    g.arc(0.06 * s, 0.38 * s, 0.13 * s, -Math.PI / 2, Math.PI * 0.8);
    g.stroke();
  } else {
    // Stones, each with its light.
    for (const [x, y, r] of [
      [0.02, -0.1, 0.29],
      [-0.31, 0.26, 0.15],
      [0.28, 0.3, 0.18],
    ]) {
      const q = g.createRadialGradient(
        (x - r * 0.35) * s,
        (y - r * 0.4) * s,
        r * 0.1 * s,
        x * s,
        y * s,
        r * s,
      );
      q.addColorStop(0, "#ffffff");
      q.addColorStop(0.35, color);
      q.addColorStop(1, color);
      g.fillStyle = q;
      g.beginPath();
      g.arc(x * s, y * s, r * s, 0, TAU);
      g.fill();
    }
  }
}

/** A tornado, wind or hail icon, `size` design units tall. */
export function icon(
  h: HudCtx,
  k: VKind,
  x: number,
  y: number,
  size: number,
  color: string,
  a = 1,
) {
  if (a <= 0.01) return;
  const { g, u } = h;
  // Drawn at the size it is shown at, in steps, so it stays sharp and few are kept.
  const real = size * u * g.getTransform().a;
  const s = Math.max(8, Math.ceil(real / 6) * 6);
  const id = `${k}|${color}|${s}`;
  let c = kept.get(id);
  if (!c) {
    if (kept.size > 80) kept.clear();
    c = document.createElement("canvas");
    c.width = c.height = Math.ceil(s * (1 + ROOM * 2));
    const q = c.getContext("2d")!;
    q.translate(c.width / 2, c.height / 2);
    q.shadowColor = "rgba(0,0,0,0.85)";
    q.shadowBlur = s * 0.16;
    paintIcon(q, k, s, color);
    q.shadowBlur = 0;
    paintIcon(q, k, s, color);
    kept.set(id, c);
  }
  const w = size * u * (1 + ROOM * 2);
  const was = g.globalAlpha;
  g.globalAlpha = was * a;
  g.drawImage(c, x - w / 2, y - w / 2, w, w);
  g.globalAlpha = was;
}

/** A word in a rounded outline. Its width comes back. */
export function pill(
  h: HudCtx,
  s: string,
  x: number,
  y: number,
  size: number,
  color: string,
  o: { align?: "left" | "center" | "right"; dot?: boolean; a?: number } = {},
): number {
  const { g, u } = h;
  const pad = size * 0.62 * u;
  const lead = o.dot ? size * 0.75 * u : 0;
  const w = wide(h, s, size, { space: size * 0.07 }) + pad * 2 + lead;
  const ht = size * 1.62 * u;
  const x0 = o.align === "center" ? x - w / 2 : o.align === "right" ? x - w : x;
  rr(g, x0, y, w, ht, ht / 2);
  g.fillStyle = `rgba(5,8,15,${o.a ?? 0.82})`;
  g.fill();
  g.fillStyle = alpha(color, 0.12);
  g.fill();
  g.lineWidth = 2 * u;
  g.strokeStyle = alpha(color, 0.75);
  g.stroke();
  if (o.dot) {
    g.beginPath();
    g.arc(x0 + pad + size * 0.16 * u, y + ht / 2, size * 0.2 * u, 0, TAU);
    g.fillStyle = color;
    g.fill();
  }
  txt(h, s, x0 + pad + lead, y + ht / 2 + size * 0.35 * u, size, color, {
    space: size * 0.07,
  });
  return w;
}

/** A word stamped on, a little askew. `k`: 0 to 1 as it comes down. */
export function stamped(
  h: HudCtx,
  s: string,
  x: number,
  y: number,
  size: number,
  color: string,
  k: number,
  tilt = -0.09,
) {
  if (k <= 0) return;
  const { g, u } = h;
  const z = 1 + 1.7 * Math.pow(1 - clamp01(k * 1.6), 3);
  g.save();
  g.globalAlpha *= clamp01(k * 3);
  g.translate(x, y);
  g.rotate(tilt);
  g.scale(z, z);
  const w = wide(h, s, size, { space: 3 }) + size * 0.62 * u;
  const ht = size * 1.16 * u;
  rr(g, -w / 2, -ht / 2, w, ht, size * 0.17 * u);
  g.fillStyle = "rgba(5,8,15,0.78)";
  g.fill();
  g.lineWidth = size * 0.075 * u;
  g.strokeStyle = color;
  g.stroke();
  txt(h, s, 1.5 * u, size * 0.355 * u, size, color, {
    align: "center",
    space: 3,
  });
  g.restore();
}

/** A color as the graphics card takes it, 0 to 1 each. */
export const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1, 7), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

/** Miles as they are read out. */
export const milesOf = (mi: number) =>
  mi < 1 ? "UNDER 1" : String(Math.round(mi));
/** A number on its way up. */
export const upTo = (v: number, k: number) => Math.round(v * pop(k));
