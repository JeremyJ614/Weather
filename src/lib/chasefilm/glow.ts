import { rampAt, type Stop } from "@/features/replay/radar/level2/palettes";

/**
 * The wind's colors for a film. The admin's velocity colors start almost black, for a panel beside
 * a list of numbers; on a map in a video, most of a storm's wind could not be told from the ground.
 * Each keeps its hue here and is lifted until it can.
 */
/** m/s, how much of the brightest its hue can be, how light the eye must find it (0 to 100), how solid. */
const LIFT: readonly (readonly [number, number, number, number])[] = [
  [0, 0.52, 52, 0.86],
  [1.5, 0.56, 52, 0.88],
  [6, 0.76, 54, 0.95],
  [15, 0.92, 56, 0.98],
  [26, 1, 60, 1],
  [38, 1, 68, 1],
  [50, 1, 88, 1],
];

const linear = (c: number) => {
  const x = c / 255;
  return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
};
/** How light the eye finds a color, 0 to 100. */
export function lightness(r: number, g: number, b: number) {
  const y = 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  return y <= 0.008856 ? y * 903.3 : 116 * Math.cbrt(y) - 16;
}

const need = (v: number, i: 1 | 2 | 3) => {
  const x = Math.abs(v);
  for (let k = 1; k < LIFT.length; k++)
    if (x <= LIFT[k][0]) {
      const [a, b] = [LIFT[k - 1], LIFT[k]];
      return a[i] + ((b[i] - a[i]) * (x - a[0])) / (b[0] - a[0]);
    }
  return LIFT[LIFT.length - 1][i];
};

export function brightVelocity(stops: readonly Stop[]): Stop[] {
  // The colors between two of the admin's need it as much as the two themselves.
  const at = [
    ...new Set([
      ...stops.map((s) => s[0]),
      ...LIFT.flatMap(([v]) => [v, -v]).map((v) => v + 0),
    ]),
  ].sort((a, b) => a - b);
  return at.map((v) => {
    const { r, g, b, a } = rampAt(stops, v);
    const top = Math.max(r, g, b, 1);
    // First as strong as it gets, then toward white.
    const lit = (k: number): [number, number, number] => {
      const up = 1 + Math.min(1, k) * (255 / top - 1);
      const w = Math.max(0, k - 1);
      return [r, g, b].map((c) => {
        const x = Math.min(255, c * up);
        return x + (255 - x) * w;
      }) as [number, number, number];
    };
    const enough = (c: [number, number, number]) =>
      Math.max(...c) >= need(v, 1) * 255 - 0.5 &&
      lightness(...c) >= need(v, 2) - 0.1;
    let lo = 0;
    let hi = 2;
    if (enough(lit(0))) hi = 0;
    else
      for (let i = 0; i < 24; i++) {
        const m = (lo + hi) / 2;
        if (enough(lit(m))) hi = m;
        else lo = m;
      }
    const [x, y, z] = lit(hi).map(Math.round);
    return [v, x, y, z, Math.max(a, need(v, 3))] as const;
  });
}
