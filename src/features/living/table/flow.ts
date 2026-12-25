import type { Ground } from "./ground";

/**
 * How a wind finds its way over the ground: a mass-consistent flow, the family of model fire
 * crews use for wind in the hills. Air has less room over high ground, so it squeezes faster
 * across ridges, goes around mountains and leaves valleys quieter. The answer is linear, so two
 * winds are worked out once (one from the west, one from the south) and every other direction is
 * a blend of the two: turning the wind costs nothing.
 */
export type Flow = {
  n: number;
  /** For each cell, the air's (east, north) motion under a west wind, then under a south wind. */
  v: Float32Array<ArrayBuffer>;
};

export function flowOver(
  g: Pick<Ground, "n" | "m" | "lo" | "hi">,
  n = 64,
): Flow {
  // Average the ground down to the flow's own grid.
  const h = new Float32Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const [a, b] = [
        Math.floor((i * g.n) / n),
        Math.max(1, Math.ceil(((i + 1) * g.n) / n)),
      ];
      const [c, d] = [
        Math.floor((j * g.n) / n),
        Math.max(1, Math.ceil(((j + 1) * g.n) / n)),
      ];
      let [sum, k] = [0, 0];
      for (let y = c; y < d; y++)
        for (let x = a; x < b; x++) {
          sum += g.m[y * g.n + x];
          k++;
        }
      h[j * n + i] = sum / k;
    }
  const relief = g.hi - g.lo;
  // Low hills barely bend the wind; a thousand feet and more of mountain really does.
  const bite = Math.min(0.8, Math.max(0.02, relief / 1000));
  const room = h.map((v) => 1 - (bite * (v - g.lo)) / Math.max(1, relief));
  const out = new Float32Array(n * n * 4);
  for (const way of [0, 1]) {
    // Pressure falls evenly from one side to the other before the ground is felt.
    const f = new Float32Array(n * n);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) f[j * n + i] = way ? n - 1 - j : i;
    const face = (a: number, b: number) =>
      (2 * room[a] * room[b]) / (room[a] + room[b]);
    for (let it = 0; it < 130; it++)
      for (let j = 1; j < n - 1; j++)
        for (let i = 1; i < n - 1; i++) {
          const o = j * n + i;
          const [w, e, u, d] = [
            face(o, o - 1),
            face(o, o + 1),
            face(o, o - n),
            face(o, o + n),
          ];
          const want =
            (w * f[o - 1] + e * f[o + 1] + u * f[o - n] + d * f[o + n]) /
            (w + e + u + d);
          f[o] += 1.86 * (want - f[o]);
        }
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const o = j * n + i;
        const [l, r] = [Math.max(0, i - 1), Math.min(n - 1, i + 1)];
        const [t, b] = [Math.max(0, j - 1), Math.min(n - 1, j + 1)];
        out[o * 4 + way * 2] = (f[j * n + r] - f[j * n + l]) / (r - l);
        out[o * 4 + way * 2 + 1] = (f[t * n + i] - f[b * n + i]) / (b - t);
      }
  }
  return { n, v: out };
}

/** The air's motion at a spot (-1 to 1 each way) for a wind blowing toward (east, north). */
export function airAt(
  f: Flow,
  x: number,
  z: number,
  e: number,
  n: number,
): [number, number] {
  const u = Math.min(f.n - 1.001, Math.max(0, ((x + 1) / 2) * (f.n - 1)));
  const v = Math.min(f.n - 1.001, Math.max(0, ((1 - z) / 2) * (f.n - 1)));
  const [i, j] = [u | 0, v | 0];
  const [a, b] = [u - i, v - j];
  const o = (j * f.n + i) * 4;
  const d = f.n * 4;
  const at = (k: number) =>
    (f.v[o + k] * (1 - a) + f.v[o + 4 + k] * a) * (1 - b) +
    (f.v[o + d + k] * (1 - a) + f.v[o + d + 4 + k] * a) * b;
  return [at(0) * e + at(2) * n, at(1) * e + at(3) * n];
}

/** Unit vector a wind from `deg` blows toward: (east, north). */
export const toward = (deg: number): [number, number] => [
  -Math.sin((deg * Math.PI) / 180),
  -Math.cos((deg * Math.PI) / 180),
];

/** How much of the open wind reaches the middle of the table, from each of 16 directions. */
export function exposure(f: Flow) {
  const all = Array.from({ length: 16 }, (_, i) => {
    const [e, n] = toward(i * 22.5);
    let mean = 0;
    for (let k = 0; k < 49; k++)
      mean +=
        Math.hypot(
          ...airAt(f, ((k % 7) - 3) / 4, (((k / 7) | 0) - 3) / 4, e, n),
        ) / 49;
    return Math.hypot(...airAt(f, 0, 0, e, n)) / mean;
  });
  const most = all.indexOf(Math.max(...all));
  const least = all.indexOf(Math.min(...all));
  return {
    all,
    most: most * 22.5,
    least: least * 22.5,
    spread: all[most] - all[least],
  };
}
