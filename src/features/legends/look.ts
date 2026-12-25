import type { Look, RGB } from "./spirit";
import type { Legend } from "./types";

const rgb = (hex: string): RGB => {
  const n = parseInt(hex.replace("#", "").slice(0, 6), 16) || 0;
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
function hsl([r, g, b]: RGB): [number, number, number] {
  const [hi, lo] = [Math.max(r, g, b), Math.min(r, g, b)];
  const d = hi - lo;
  const l = (hi + lo) / 2;
  if (!d) return [0, 0, l];
  const h =
    hi === r
      ? ((g - b) / d + 6) % 6
      : hi === g
        ? (b - r) / d + 2
        : (r - g) / d + 4;
  return [h * 60, d / (1 - Math.abs(2 * l - 1)), l];
}
const from = (h: number, s: number, l: number): RGB => {
  const f = (n: number) => {
    const k = (n + ((h % 360) + 360) / 30) % 12;
    return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [f(0), f(8), f(4)];
};

/** A spirit's light, all of it grown from its rating's color, so the owner's palette leads. */
export function light(color: string, metal: string) {
  const c = rgb(color);
  const [h, s] = hsl(c);
  const m = rgb(metal);
  return {
    edge: from(h + 10, Math.min(1, s + 0.15), 0.64),
    base: from(h - (h > 330 || h < 30 ? 4 : 22), Math.min(1, s + 0.25), 0.27),
    // Ice blue eyes, or gold ones where the spirit itself is blue.
    eye: from(Math.abs(h - 200) < 50 ? 44 : 202, 1, 0.56),
    metal: m.map((v) => 0.35 + v * 0.55) as RGB,
  };
}

/** Real tracks, fitted into a square with north up and every direction true. */
export function fit(tracks: number[][], pad = 0.14) {
  const all = tracks.flatMap((t) =>
    t.reduce<[number, number][]>((o, v, i) => {
      if (i % 2) o.push([t[i - 1], v]);
      return o;
    }, []),
  );
  const main = tracks[0];
  const mid = all.reduce((s, p) => s + p[1], 0) / all.length;
  const k = Math.cos((mid * Math.PI) / 180);
  // The walked path fills the square; its neighbors may run off the edge.
  const xs = main.filter((_, i) => !(i % 2)).map((x) => x * k);
  const ys = main.filter((_, i) => i % 2);
  const box = (v: number[]) => [Math.min(...v), Math.max(...v)];
  const [[x0, x1], [y0, y1]] = [box(xs), box(ys)];
  const span = Math.max(x1 - x0, y1 - y0, 0.01) / (1 - 2 * pad);
  const [ox, oy] = [(x0 + x1) / 2 - span / 2, (y0 + y1) / 2 - span / 2];
  return {
    tracks: tracks.map((t) =>
      t.map((v, i) => (i % 2 ? (v - oy) / span : (v * k - ox) / span)),
    ),
    /** Miles across the square. */
    miles: span * 69.05,
  };
}

export function lookOf(e: Legend, color: string, metal: string): Look {
  return {
    ...light(color, metal),
    seed: [...e.id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7),
    tracks: fit(e.tracks).tracks,
  };
}
