import { alpha, type HudCtx } from "../video/clip";
import { mix, rng } from "../video/skyart";
import { paintedMoon } from "./moon";

/**
 * The scenery the full-picture designs of the place screens are painted with (W10): skies colored
 * by how high the sun really is, clouds, thunderheads, hills, towns, rain and snow. Whatever holds
 * still is painted once per size into its own layer; only what moves is drawn each frame.
 */
export type Win = { x: number; y: number; w: number; h: number };
type G = CanvasRenderingContext2D;

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/* ---------- Layers that hold still */

/** Pictures painted once and kept until their size or what they show changes. */
export class Layers {
  private kept = new Map<string, { key: string; c: HTMLCanvasElement }>();
  /** A layer the size of the whole canvas, painted in CSS pixels. */
  full(h: HudCtx, name: string, key: string, paint: (g: G) => void) {
    return this.part(h, name, key, { x: 0, y: 0, w: h.w, h: h.h }, paint);
  }
  /** A layer the size of `b`; `paint` draws with the box's corner at 0, 0. */
  part(h: HudCtx, name: string, key: string, b: Win, paint: (g: G) => void) {
    const dpr = h.g.canvas.width / h.w || 1;
    const pw = Math.max(1, Math.round(b.w * dpr));
    const ph = Math.max(1, Math.round(b.h * dpr));
    const k = `${key}|${pw}x${ph}`;
    const had = this.kept.get(name);
    if (had?.key === k) return had.c;
    const c = had?.c ?? document.createElement("canvas");
    c.width = pw;
    c.height = ph;
    const g = c.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    paint(g);
    this.kept.set(name, { key: k, c });
    return c;
  }
}

/** Lays a layer back where it was painted. */
export const lay = (h: HudCtx, c: HTMLCanvasElement, b?: Win) =>
  h.g.drawImage(c, b?.x ?? 0, b?.y ?? 0, b?.w ?? h.w, b?.h ?? h.h);

/* ---------- Sky */

/** Top, middle and horizon of a clear sky by the sun's height in degrees, deep enough for white type. */
const SKY: [number, [string, string, string]][] = [
  [-20, ["#03050d", "#070c20", "#0e1838"]],
  [-13, ["#050919", "#0c1740", "#1d2f6a"]],
  [-8, ["#08102f", "#18306e", "#4b539c"]],
  [-4, ["#0d1c49", "#33408a", "#c06a86"]],
  [-0.8, ["#132860", "#4c4f98", "#f58b56"]],
  [3, ["#143266", "#5a72b0", "#ffb469"]],
  [9, ["#12356b", "#3f78b6", "#eec591"]],
  [22, ["#0f3364", "#2d70b4", "#8dc0e2"]],
  [65, ["#0d2f60", "#2a70bb", "#7db9e4"]],
];

/** The sky's colors for a sun height, dulled toward cloud gray by `gloom` (0 clear, 1 overcast). */
export function skyAt(alt: number, gloom = 0): [string, string, string] {
  let i = 0;
  while (i < SKY.length - 2 && alt > SKY[i + 1][0]) i++;
  const [a, ca] = SKY[i];
  const [b, cb] = SKY[i + 1];
  const t = clamp((alt - a) / (b - a));
  const out = ca.map((c, k) => mix(c, cb[k], t));
  if (gloom > 0) {
    const day = clamp((alt + 8) / 18);
    const gray = [
      mix("#060911", "#1f2b3b", day),
      mix("#0b111d", "#37475a", day),
      mix("#141c2c", "#5f7185", day),
    ];
    for (let k = 0; k < 3; k++) out[k] = mix(out[k], gray[k], gloom * 0.9);
  }
  return out as [string, string, string];
}

/** How dark it is (0 day, 1 full night) for a sun height. */
export const darkness = (alt: number) => clamp((-alt - 2) / 13);

export function sky(
  g: G,
  b: Win,
  alt: number,
  gloom = 0,
  /** Where the horizon color sits (0 top, 1 bottom of the box). */
  at = 1,
) {
  const [top, mid, low] = skyAt(alt, gloom);
  const gr = g.createLinearGradient(0, b.y, 0, b.y + b.h);
  gr.addColorStop(0, top);
  gr.addColorStop(0.52 * at, mid);
  gr.addColorStop(at, low);
  g.fillStyle = gr;
  g.fillRect(b.x, b.y, b.w, b.h);
}

