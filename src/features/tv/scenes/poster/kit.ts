import { alpha, ease } from "../video/clip";

/**
 * The drawing kit of the Social Corner's posters (upgrade 12.2). A poster draws in its own units:
 * the picture's shorter side is always 1080 of them, so one layout reads the same on a phone and
 * in a 4K file. Anything heavy (metal, snow, a glow) is painted once with `lay` and only laid on
 * the frames after that, so a poster costs a phone a few pictures a frame.
 */
export type G = CanvasRenderingContext2D;
export type Fonts = {
  display: string;
  mono: string;
  body: string;
  serif: string;
  slab: string;
  roman: string;
};
export type P = {
  g: G;
  /** Size in poster units. */
  W: number;
  H: number;
  /** Seconds into the story, at the chosen speed. */
  t: number;
  tall: boolean;
  square: boolean;
  wide: boolean;
  /** Screen pixels in one unit (shadows and textures are measured in them). */
  px: number;
  /** CSS pixels in one unit (the page's map speaks in them). */
  u: number;
  font: Fonts;
  ink: string;
  sheets: Sheets;
};
export type Box = { x: number; y: number; w: number; h: number };

type Sheet = { key: string; cv: HTMLCanvasElement };
/** Pictures painted once, each under its own name. */
export class Sheets {
  private all = new Map<string, Sheet>();
  make(
    px: number,
    name: string,
    key: string,
    b: Box,
    paint: (g: G) => void,
  ): HTMLCanvasElement {
    const k = `${key}|${b.x},${b.y},${b.w},${b.h}|${px}`;
    let s = this.all.get(name);
    if (!s || s.key !== k) {
      const cv = s?.cv ?? document.createElement("canvas");
      cv.width = Math.max(1, Math.round(b.w * px));
      cv.height = Math.max(1, Math.round(b.h * px));
      const g = cv.getContext("2d")!;
      g.setTransform(px, 0, 0, px, -b.x * px, -b.y * px);
      paint(g);
      s = { key: k, cv };
      this.all.set(name, s);
    }
    return s.cv;
  }
}

/** Paints `name` once for this size and `key`, then lays it on the picture. */
export function lay(
  p: P,
  name: string,
  key: string,
  paint: (g: G) => void,
  o: {
    box?: Box;
    fade?: number;
    mix?: GlobalCompositeOperation;
    /** Moves, turns and scales the sheet around its own middle. */
    dx?: number;
    dy?: number;
    scale?: number;
    turn?: number;
  } = {},
) {
  const b = o.box ?? { x: 0, y: 0, w: p.W, h: p.H };
  const fade = o.fade ?? 1;
  if (fade <= 0.002) return;
  const cv = p.sheets.make(p.px, name, key, b, paint);
  const { g } = p;
  g.save();
  g.globalAlpha *= Math.min(1, fade);
  if (o.mix) g.globalCompositeOperation = o.mix;
  g.translate(b.x + b.w / 2 + (o.dx ?? 0), b.y + b.h / 2 + (o.dy ?? 0));
  if (o.turn) g.rotate(o.turn);
  if (o.scale != null) g.scale(o.scale, o.scale);
  g.drawImage(cv, -b.w / 2, -b.h / 2, b.w, b.h);
  g.restore();
}

/* ---------- Numbers */

