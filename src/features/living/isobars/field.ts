import type { Pressure } from "@/lib/systems/core";

/** Pressure anywhere on the map, bent smoothly between the grid's points. */
export function smoothPressure(p: Pressure) {
  const at = (i: number, j: number) =>
    p.mb[
      Math.min(p.ny - 1, Math.max(0, j)) * p.nx +
        Math.min(p.nx - 1, Math.max(0, i))
    ];
  const curve = (a: number, b: number, c: number, d: number, t: number) =>
    b +
    0.5 *
      t *
      (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  return (lat: number, lon: number) => {
    const [x, y] = [(lon - p.w) / p.d, (lat - p.s) / p.d];
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const row = (k: number) =>
      curve(
        at(i - 1, j + k),
        at(i, j + k),
        at(i + 1, j + k),
        at(i + 2, j + k),
        x - i,
      );
    return curve(row(-1), row(0), row(1), row(2), y - j);
  };
}

/** Calls `line` for each short piece of the line where the field equals `level` (marching squares). */
export function trace(
  f: Float32Array,
  nx: number,
  ny: number,
  level: number,
  line: (x1: number, y1: number, x2: number, y2: number) => void,
) {
  for (let j = 0; j < ny - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const o = j * nx + i;
      const [a, b, c, d] = [
        f[o] - level,
        f[o + 1] - level,
        f[o + nx + 1] - level,
        f[o + nx] - level,
      ];
      const n =
        (a > 0 ? 1 : 0) | (b > 0 ? 2 : 0) | (c > 0 ? 4 : 0) | (d > 0 ? 8 : 0);
      if (!n || n === 15) continue;
      const top = () => [i + a / (a - b), j] as const;
      const right = () => [i + 1, j + b / (b - c)] as const;
      const foot = () => [i + d / (d - c), j + 1] as const;
      const left = () => [i, j + a / (a - d)] as const;
      const put = (
        p: readonly [number, number],
        q: readonly [number, number],
      ) => line(p[0], p[1], q[0], q[1]);
      if (n === 1 || n === 14) put(left(), top());
      else if (n === 2 || n === 13) put(top(), right());
      else if (n === 3 || n === 12) put(left(), right());
      else if (n === 4 || n === 11) put(right(), foot());
      else if (n === 6 || n === 9) put(top(), foot());
      else if (n === 7 || n === 8) put(left(), foot());
      else if (n === 5) {
        put(left(), top());
        put(right(), foot());
      } else {
        put(top(), right());
        put(left(), foot());
      }
    }
}