const starCache = new Map<string, Float32Array>();
/** Stars that breathe a little, `a` how bright; the same sky for a seed. */
export function stars(
  h: HudCtx,
  b: Win,
  a: number,
  o: { n?: number; seed?: number; fade?: number } = {},
) {
  if (a <= 0.01) return;
  const n = o.n ?? 240;
  const key = `${o.seed ?? 5}:${n}`;
  let f = starCache.get(key);
  if (!f) {
    const r = rng(o.seed ?? 5);
    f = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      f[i * 4] = r();
      f[i * 4 + 1] = r();
      f[i * 4 + 2] = 0.45 + r() ** 5 * 2.1;
      f[i * 4 + 3] = r() * 6.28;
    }
    starCache.set(key, f);
  }
  const { g, u, sec } = h;
  g.save();
  g.fillStyle = "#e6ecff";
  for (let i = 0; i < n; i++) {
    const y = f[i * 4 + 1];
    const size = f[i * 4 + 2];
    // Fainter toward the horizon, where the air is thick.
    const low = clamp((1 - y) / (o.fade ?? 0.35));
    g.globalAlpha =
      a *
      low *
      (size > 1.4 ? 1 : 0.62) *
      (0.72 + 0.28 * Math.sin(sec * (0.7 + size) + f[i * 4 + 3]));
    const s = size * 1.5 * u;
    const x = b.x + f[i * 4] * b.w;
    const yy = b.y + y * b.h;
    if (size > 1.7) {
      g.beginPath();
      g.arc(x, yy, s * 0.72, 0, 7);
      g.fill();
    } else g.fillRect(x, yy, s, s);
  }
  g.restore();
}

/** The Milky Way leaning across a dark sky, painted once. */
export function milkyWay(h: HudCtx, L: Layers, b: Win, a: number, seed = 4) {
  if (a <= 0.02) return;
  const c = L.part(h, "milky", String(seed), b, (g) => {
    const r = rng(seed);
    const { u } = h;
    const at = (t: number, off: number): [number, number] => [
      b.w * (0.22 + 0.78 * t) + off * 0.5,
      b.h * (1.02 - 1.18 * t) + off * 0.32,
    ];
    g.globalCompositeOperation = "lighter";
    for (let i = 0; i < 46; i++) {
      const t = r();
      const [x, y] = at(t, (r() - 0.5) * 170 * u);
      glow(
        g,
        x,
        y,
        (90 + 170 * r()) * u,
        ["#5a6fd0", "#8a63b8", "#c98a7a", "#4a86c8"][Math.floor(r() * 4)],
        0.05 + 0.05 * Math.sin(Math.PI * t),
      );
    }
    // The dust lane down its middle, then the stars too faint to tell apart.
    g.globalCompositeOperation = "source-over";
    for (let i = 0; i < 24; i++) {
      const [x, y] = at(i / 23, (r() - 0.5) * 40 * u);
      glow(g, x, y, (34 + 50 * r()) * u, "#050818", 0.22);
    }
    g.fillStyle = "#e8edff";
    for (let i = 0; i < 1500; i++) {
      const [x, y] = at(r(), (r() + r() + r() - 1.5) * 330 * u);
      g.globalAlpha = 0.12 + 0.5 * r() ** 3;
      const s = (0.7 + r() * 1.1) * u;
      g.fillRect(x, y, s, s);
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = "destination-in";
    const f = g.createLinearGradient(0, 0, 0, b.h);
    f.addColorStop(0, "#000");
    f.addColorStop(0.62, "#000");
    f.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = f;
    g.fillRect(0, 0, b.w, b.h);
  });
  h.g.save();
  h.g.globalAlpha = a;
  lay(h, c, b);
  h.g.restore();
}

/** A ball of light: soft halo out to `r`. */
export function glow(
  g: G,
  x: number,
  y: number,
  r: number,
  color: string,
  a: number,
  squash = 1,
) {
  if (a <= 0.004 || r <= 0) return;
  g.save();
  g.translate(x, y);
  g.scale(1, squash);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, r);
  for (const [at, k] of [
    [0, 1],
    [0.18, 0.66],
    [0.36, 0.36],
    [0.56, 0.15],
    [0.78, 0.04],
    [1, 0],
  ])
    gr.addColorStop(at, alpha(color, a * k));
  g.fillStyle = gr;
  g.fillRect(-r, -r, r * 2, r * 2);
  g.restore();
}