/** The same "random" numbers every time for one seed. */
export function rnd(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** 0 to 1 over `len` seconds from `at`. */
export const line = (t: number, at: number, len: number) =>
  Math.min(1, Math.max(0, (t - at) / len));
export const soft = (t: number, at: number, len: number) =>
  ease(line(t, at, len));
/** Shoots a little past 1 and settles (a thing landing). */
export const pop = (t: number, at: number, len: number) => {
  const k = line(t, at, len) - 1;
  return 1 + 2.4 * k * k * k + 1.4 * k * k;
};
/** Fast out, then slowing down. */
export const out = (t: number, at: number, len: number) =>
  1 - Math.pow(1 - line(t, at, len), 3);
export const mixHex = (a: string, b: string, k: number) => {
  const v = (h: string, i: number) =>
    parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2]
    .map((i) =>
      Math.round(v(a, i) + (v(b, i) - v(a, i)) * k)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
};

/* ---------- Light and texture */

let speck: HTMLCanvasElement | null = null;
/** A tile of fine grain, made once. */
function noise() {
  if (speck) return speck;
  const cv = document.createElement("canvas");
  cv.width = cv.height = 256;
  const g = cv.getContext("2d")!;
  const im = g.createImageData(256, 256);
  const r = rnd(77);
  for (let i = 0; i < im.data.length; i += 4) {
    const v = Math.round(r() * 255);
    im.data[i] = im.data[i + 1] = im.data[i + 2] = v;
    im.data[i + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  return (speck = cv);
}
/** Film grain, or brushed metal when it is stretched (`sx`, `sy` in units per speck). */
export function grain(
  g: G,
  b: Box,
  a: number,
  o: { sx?: number; sy?: number; mix?: GlobalCompositeOperation } = {},
) {
  g.save();
  const pat = g.createPattern(noise(), "repeat")!;
  pat.setTransform(new DOMMatrix().scaleSelf(o.sx ?? 1, o.sy ?? o.sx ?? 1));
  g.globalAlpha *= a;
  g.globalCompositeOperation = o.mix ?? "overlay";
  g.fillStyle = pat;
  g.fillRect(b.x, b.y, b.w, b.h);
  g.restore();
}
export function glow(
  g: G,
  x: number,
  y: number,
  r: number,
  color: string,
  a: number,
) {
  const q = g.createRadialGradient(x, y, 0, x, y, r);
  q.addColorStop(0, alpha(color, a));
  q.addColorStop(0.45, alpha(color, a * 0.32));
  q.addColorStop(1, alpha(color, 0));
  g.fillStyle = q;
  g.fillRect(x - r, y - r, r * 2, r * 2);
}
export function shade(
  g: G,
  b: Box,
  stops: [number, string][],
  dir: "down" | "right" = "down",
) {
  const q =
    dir === "down"
      ? g.createLinearGradient(0, b.y, 0, b.y + b.h)
      : g.createLinearGradient(b.x, 0, b.x + b.w, 0);
  for (const [k, c] of stops) q.addColorStop(k, c);
  g.fillStyle = q;
  g.fillRect(b.x, b.y, b.w, b.h);
}
export function vignette(g: G, W: number, H: number, a = 0.7) {
  const q = g.createRadialGradient(
    W / 2,
    H / 2,
    Math.min(W, H) * 0.32,
    W / 2,
    H / 2,
    Math.hypot(W, H) * 0.56,
  );
  q.addColorStop(0, "rgba(0,0,0,0)");
  q.addColorStop(1, `rgba(0,0,0,${a})`);
  g.fillStyle = q;
  g.fillRect(0, 0, W, H);
}

/* ---------- Words */

export type Face = (size: number) => string;
export const face = (
  p: P,
  weight = 800,
  kind: keyof Fonts = "display",
): Face => {
  const f = p.font[kind];
  return (n) => `${weight} ${n}px ${f}`;
};
/** The biggest size up to `max` at which the words fit in `w`. */
export function fit(g: G, txt: string, f: Face, w: number, max: number) {
  g.save();
  g.font = f(100);
  const m = g.measureText(txt).width;
  g.restore();
  return m > 0 ? Math.min(max, (w / m) * 100) : max;
}
/** The words in lines no wider than `w`, as even as they can be. */
export function wrap(g: G, txt: string, w: number, most = 12): string[] {
  const words = txt.split(/\s+/).filter(Boolean);
  const cut = (limit: number) => {
    const out: string[] = [];
    let cur = "";
    for (const x of words) {
      const next = cur ? `${cur} ${x}` : x;
      if (cur && g.measureText(next).width > limit) {
        out.push(cur);
        cur = x;
      } else cur = next;
    }
    if (cur) out.push(cur);
    return out;
  };
  const first = cut(w);
  if (first.length < 2 || first.length > most) return first.slice(0, most);
  let lo = w * 0.4;
  let hi = w;
  for (let i = 0; i < 9; i++) {
    const mid = (lo + hi) / 2;
    if (cut(mid).length > first.length) lo = mid;
    else hi = mid;
  }
  return cut(hi);
}
/** The size and lines at which `txt` fills a box as well as it can. */
export function setIn(
  g: G,
  txt: string,
  f: Face,
  b: { w: number; h: number },
  o: { max: number; min?: number; lead?: number },
) {
  const lead = o.lead ?? 1.16;
  const min = o.min ?? 20;
  g.save();
  let size = o.max;
  let lines: string[] = [];
  for (; size > min; size *= 0.95) {
    g.font = f(size);
    lines = wrap(g, txt, b.w, 40);
    if (
      lines.length * size * lead <= b.h &&
      lines.every((l) => g.measureText(l).width <= b.w + 1)
    )
      break;
  }
  g.restore();
  return { size, lines, lead: size * lead };
}

type Text = {
  size: number;
  color?: string | CanvasGradient;
  align?: CanvasTextAlign;
  weight?: number;
  kind?: keyof Fonts;
  track?: number;
  glow?: string;
  blur?: number;
  base?: CanvasTextBaseline;
  a?: number;
};
export function say(
  p: P,
  txt: string,
  x: number,
  y: number,
  o: Text,
  on = p.g,
) {
  const g = on;
  g.save();
  g.font = face(p, o.weight ?? 800, o.kind)(o.size);
  g.textAlign = o.align ?? "left";
  g.textBaseline = o.base ?? "alphabetic";
  if (o.track) g.letterSpacing = `${o.track}px`;
  if (o.glow) {
    g.shadowColor = o.glow;
    g.shadowBlur = (o.blur ?? 24) * p.px;
  }
  if (o.a != null) g.globalAlpha *= o.a;
  g.fillStyle = o.color ?? p.ink;
  // Tracking is added after every letter, the last one too.
  g.fillText(txt, x + (o.track && o.align === "center" ? o.track / 2 : 0), y);
  g.restore();
}
/** Small spaced capitals. */
export const tagline = (
  p: P,
  txt: string,
  x: number,
  y: number,
  o: Partial<Text> = {},
  on?: G,
) =>
  say(
    p,
    txt.toUpperCase(),
    x,
    y,
    {
      size: 24,
      weight: 700,
      kind: "mono",
      track: 3.4,
      color: alpha(p.ink, 0.72),
      ...o,
    },
    on,
  );
/** Metal lettering: light from above, a dark waist, a bright lower edge. */
export function foil(
  g: G,
  y: number,
  size: number,
  tone: [string, string, string],
) {
  const q = g.createLinearGradient(0, y - size * 0.76, 0, y + size * 0.06);
  q.addColorStop(0, tone[0]);
  q.addColorStop(0.42, tone[1]);
  q.addColorStop(0.54, tone[2]);
  q.addColorStop(0.72, tone[1]);
  q.addColorStop(1, tone[0]);
  return q;
}
export const GOLD: [string, string, string] = ["#fff3cf", "#f5c86b", "#a8742a"];

/** Kick, a short bar, and the headline filling its width: how most posters open. */
export function heading(
  p: P,
  o: {
    kick: string;
    lines: string[];
    x: number;
    y: number;
    w: number;
    max?: number;
    accent: string;
    /** Colors of the last line. */
    last?: [string, string, string];
    at?: number;
    align?: "left" | "center";
  },
): number {
  const { g } = p;
  const mid = o.align === "center";
  const x = mid ? o.x + o.w / 2 : o.x;
  const at = o.at ?? 0;
  const k = out(p.t, at, 0.5);
  g.save();
  g.globalAlpha *= k;
  if (!mid) {
    g.fillStyle = o.accent;
    g.fillRect(o.x, o.y - 19, 34 * k, 6);
  }
  tagline(p, o.kick, mid ? x : o.x + 50, o.y, {
    color: o.accent,
    align: mid ? "center" : "left",
    size: Math.min(
      24,
      fit(g, o.kick.toUpperCase(), face(p, 700, "mono"), (o.w - 60) * 0.84, 24),
    ),
  });
  g.restore();
  let y = o.y + 14;
  o.lines.forEach((txt, i) => {
    const size = fit(g, txt, face(p), o.w, o.max ?? 170);
    y += size * 0.82;
    const e = out(p.t, at + 0.12 + i * 0.1, 0.55);
    if (e > 0) {
      g.save();
      g.beginPath();
      g.rect(o.x - 60, y - size * 0.86, o.w + 120, size * 1.08);
      g.clip();
      say(p, txt, x, y + (1 - e) * size, {
        size,
        align: mid ? "center" : "left",
        color:
          i === o.lines.length - 1 && o.last ? foil(g, y, size, o.last) : p.ink,
        a: e,
      });
      g.restore();
    }
    y += size * 0.08;
  });
  return y;
}
