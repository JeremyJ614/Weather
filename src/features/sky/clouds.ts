/**
 * Clouds as a strip that repeats sideways: where they are, and how each spot is lit. Kept as
 * numbers, so a change of light only recolors them.
 */
import { smooth } from "./air";

/** Smooth random values on a grid that wraps at `px` cells across. */
const hash = (x: number, y: number, s: number) => {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
function noise(x: number, y: number, px: number, seed: number) {
  const [ix, iy] = [Math.floor(x), Math.floor(y)];
  const [fx, fy] = [x - ix, y - iy];
  const [u, v] = [fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)];
  const wrap = (n: number) => ((n % px) + px) % px;
  const [a, b] = [wrap(ix), wrap(ix + 1)];
  return (
    (hash(a, iy, seed) * (1 - u) + hash(b, iy, seed) * u) * (1 - v) +
    (hash(a, iy + 1, seed) * (1 - u) + hash(b, iy + 1, seed) * u) * v
  );
}
function billow(x: number, y: number, px: number, seed: number, n: number) {
  let [sum, amp, all, f] = [0, 0.5, 0, 1];
  for (let i = 0; i < n; i++) {
    sum += amp * noise(x * f, y * f, px * f, seed + i * 17);
    all += amp;
    amp *= 0.52;
    f *= 2;
  }
  return sum / all;
}

export type Clouds = {
  w: number;
  h: number;
  /** 0 to 255: how solid, and how lit (0 is the shaded underside). */
  solid: Uint8Array;
  lit: Uint8Array;
};

const ACROSS = 6;

/**
 * Forms the strip a few rows at a time (a generator), so a phone can do other things in between.
 * `sun` is where the light comes from, 0 at the left edge of the sky to 1 at the right.
 */
export function* form(
  w: number,
  h: number,
  cover: number,
  heavy: number,
  sun: number,
  seed: number,
): Generator<void, Clouds> {
  const field = new Float32Array(w * h);
  const [kx, ky] = [ACROSS / w, (ACROSS / w) * 2.1];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [u, v] = [x * kx, y * ky];
      const bend = billow(u, v, ACROSS, seed + 90, 2) - 0.5;
      field[y * w + x] = billow(u + bend * 1.1, v + bend, ACROSS, seed, 5);
    }
    if (y % 10 === 9) yield;
  }
  const solid = new Uint8Array(w * h);
  const lit = new Uint8Array(w * h);
  // How much of the strip the clouds fill. The noise sits between about 0.25 and 0.75.
  const edge = 0.72 - 0.5 * cover;
  const [sx, sy] = [Math.round((sun - 0.5) * 14), -7];
  for (let y = 0; y < h; y++) {
    const v = y / (h - 1);
    // Scattered clouds float in the middle of the sky; a full deck reaches the top.
    const room =
      smooth(-0.25 - cover, 0.16 - cover * 0.4, v) *
      smooth(1.02, 0.62 + 0.2 * cover, v);
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const d = field[i];
      const a = smooth(edge, edge + 0.17 + 0.1 * cover, d) * room;
      solid[i] = 255 * a;
      if (a <= 0) continue;
      const from =
        field[Math.max(0, Math.min(h - 1, y + sy)) * w + ((x + sx + w) % w)];
      const side = 0.5 + (d - from) * 4.2;
      // Thin edges let the light through; thick middles are dark, more so in a storm.
      const thick = smooth(edge, edge + 0.34, d);
      lit[i] =
        255 *
        Math.min(
          1,
          Math.max(0, side * (1 - (0.42 + 0.3 * heavy) * thick) + 0.1),
        );
    }
    if (y % 24 === 23) yield;
  }
  return { w, h, solid, lit };
}