/** The sun with its corona and slow rays. */
export function sun(
  h: HudCtx,
  x: number,
  y: number,
  r: number,
  o: { color?: string; a?: number; rays?: boolean } = {},
) {
  const { g, sec } = h;
  const c = o.color ?? "#ffc65a";
  const a = o.a ?? 1;
  g.save();
  g.globalCompositeOperation = "lighter";
  glow(g, x, y, r * 9, c, 0.3 * a);
  glow(g, x, y, r * 3.6, c, 0.55 * a);
  if (o.rays !== false) {
    g.translate(x, y);
    for (let ring = 0; ring < 2; ring++) {
      g.save();
      g.rotate(sec * (ring ? -0.045 : 0.07));
      const n = ring ? 9 : 14;
      for (let i = 0; i < n; i++) {
        const len = r * (ring ? 4.8 : 3.1) * (0.75 + 0.25 * Math.sin(i * 2.4));
        g.rotate((Math.PI * 2) / n);
        const gr = g.createLinearGradient(0, r, 0, len);
        gr.addColorStop(0, alpha(c, 0.3 * a));
        gr.addColorStop(1, alpha(c, 0));
        g.fillStyle = gr;
        g.beginPath();
        g.moveTo(-r * 0.13, r * 0.9);
        g.lineTo(r * 0.13, r * 0.9);
        g.lineTo(0, len);
        g.fill();
      }
      g.restore();
    }
    g.translate(-x, -y);
  }
  g.globalCompositeOperation = "source-over";
  const d = g.createRadialGradient(x - r * 0.2, y - r * 0.25, 0, x, y, r);
  d.addColorStop(0, "#ffffff");
  d.addColorStop(0.55, mix("#ffffff", c, 0.35));
  d.addColorStop(1, c);
  g.globalAlpha = a;
  g.fillStyle = d;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
  g.restore();
}

/** The moon at its real phase for a moment, glowing. */
export function moonOrb(
  h: HudCtx,
  x: number,
  y: number,
  r: number,
  at: number,
  color = "#dfe5ff",
  a = 1,
) {
  const { g } = h;
  g.save();
  g.globalCompositeOperation = "lighter";
  glow(g, x, y, r * 5, color, 0.32 * a);
  g.restore();
  const pic = paintedMoon(new Date(at), Math.round(r * 4));
  if (!pic) return;
  g.save();
  g.globalAlpha = a;
  g.drawImage(pic, x - r, y - r, r * 2, r * 2);
  g.restore();
}

/* ---------- Clouds */

type Tone = { lit: string; mid: string; shade: string };
/** What color a cloud takes under a sun at this height: white by day, rose at dusk, slate at night. */
export function cloudTone(alt: number, dark = 0): Tone {
  const night = darkness(alt);
  const dusk = clamp(1 - Math.abs(alt + 1) / 8);
  let lit = mix("#e9f0fa", "#5d6d96", night);
  let mid = mix("#a3b2c8", "#2f3a5c", night);
  let shade = mix("#5b6980", "#141a30", night);
  lit = mix(lit, "#ffc39a", dusk * 0.75);
  mid = mix(mid, "#a06a8c", dusk * 0.6);
  shade = mix(shade, "#39305c", dusk * 0.55);
  if (dark > 0) {
    lit = mix(lit, mix("#8a97ad", "#46527a", night), dark * 0.75);
    mid = mix(mid, mix("#48546a", "#1f2743", night), dark);
    shade = mix(shade, mix("#1d2533", "#0a0e1c", night), dark);
  }
  return { lit, mid, shade };
}

/** One soft puff: a lighter crown up and to the left, no rim, so many of them read as one cloud. */
export function puff(
  g: G,
  x: number,
  y: number,
  r: number,
  c: string,
  a = 0.9,
) {
  const gr = g.createRadialGradient(x - r * 0.28, y - r * 0.34, 0, x, y, r);
  gr.addColorStop(0, alpha(mix(c, "#ffffff", 0.16), a));
  gr.addColorStop(0.55, alpha(c, a * 0.88));
  gr.addColorStop(0.82, alpha(c, a * 0.36));
  gr.addColorStop(1, alpha(c, 0));
  g.fillStyle = gr;
  g.fillRect(x - r, y - r, r * 2, r * 2);
}

/**
 * Light on a cloud already painted: folds and creases from pairs of dark and light puffs, shade
 * toward its base and away from the sun, and a bright edge on the sunny side.
 */
function lightCloud(
  g: G,
  w: number,
  h: number,
  seed: number,
  c: Tone,
  o: {
    size: number;
    n: number;
    base: number;
    at?: (r: () => number) => [number, number];
  },
) {
  const r = rng(seed * 13 + 1);
  g.save();
  g.globalCompositeOperation = "source-atop";
  for (let i = 0; i < o.n; i++) {
    const [x, y] = o.at?.(r) ?? [r() * w, r() * h * 0.92];
    const z = o.size * (0.45 + 0.85 * r());
    puff(g, x + z * 0.3, y + z * 0.36, z, c.shade, 0.2);
    puff(g, x - z * 0.12, y - z * 0.14, z * 0.8, c.lit, 0.3);
  }
  const down = g.createLinearGradient(0, h * 0.1, 0, h * o.base);
  down.addColorStop(0, alpha(c.shade, 0));
  down.addColorStop(0.45, alpha(c.shade, 0.22));
  down.addColorStop(1, alpha(c.shade, 0.92));
  g.fillStyle = down;
  g.fillRect(0, 0, w, h);
  const side = g.createLinearGradient(w * 0.16, 0, w * 0.92, h * 0.2);
  side.addColorStop(0, alpha(c.lit, 0.34));
  side.addColorStop(0.42, alpha(c.mid, 0));
  side.addColorStop(1, alpha(c.shade, 0.55));
  g.fillStyle = side;
  g.fillRect(0, 0, w, h);
  g.restore();
}

