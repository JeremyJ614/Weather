/** The sky, the sunlight and the metals of a globe, from the sun's height and the badge's tier. */
export type Rgb = [number, number, number];
export type Tones = {
  sky0: Rgb;
  sky1: Rgb;
  key: Rgb;
  /** The direction the light comes from, not yet of length 1. */
  l: Rgb;
  /** The glow around the sun. */
  sunC: Rgb;
  stars: number;
  amb: number;
};
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const mix = (a: Rgb, b: Rgb, k: number): Rgb => [
  lerp(a[0], b[0], k),
  lerp(a[1], b[1], k),
  lerp(a[2], b[2], k),
];

/** Sun height in degrees → the light, deepest night first. */
const HOURS: [number, Tones][] = [
  [
    -18,
    {
      sky0: [0.012, 0.022, 0.085],
      sky1: [0.05, 0.085, 0.21],
      key: [0.34, 0.42, 0.72],
      l: [0.5, 0.62, -0.6],
      sunC: [0, 0, 0],
      stars: 1,
      amb: 0.75,
    },
  ],
  [
    -8,
    {
      sky0: [0.03, 0.05, 0.18],
      sky1: [0.24, 0.22, 0.46],
      key: [0.42, 0.46, 0.76],
      l: [-0.4, 0.6, -0.6],
      sunC: [0.1, 0.03, 0.05],
      stars: 0.7,
      amb: 0.8,
    },
  ],
  [
    -2,
    {
      sky0: [0.1, 0.11, 0.34],
      sky1: [0.9, 0.38, 0.32],
      key: [1.05, 0.62, 0.62],
      l: [-0.75, 0.42, -0.5],
      sunC: [0.6, 0.18, 0.1],
      stars: 0.15,
      amb: 0.85,
    },
  ],
  [
    4,
    {
      sky0: [0.16, 0.25, 0.56],
      sky1: [1.12, 0.6, 0.3],
      key: [1.75, 1.02, 0.6],
      l: [-0.75, 0.42, -0.5],
      sunC: [0.95, 0.42, 0.12],
      stars: 0,
      amb: 0.9,
    },
  ],
  [
    16,
    {
      sky0: [0.12, 0.32, 0.72],
      sky1: [0.8, 0.8, 0.78],
      key: [1.7, 1.38, 1.02],
      l: [-0.6, 0.55, -0.58],
      sunC: [0.55, 0.42, 0.24],
      stars: 0,
      amb: 0.95,
    },
  ],
  [
    40,
    {
      sky0: [0.09, 0.31, 0.78],
      sky1: [0.52, 0.76, 0.98],
      key: [1.62, 1.5, 1.32],
      l: [-0.46, 0.7, -0.56],
      sunC: [0.3, 0.28, 0.22],
      stars: 0,
      amb: 1,
    },
  ],
];
const blend = (a: Tones, b: Tones, k: number): Tones => ({
  sky0: mix(a.sky0, b.sky0, k),
  sky1: mix(a.sky1, b.sky1, k),
  key: mix(a.key, b.key, k),
  l: mix(a.l, b.l, k),
  sunC: mix(a.sunC, b.sunC, k),
  stars: lerp(a.stars, b.stars, k),
  amb: lerp(a.amb, b.amb, k),
});
export function tonesAt(alt: number): Tones {
  if (alt <= HOURS[0][0]) return HOURS[0][1];
  for (let i = 1; i < HOURS.length; i++) {
    const [b, y] = HOURS[i];
    const [a, x] = HOURS[i - 1];
    if (alt <= b) return blend(x, y, (alt - a) / (b - a));
  }
  return HOURS[HOURS.length - 1][1];
}

/** The four stands: steel, silver, violet steel, gold; and the glass and stones that go with them. */
export const TIERS: { metal: Rgb; gem: Rgb }[] = [
  { metal: [0.62, 0.66, 0.7], gem: [0.55, 0.75, 0.9] },
  { metal: [0.86, 0.92, 1], gem: [0.15, 0.75, 1] },
  { metal: [0.8, 0.74, 0.98], gem: [0.62, 0.28, 1] },
  { metal: [1, 0.74, 0.32], gem: [1, 0.12, 0.16] },
];
