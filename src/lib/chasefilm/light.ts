import { clamp01, lerp, smooth } from "./story";

/**
 * The light of a chase film (W16): what color the sky, the sun and the storms are for how high
 * the sun stood at that minute of the chase. Kept on the dark side, so what is written over it
 * reads and the storms are the brightest thing in it.
 */
export type Rgb = [number, number, number];
export type Light = {
  /** Overhead, along the horizon toward the sun, and along it away from the sun. */
  zenith: Rgb;
  horizon: Rgb;
  behind: Rgb;
  /** Sunlight on a storm (moonlight once it is dark), and the light from everywhere else. */
  sun: Rgb;
  fill: Rgb;
  /** 0 to 1. */
  stars: number;
  /** Kilometers up below which the sun has set (0 while it is up, and once the moon has taken over). */
  shade: number;
  /** 0 to 1: how far the light has gone over from where the sun set to the moon. */
  moon: number;
};

type Key = {
  alt: number;
  zenith: Rgb;
  horizon: Rgb;
  behind: Rgb;
  sun: Rgb;
  fill: Rgb;
};
const KEYS: Key[] = [
  {
    alt: -14,
    zenith: [0.016, 0.027, 0.074],
    horizon: [0.072, 0.105, 0.208],
    behind: [0.05, 0.076, 0.162],
    sun: [0.1, 0.14, 0.26],
    fill: [0.092, 0.126, 0.24],
  },
  {
    alt: -6,
    zenith: [0.026, 0.038, 0.105],
    horizon: [0.3, 0.17, 0.2],
    behind: [0.06, 0.07, 0.16],
    sun: [0.62, 0.26, 0.28],
    fill: [0.11, 0.13, 0.25],
  },
  {
    alt: -1,
    zenith: [0.05, 0.075, 0.19],
    horizon: [0.78, 0.36, 0.2],
    behind: [0.17, 0.14, 0.25],
    sun: [1.06, 0.46, 0.27],
    fill: [0.17, 0.19, 0.33],
  },
  {
    alt: 4,
    zenith: [0.075, 0.125, 0.26],
    horizon: [0.84, 0.54, 0.3],
    behind: [0.24, 0.24, 0.34],
    sun: [1.2, 0.72, 0.4],
    fill: [0.22, 0.26, 0.39],
  },
  {
    alt: 13,
    zenith: [0.085, 0.15, 0.285],
    horizon: [0.56, 0.52, 0.47],
    behind: [0.27, 0.32, 0.41],
    sun: [1.18, 0.92, 0.64],
    fill: [0.22, 0.3, 0.46],
  },
  {
    alt: 34,
    zenith: [0.09, 0.165, 0.3],
    horizon: [0.42, 0.49, 0.55],
    behind: [0.31, 0.39, 0.47],
    sun: [1.1, 0.99, 0.84],
    fill: [0.23, 0.33, 0.48],
  },
];

const EARTH_KM = 6371;
/** The sun this far down lights no storm any more (its shadow stands 20 km high). */
const NIGHT = -4.5;
/** Without it a storm in the dark has no sides: every part of it is the same blue. */
const MOON: Rgb = [0.3, 0.385, 0.6];

export function lightAt(altDeg: number): Light {
  const a = Math.min(34, Math.max(-14, altDeg));
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1].alt <= a) i++;
  const p = KEYS[i];
  const q = KEYS[i + 1];
  const k = clamp01((a - p.alt) / (q.alt - p.alt));
  const m = (x: Rgb, y: Rgb): Rgb => [
    lerp(x[0], y[0], k),
    lerp(x[1], y[1], k),
    lerp(x[2], y[2], k),
  ];
  // By 4.5 degrees down even the tallest top is in the Earth's shadow: the moon comes up then.
  const last = 1 - smooth(-2.6, NIGHT, altDeg);
  const moon = smooth(NIGHT, -8, altDeg);
  const s = m(p.sun, q.sun);
  return {
    zenith: m(p.zenith, q.zenith),
    horizon: m(p.horizon, q.horizon),
    behind: m(p.behind, q.behind),
    sun: [0, 1, 2].map((j) => s[j] * last + MOON[j] * moon) as Rgb,
    fill: m(p.fill, q.fill),
    stars: clamp01((-altDeg - 6) / 6),
    // After sunset the tops of tall storms still see the sun: the Earth's own shadow climbs.
    shade:
      altDeg >= 0 || altDeg < NIGHT
        ? 0
        : EARTH_KM * (1 / Math.cos((altDeg * Math.PI) / 180) - 1),
    moon: smooth(-3.8, -5.2, altDeg),
  };
}