/** A fair weather cumulus filling the box `w` by `h` from its corner at 0, 0. */
export function cumulus(g: G, w: number, h: number, seed: number, c: Tone) {
  const r = rng(seed);
  const tops = 3 + Math.floor(r() * 2);
  const env = (t: number) => {
    let e = 0;
    for (let i = 0; i < tops; i++) {
      const at = 0.2 + (0.6 * (i + 0.5)) / tops;
      const tall = 0.62 + 0.38 * Math.sin(seed * 3.7 + i * 2.1);
      e = Math.max(e, tall * Math.exp(-(((t - at) / 0.16) ** 2)));
    }
    return Math.max(e, 0.28) * Math.sin(Math.PI * clamp(t, 0.02, 0.98)) ** 0.5;
  };
  for (let i = 0; i < 90; i++) {
    const t = 0.1 + 0.8 * r();
    const e = env(t);
    const rad = h * (0.1 + 0.13 * r()) * (0.6 + 0.55 * e);
    puff(g, t * w, h * 0.8 - r() ** 0.7 * e * h * 0.58, rad, c.mid);
  }
  lightCloud(g, w, h, seed, c, { size: h * 0.17, n: 54, base: 0.9 });
  // A flat base.
  g.save();
  g.globalCompositeOperation = "destination-out";
  const cut = g.createLinearGradient(0, h * 0.8, 0, h * 0.95);
  cut.addColorStop(0, "rgba(0,0,0,0)");
  cut.addColorStop(1, "rgba(0,0,0,1)");
  g.fillStyle = cut;
  g.fillRect(0, h * 0.8, w, h * 0.21);
  g.restore();
}

/** A long gray deck: the cloud of a rainy or overcast day, `w` by `h`. */
export function deck(g: G, w: number, h: number, seed: number, c: Tone) {
  const r = rng(seed);
  const n = Math.round(26 + (w / h) * 22);
  for (let i = 0; i < n; i++) {
    const z = h * (0.2 + 0.17 * r());
    g.save();
    g.translate(
      (i / (n - 1)) * w + (r() - 0.5) * h * 0.4,
      h * (0.3 + 0.36 * r()),
    );
    g.scale(1.8, 1);
    puff(g, 0, 0, z, c.mid);
    g.restore();
  }
  lightCloud(g, w, h, seed, c, {
    size: h * 0.2,
    n: Math.round(26 + (w / h) * 14),
    base: 0.92,
  });
}

/** How wide a thunderhead's picture is for its height (room for the anvil to stream out). */
export const HEAD = 1.62;
/** Where its tower stands in that picture. */
export const HEAD_X = 0.4;

/**
 * A thunderhead `h` tall and `h * HEAD` wide from its corner at 0, 0: a broad dark base, a hard
 * boiling tower and an anvil streaming to the right. `anvil` 0 to 1 is how far it has spread.
 */
export function thunderhead(g: G, h: number, seed: number, c: Tone, anvil = 1) {
  const w = h * HEAD;
  const r = rng(seed);
  const cx = w * HEAD_X;
  const lean = 0.07 * h;
  // The anvil: long flat sheets, thinning downwind.
  for (let i = 0; i < 64; i++) {
    const t = r();
    const reach = t * t * 0.4 + t * 0.5 - 0.28;
    g.save();
    g.translate(
      cx + lean + reach * h * (0.45 + 0.55 * anvil),
      h * (0.125 + 0.05 * r() + 0.02 * Math.abs(reach)),
    );
    g.scale(3, 0.62);
    puff(
      g,
      0,
      0,
      h * (0.05 + 0.032 * r()) * (1.1 - 0.4 * t),
      mix(c.lit, c.mid, 0.35 + 0.3 * r()),
      0.62,
    );
    g.restore();
  }
  // The tower: broad at the foot, a slight waist, swelling again under the anvil.
  const half = (t: number) =>
    h *
    (0.3 -
      0.2 * t +
      0.16 * Math.max(0, t - 0.66) +
      0.034 * Math.sin(t * 8 + seed) +
      0.018 * Math.sin(t * 19 + seed * 2));
  const spot = (q: () => number): [number, number] => {
    const t = q() ** 0.85;
    const side = (q() * 2 - 1) * (0.7 + 0.3 * q());
    return [cx + side * half(t) + lean * t, h * (0.86 - 0.72 * t)];
  };
  for (let i = 0; i < 210; i++) {
    const [x, y] = spot(r);
    puff(g, x, y, h * (0.045 + 0.055 * r()), c.mid);
  }
  // Its base: a wide flat shelf.
  for (let i = 0; i < 34; i++) {
    const t = i / 33;
    g.save();
    g.translate(cx + (t - 0.46) * h * 0.74, h * (0.868 + 0.018 * r()));
    g.scale(2.4, 0.66);
    puff(g, 0, 0, h * (0.036 + 0.014 * r()), c.mid);
    g.restore();
  }
  lightCloud(g, w, h, seed, c, {
    size: h * 0.062,
    n: 230,
    base: 0.9,
    at: spot,
  });
}

