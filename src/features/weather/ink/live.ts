import { everyFrame } from "@/lib/motion/clock";
import type { Kind } from "../kinds";
import { bloom, LOOP, type G, type Inks } from "./brush";
import { FRAMES, POSE, SCENES } from "./scenes";

/**
 * Plays the hand-drawn icons (upgrade 10.1). A loop is drawn once per condition and size and kept
 * as a reel; after that every icon only copies its next picture, so a page full of them costs
 * less than one drawn live. New pictures share a small allowance per frame: when it is spent, an
 * icon simply holds its last picture for a moment. Canvases stay on the processor on purpose:
 * copying between it and the graphics chip is what makes small canvases stutter.
 */
const ON_CPU = { willReadFrequently: true } as const;
const paper = (w: number, h: number) =>
  typeof OffscreenCanvas === "undefined"
    ? (Object.assign(document.createElement("canvas"), {
        width: w,
        height: h,
      }) as unknown as OffscreenCanvas)
    : new OffscreenCanvas(w, h);
const penOf = (c: OffscreenCanvas) => c.getContext("2d", ON_CPU) as G;

/* ---------- the theme's weather colors */
const TOKENS: Record<keyof Inks, string> = {
  sun: "sun",
  hot: "hot",
  moon: "moon",
  cloud: "cloud",
  dark: "cloud-dark",
  rain: "rain",
  snow: "snow",
  ice: "ice",
  bolt: "bolt",
  fog: "fog",
  wind: "wind",
  smoke: "smoke",
  dust: "dust",
};
let inks: Inks | null = null;
let mark = "";
const onTheme = new Set<() => void>();
function colors(): Inks {
  if (inks) return inks;
  const css = getComputedStyle(document.documentElement);
  const g = penOf(paper(1, 1));
  inks = Object.fromEntries(
    Object.entries(TOKENS).map(([k, v]) => {
      g.fillStyle = "#c9d6ea";
      // Whatever way a theme writes a color, the canvas hands it back as #rrggbb.
      g.fillStyle = css.getPropertyValue(`--wx-${v}`).trim();
      return [k, String(g.fillStyle)];
    }),
  ) as Inks;
  mark = Object.values(inks).join();
  return inks;
}
let eye: MutationObserver | null = null;
function watchTheme(fn: () => void) {
  onTheme.add(fn);
  eye ??= new MutationObserver(() => {
    const was = mark;
    inks = null;
    colors();
    if (mark === was) return;
    reels.clear();
    onTheme.forEach((f) => f());
  });
  if (onTheme.size === 1)
    eye.observe(document.documentElement, {
      attributeFilter: ["data-theme", "class", "style"],
    });
  return () => {
    onTheme.delete(fn);
    if (!onTheme.size) eye?.disconnect();
  };
}

/* ---------- one picture */
type Desk = {
  c: OffscreenCanvas;
  g: G;
  a: OffscreenCanvas;
  b: OffscreenCanvas;
};
const desks = new Map<number, Desk>();
function picture(kind: Kind, size: number, t: number): OffscreenCanvas {
  let d = desks.get(size);
  if (!d) {
    const c = paper(size, size);
    const [a, b] = [Math.max(4, size >> 2), Math.max(3, size >> 3)];
    d = { c, g: penOf(c), a: paper(a, a), b: paper(b, b) };
    desks.set(size, d);
  }
  const { c, g } = d;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, size, size);
  g.setTransform(size / 100, 0, 0, size / 100, 0, 0);
  SCENES[kind]({
    g,
    t,
    fine: size >= 56,
    // A line keeps about the same weight on screen however small the icon is.
    w: Math.min(5.2, Math.max(2.4, 2.4 + (62 - size) * 0.075)),
    c: colors(),
  });
  bloom(g, size, d.a, d.b);
  return c;
}

/* ---------- the reels */
type Reel = { c: OffscreenCanvas; g: G; have: Uint8Array; used: number };
const reels = new Map<string, Reel>();
const ACROSS = 12;
const sizeOf = (r: Reel) => r.c.width * r.c.height * 4;
function reelOf(key: string, size: number, n: number, now: number) {
  const old = reels.get(key);
  if (old) {
    old.used = now;
    return old;
  }
  const [w, h] = [Math.min(n, ACROSS) * size, Math.ceil(n / ACROSS) * size];
  const room = document.documentElement.dataset.tier === "high" ? 34e6 : 14e6;
  let total = w * h * 4;
  for (const r of reels.values()) total += sizeOf(r);
  for (const [k, r] of [...reels].sort((a, b) => a[1].used - b[1].used)) {
    if (total <= room) break;
    // One still being played stays; it would only be drawn again.
    if (now - r.used < 1500) continue;
    total -= sizeOf(r);
    reels.delete(k);
  }
  if (total > room) return null;
  const c = paper(w, h);
  const r = { c, g: penOf(c), have: new Uint8Array(n), used: now };
  reels.set(key, r);
  return r;
}

/** Milliseconds of drawing all icons together may take in one frame. */
const ALLOWANCE = 3.5;
let [turn, spent] = [0, 0];
let count = 0;

/** Brings one icon to life. Returns the way to stop it. */
export function live(el: HTMLCanvasElement, kind: Kind) {
  const g = el.getContext("2d", ON_CPU) as CanvasRenderingContext2D | null;
  if (!g) return () => {};
  const calm = () =>
    document.documentElement.dataset.tier === "low" ||
    matchMedia("(prefers-reduced-motion: reduce)").matches;
  const nth = count++;
  let [size, last] = [0, -1];
  const show = (src: OffscreenCanvas, x = 0, y = 0) => {
    g.clearRect(0, 0, size, size);
    g.drawImage(src, x, y, size, size, 0, 0, size, size);
  };
  const still = () => {
    last = -1;
    if (size) show(picture(kind, size, POSE[kind] ?? 0.3));
  };
  const fit = () => {
    const s = Math.min(
      168,
      Math.round(el.clientWidth * Math.min(2, devicePixelRatio || 1)),
    );
    if (!s || s === size) return;
    size = el.width = el.height = s;
    still();
  };
  const ro = new ResizeObserver(fit);
  ro.observe(el);
  fit();
  const leaveTheme = watchTheme(still);
  const stop = everyFrame(el, (now) => {
    if (!size || calm()) return;
    // A strong phone gets every picture, others every second one, the way animators save work.
    const n =
      document.documentElement.dataset.tier === "high" ? FRAMES : FRAMES / 2;
    const i = Math.floor(((now / 1000 / LOOP) % 1) * n + nth * 11) % n;
    if (i === last) return;
    if (now !== turn) [turn, spent] = [now, 0];
    const r = reelOf(`${kind}|${size}|${n}`, size, n, now);
    const [x, y] = [(i % ACROSS) * size, Math.floor(i / ACROSS) * size];
    if (!r?.have[i]) {
      if (spent > ALLOWANCE) return;
      const t0 = performance.now();
      const pic = picture(kind, size, i / n);
      if (r) {
        r.g.drawImage(pic, x, y);
        r.have[i] = 1;
      }
      show(pic);
      spent += performance.now() - t0;
    } else show(r.c, x, y);
    last = i;
  });
  return () => {
    stop();
    ro.disconnect();
    leaveTheme();
  };
}