/* ---------- Land */

/** A rolling line of hills: the height (0 to 1) at `t`, the same for a seed. */
export const roll = (t: number, seed: number) =>
  0.5 +
  0.27 * Math.sin(t * 3.1 + seed * 1.7) +
  0.14 * Math.sin(t * 7.3 + seed * 2.9) +
  0.06 * Math.sin(t * 17.1 + seed * 5.3) +
  0.03 * Math.sin(t * 41 + seed);

export function ridge(
  g: G,
  b: Win,
  rise: number,
  color: string,
  seed: number,
  foot = b.y + b.h,
) {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(b.x, foot);
  const n = Math.max(40, Math.round(b.w / 6));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    g.lineTo(b.x + t * b.w, b.y + rise * (1 - roll(t, seed)));
  }
  g.lineTo(b.x + b.w, foot);
  g.closePath();
  g.fill();
}

/** A leafy tree or a pine standing on `y`, `s` tall. */
export function tree(
  g: G,
  x: number,
  y: number,
  s: number,
  color: string,
  pine: boolean,
  seed = 1,
) {
  g.fillStyle = color;
  if (pine) {
    g.beginPath();
    g.moveTo(x, y - s);
    for (const [dx, dy] of [
      [0.13, 0.68],
      [0.07, 0.68],
      [0.2, 0.38],
      [0.1, 0.38],
      [0.27, 0.08],
      [0.04, 0.08],
      [0.04, 0],
    ])
      g.lineTo(x + dx * s, y - dy * s);
    for (const [dx, dy] of [
      [0.04, 0],
      [0.04, 0.08],
      [0.27, 0.08],
      [0.1, 0.38],
      [0.2, 0.38],
      [0.07, 0.68],
      [0.13, 0.68],
    ])
      g.lineTo(x - dx * s, y - dy * s);
    g.closePath();
    g.fill();
    return;
  }
  const r = rng(seed);
  g.fillRect(x - 0.03 * s, y - 0.4 * s, 0.06 * s, 0.4 * s);
  g.beginPath();
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const d = i ? 0.2 * s : 0;
    const px = x + Math.cos(a) * d * 1.05;
    const py = y - 0.66 * s + Math.sin(a) * d * 0.95;
    const rad = (0.17 + 0.05 * r()) * s;
    g.moveTo(px + rad, py);
    g.arc(px, py, rad, 0, 7);
  }
  g.fill();
}

/** A small house on `y`, `s` wide, its windows lit by `lit` (0 dark, 1 warm). */
export function house(
  g: G,
  x: number,
  y: number,
  s: number,
  o: { wall: string; roof: string; lit: number; door?: boolean },
) {
  const w = s;
  const ht = s * 0.52;
  g.fillStyle = o.wall;
  g.fillRect(x, y - ht, w, ht);
  g.fillStyle = o.roof;
  g.beginPath();
  g.moveTo(x - 0.1 * w, y - ht);
  g.lineTo(x + 0.5 * w, y - ht - 0.42 * s);
  g.lineTo(x + 1.1 * w, y - ht);
  g.closePath();
  g.fill();
  g.fillRect(x + 0.74 * w, y - ht - 0.42 * s, 0.11 * w, 0.32 * s);
  const pane = mix("#1a2236", "#ffd58a", o.lit);
  g.fillStyle = pane;
  g.fillRect(x + 0.13 * w, y - 0.38 * s, 0.2 * w, 0.18 * s);
  g.fillRect(x + 0.67 * w, y - 0.38 * s, 0.2 * w, 0.18 * s);
  if (o.door !== false) {
    g.fillStyle = mix(o.wall, "#000000", 0.45);
    g.fillRect(x + 0.43 * w, y - 0.32 * s, 0.15 * w, 0.32 * s);
  }
  if (o.lit > 0.2) {
    g.save();
    g.globalCompositeOperation = "lighter";
    glow(g, x + 0.23 * w, y - 0.29 * s, 0.42 * s, "#ffbf66", 0.32 * o.lit);
    glow(g, x + 0.77 * w, y - 0.29 * s, 0.42 * s, "#ffbf66", 0.32 * o.lit);
    g.restore();
  }
}

/* ---------- Things that fall */

/** Slanted rain inside a box, `a` how heavy (0 to 1). */
export function rain(
  h: HudCtx,
  b: Win,
  a: number,
  o: { seed?: number; color?: string; slant?: number; n?: number } = {},
) {
  if (a <= 0.02) return;
  const { g, u, sec } = h;
  const r = rng(o.seed ?? 11);
  const n = Math.round((o.n ?? 90) * clamp(0.25 + a));
  const slant = o.slant ?? 0.16;
  g.save();
  g.beginPath();
  g.rect(b.x, b.y, b.w, b.h);
  g.clip();
  g.strokeStyle = o.color ?? "#a9d8ff";
  g.lineCap = "round";
  for (let band = 0; band < 3; band++) {
    g.lineWidth = (1 + band * 0.55) * u;
    g.globalAlpha = a * (0.22 + band * 0.13);
    g.beginPath();
    for (let i = 0; i < n / 3; i++) {
      const len = (20 + 26 * r() + band * 12) * u;
      const sp = (900 + 500 * r() + band * 260) * u;
      const span = b.h + len;
      const y = ((r() * span + sec * sp) % span) - len;
      const x = b.x + r() * (b.w + slant * b.h) - slant * y;
      g.moveTo(x, b.y + y);
      g.lineTo(x - slant * len, b.y + y + len);
    }
    g.stroke();
  }
  g.restore();
}

/** Drifting snow inside a box, `a` how heavy. */
export function snow(h: HudCtx, b: Win, a: number, seed = 13, count = 80) {
  if (a <= 0.02) return;
  const { g, u, sec } = h;
  const r = rng(seed);
  g.save();
  g.beginPath();
  g.rect(b.x, b.y, b.w, b.h);
  g.clip();
  g.fillStyle = "#f2f8ff";
  const n = Math.round(count * clamp(0.3 + a));
  for (let i = 0; i < n; i++) {
    const size = (1.6 + 3.6 * r() ** 2) * u;
    const sp = (40 + 70 * r()) * u;
    const ph = r() * 6.28;
    const y = (r() * b.h + sec * sp) % (b.h + size * 2);
    const x =
      b.x +
      ((((r() * b.w + Math.sin(sec * 0.7 + ph) * 16 * u) % b.w) + b.w) % b.w);
    g.globalAlpha = (0.45 + 0.5 * r()) * clamp(0.4 + a);
    g.beginPath();
    g.arc(x, b.y + y - size, size, 0, 7);
    g.fill();
  }
  g.restore();
}

/** Bands of fog sliding across a box. */
export function fog(h: HudCtx, b: Win, a: number, tint = "#c9d4e6") {
  if (a <= 0.02) return;
  const { g, sec } = h;
  g.save();
  g.beginPath();
  g.rect(b.x, b.y, b.w, b.h);
  g.clip();
  for (let i = 0; i < 6; i++) {
    const w = b.w * (0.9 + 0.12 * i);
    const x = b.x + b.w * (0.5 + 0.22 * Math.sin(sec * (0.09 + i * 0.02) + i));
    glow(g, x, b.y + b.h * (0.42 + i * 0.11), w * 0.6, tint, 0.2 * a, 0.16);
  }
  g.restore();
}

/* ---------- Type on the canvas */

/** Small caps label in the mono face, with a dark halo so it reads over any sky. */
export function tag(
  h: HudCtx,
  text: string,
  x: number,
  y: number,
  o: {
    size?: number;
    color?: string;
    align?: CanvasTextAlign;
    a?: number;
    face?: "mono" | "display";
    weight?: number;
    space?: number;
  } = {},
) {
  const { g, u } = h;
  g.save();
  g.globalAlpha = o.a ?? 1;
  g.textAlign = o.align ?? "left";
  g.textBaseline = "alphabetic";
  g.font = `${o.weight ?? 800} ${(o.size ?? 17) * u}px ${o.face === "display" ? h.font.display : h.font.mono}`;
  (g as unknown as { letterSpacing?: string }).letterSpacing =
    `${(o.space ?? (o.face === "display" ? 0.5 : 2)) * u}px`;
  g.lineJoin = "round";
  g.lineWidth = 5 * u;
  g.strokeStyle = "rgba(3,5,12,0.62)";
  g.strokeText(text, x, y);
  g.fillStyle = o.color ?? h.ink;
  g.fillText(text, x, y);
  const w = g.measureText(text).width;
  g.restore();
  return w;
}

/** A small dark pill with text, its middle at `x`; returns its box. */
export function pill(
  h: HudCtx,
  text: string,
  x: number,
  y: number,
  color: string,
  o: { size?: number; align?: "left" | "center" | "right"; keep?: Win } = {},
): Win {
  const { g, u } = h;
  const size = o.size ?? 20;
  g.save();
  g.font = `800 ${size * u}px ${h.font.display}`;
  (g as unknown as { letterSpacing?: string }).letterSpacing = `${1.2 * u}px`;
  const w = g.measureText(text).width + size * 1.5 * u;
  const ht = size * 1.75 * u;
  let left = o.align === "left" ? x : o.align === "right" ? x - w : x - w / 2;
  if (o.keep)
    left = clamp(left, o.keep.x, Math.max(o.keep.x, o.keep.x + o.keep.w - w));
  g.beginPath();
  g.roundRect(left, y - ht / 2, w, ht, ht / 2);
  g.fillStyle = "rgba(5,8,18,0.84)";
  g.shadowColor = alpha(color, 0.7);
  g.shadowBlur = 16 * u;
  g.fill();
  g.shadowBlur = 0;
  g.lineWidth = 1.6 * u;
  g.strokeStyle = alpha(color, 0.85);
  g.stroke();
  g.fillStyle = color;
  g.textAlign = "left";
  g.textBaseline = "middle";
  g.fillText(text, left + size * 0.75 * u, y + size * 0.06 * u);
  g.restore();
  return { x: left, y: y - ht / 2, w, h: ht };
}

/* ---------- A town on the horizon */

/** Things a town stands up against the sky: houses, a church, a water tower, grain silos, trees. */
export function town(
  g: G,
  x0: number,
  x1: number,
  y: number,
  s: number,
  seed: number,
  o: {
    /** The silhouette's color, and how lit the windows are (0 to 1), by place along the street. */
    color: (x: number) => string;
    lit: (x: number) => number;
    /** 0 a farm, 1 a downtown. */
    dense?: number;
  },
) {
  const r = rng(seed);
  const dense = o.dense ?? 0.4;
  const pane = (x: number, yy: number, w: number, h: number, l: number) => {
    if (l < 0.06) return;
    g.fillStyle = alpha("#ffcf86", 0.22 + 0.72 * l);
    g.fillRect(x, yy, w, h);
  };
  let x = x0 + r() * s * 0.6;
  while (x < x1 - s * 0.7) {
    const col = o.color(x);
    const l = o.lit(x);
    const k = r();
    g.fillStyle = col;
    if (k < 0.05) {
      // Water tower
      const h = s * (2.1 + 0.6 * r());
      const w = s * 0.86;
      g.strokeStyle = col;
      g.lineWidth = Math.max(1, s * 0.055);
      g.beginPath();
      for (const t of [0.1, 0.38, 0.62, 0.9]) {
        g.moveTo(x + w * (0.5 + (t - 0.5) * 1.15), y);
        g.lineTo(x + w * (0.5 + (t - 0.5) * 0.8), y - h * 0.62);
      }
      g.moveTo(x + w * 0.06, y - h * 0.24);
      g.lineTo(x + w * 0.88, y - h * 0.42);
      g.moveTo(x + w * 0.94, y - h * 0.24);
      g.lineTo(x + w * 0.12, y - h * 0.42);
      g.stroke();
      g.beginPath();
      g.ellipse(x + w / 2, y - h * 0.72, w * 0.5, h * 0.15, 0, 0, 7);
      g.fill();
      g.beginPath();
      g.moveTo(x + w * 0.08, y - h * 0.79);
      g.lineTo(x + w * 0.5, y - h);
      g.lineTo(x + w * 0.92, y - h * 0.79);
      g.fill();
      if (l > 0.3) glow(g, x + w / 2, y - h, s * 0.32, "#ff4d4d", 0.85 * l);
      x += w + s * 0.5;
    } else if (k < 0.13) {
      // Church
      const w = s * 1.15;
      const h = s * 0.62;
      g.fillRect(x + s * 0.34, y - h, w - s * 0.34, h);
      g.beginPath();
      g.moveTo(x + s * 0.3, y - h);
      g.lineTo(x + s * 0.76, y - h - s * 0.36);
      g.lineTo(x + w + s * 0.04, y - h);
      g.fill();
      g.fillRect(x, y - s * 1.12, s * 0.36, s * 1.12);
      g.beginPath();
      g.moveTo(x - s * 0.03, y - s * 1.12);
      g.lineTo(x + s * 0.18, y - s * 1.98);
      g.lineTo(x + s * 0.39, y - s * 1.12);
      g.fill();
      g.fillRect(x + s * 0.165, y - s * 2.2, s * 0.03, s * 0.26);
      g.fillRect(x + s * 0.11, y - s * 2.12, s * 0.14, s * 0.03);
      for (let i = 0; i < 3; i++)
        pane(x + s * (0.5 + i * 0.22), y - s * 0.44, s * 0.09, s * 0.24, l);
      x += w + s * 0.35;
    } else if (k < 0.2) {
      // Grain silos
      const n = 2 + Math.floor(r() * 3);
      const h = s * (1.35 + 0.5 * r());
      for (let i = 0; i < n; i++) {
        g.beginPath();
        g.ellipse(x + s * (0.22 + i * 0.43), y - h, s * 0.2, s * 0.13, 0, 0, 7);
        g.fill();
        g.fillRect(x + s * (0.02 + i * 0.43), y - h, s * 0.4, h);
      }
      g.fillRect(x + s * 0.12, y - h - s * 0.5, s * 0.36, s * 0.6);
      pane(x + s * 0.24, y - h - s * 0.36, s * 0.1, s * 0.12, l);
      x += s * (0.45 * n + 0.35);
    } else if (k < 0.27 && dense < 0.8) {
      // Barn
      const w = s * 1.05;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x, y - s * 0.5);
      g.lineTo(x + w * 0.16, y - s * 0.78);
      g.lineTo(x + w * 0.5, y - s * 0.95);
      g.lineTo(x + w * 0.84, y - s * 0.78);
      g.lineTo(x + w, y - s * 0.5);
      g.lineTo(x + w, y);
      g.fill();
      pane(x + w * 0.42, y - s * 0.7, w * 0.16, s * 0.13, l);
      x += w + s * 0.45;
    } else if (k < 0.27 + dense * 0.3) {
      // Offices
      const w = s * (0.7 + 0.5 * r());
      const h = s * (1 + 1.7 * r() * dense + 0.2);
      g.fillRect(x, y - h, w, h);
      if (r() > 0.5)
        g.fillRect(x + w * 0.44, y - h - s * 0.4, s * 0.05, s * 0.4);
      const cols = Math.max(2, Math.round(w / (s * 0.2)));
      const rows = Math.max(3, Math.round(h / (s * 0.24)));
      for (let a = 0; a < cols; a++)
        for (let b = 0; b < rows - 1; b++)
          if (r() > 0.42)
            pane(
              x + (w * (a + 0.28)) / cols,
              y - h + (h * (b + 0.35)) / rows,
              (w * 0.44) / cols,
              (h * 0.42) / rows,
              l * (0.55 + 0.45 * r()),
            );
      x += w + s * 0.1;
    } else if (k < 0.8) {
      // A house
      const w = s * (0.72 + 0.32 * r());
      const h = s * 0.42;
      g.fillRect(x, y - h, w, h);
      g.beginPath();
      g.moveTo(x - s * 0.06, y - h);
      g.lineTo(x + w * 0.5, y - h - s * 0.34);
      g.lineTo(x + w + s * 0.06, y - h);
      g.fill();
      if (r() > 0.5)
        g.fillRect(x + w * 0.72, y - h - s * 0.34, s * 0.09, s * 0.26);
      if (r() > 0.22) pane(x + w * 0.16, y - s * 0.3, w * 0.2, s * 0.14, l);
      if (r() > 0.3) pane(x + w * 0.62, y - s * 0.3, w * 0.2, s * 0.14, l);
      x += w + s * (0.2 + 0.5 * r());
    } else {
      const n = 1 + Math.floor(r() * 3);
      for (let i = 0; i < n; i++) {
        const t = s * (0.75 + 0.6 * r());
        tree(g, x + t * 0.3, y + 1, t, col, r() > 0.55, Math.floor(r() * 999));
        x += t * 0.44;
      }
      x += s * 0.2;
    }
  }
}

/** Power poles along a road, the wire sagging between them. */
export function poles(
  g: G,
  x0: number,
  x1: number,
  y: number,
  s: number,
  color: string,
) {
  const step = s * 3.1;
  g.save();
  g.strokeStyle = color;
  g.lineWidth = Math.max(1, s * 0.05);
  g.beginPath();
  for (let x = x0; x < x1 + step; x += step) {
    g.moveTo(x, y);
    g.lineTo(x, y - s * 1.28);
    g.moveTo(x - s * 0.24, y - s * 1.12);
    g.lineTo(x + s * 0.24, y - s * 1.12);
  }
  g.stroke();
  g.lineWidth = Math.max(0.6, s * 0.018);
  g.beginPath();
  for (let x = x0; x < x1; x += step)
    for (const d of [-0.22, 0.22]) {
      g.moveTo(x + d * s, y - s * 1.13);
      g.quadraticCurveTo(
        x + step / 2 + d * s,
        y - s * 0.9,
        x + step + d * s,
        y - s * 1.13,
      );
    }
  g.stroke();
  g.restore();
}
