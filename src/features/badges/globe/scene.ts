import type { Rgb } from "./tone";

/**
 * The 31 storms (upgrade 4.1): what every badge keeps in its globe. A scene is the badge's own,
 * the same for everybody; the weather it was sealed in (`weather.ts`) then moves its sun, clouds,
 * rain, snow, wind and lightning.
 */
export type Vec4 = [number, number, number, number];
/** A bolt from one point to another, how bright, how many branches. */
export type Bolt = { a: Rgb; b: Rgb; w: number; arms: number; wild?: number };
export type Scene = {
  /** Switches of the shader (cloud kind K, ground G, what stands on it P, ROAD, …). */
  on: Record<string, number>;
  /** Sun height in degrees: gives the sky, the light and the stars. */
  sun: number;
  /** Where the disc stands on the picture's sky. */
  disc?: [number, number];
  /** Colors laid over the sky's own (zenith, horizon, sunlight) and how strongly. */
  tint?: { sky0?: Rgb; sky1?: Rgb; key?: Rgb; cloud?: Rgb; k: number };
  /** Where the light comes from, when the hour's own direction hides the scene. */
  light?: Rgb;
  puffs?: Vec4[];
  funnels?: Vec4[];
  bolts?: Bolt[];
  /** Rain shaft: x, z, radius, cloud base; how heavy. */
  rain?: { at: Vec4; k: number };
  snow?: number;
  deck?: number;
  fog?: number;
  /** The anvil of a tower: place and size. */
  anvil?: Vec4;
  aurora?: number;
  bow?: number;
  frost?: number;
  wave?: number;
  lean?: number;
  ground: [Rgb, Rgb];
  flash?: Rgb;
  /** What the weather of the day may not change: the hour, the clouds, everything. */
  keep?: ("sun" | "cloud" | "all")[];
};

const SEA: [Rgb, Rgb] = [
  [0.012, 0.085, 0.15],
  [0.03, 0.24, 0.32],
];
const GRASS: [Rgb, Rgb] = [
  [0.09, 0.2, 0.045],
  [0.3, 0.38, 0.1],
];
const WHEAT: [Rgb, Rgb] = [
  [0.3, 0.2, 0.06],
  [0.72, 0.5, 0.17],
];
const SNOW: [Rgb, Rgb] = [
  [0.6, 0.72, 0.9],
  [0.94, 0.97, 1],
];
const VIOLET: Rgb = [0.72, 0.5, 1];

const cumulus = (x: number, y: number, z: number, s = 1): Vec4[] => [
  [x - 0.26 * s, y - 0.07 * s, z, 0.22 * s],
  [x + 0.02 * s, y + 0.02 * s, z - 0.04, 0.31 * s],
  [x + 0.29 * s, y - 0.06 * s, z + 0.02, 0.23 * s],
  [x + 0.1 * s, y + 0.16 * s, z + 0.06, 0.24 * s],
  [x - 0.12 * s, y + 0.1 * s, z + 0.05, 0.23 * s],
];
const tower = (x: number, z: number, s = 1): Vec4[] => [
  [x, 0.03, z, 0.29 * s],
  [x - 0.18 * s, 0.05, z + 0.02, 0.2 * s],
  [x + 0.2 * s, 0.07, z - 0.02, 0.22 * s],
  [x + 0.02, 0.24, z, 0.27 * s],
  [x - 0.08 * s, 0.4, z + 0.02, 0.22 * s],
  [x + 0.1 * s, 0.46, z - 0.03, 0.22 * s],
];

export const SCENES = {
  "first-look": {
    on: { K: 1, G: 1 },
    sun: 4,
    disc: [-0.4, -0.27],
    puffs: cumulus(0.12, 0.24, 0),
    ground: SEA,
    keep: [],
  },
  regular: {
    on: { K: 1, G: 2, P: 1 },
    sun: 34,
    puffs: [
      ...cumulus(0.3, 0.32, 0.1, 0.62),
      ...cumulus(-0.5, 0.42, 0.24, 0.5),
      ...cumulus(0.12, 0.6, -0.1, 0.34),
    ],
    ground: GRASS,
  },
  explorer: {
    on: { K: 8, G: 3 },
    sun: 14,
    disc: [0.62, 0.02],
    puffs: [
      [0.04, 0.4, 0.14, 0.52],
      [0.06, 0.5, 0.14, 0.4],
      [0.09, 0.59, 0.14, 0.26],
    ],
    ground: GRASS,
    keep: ["cloud"],
  },
  "on-alert": {
    on: { K: 2, G: 2, P: 2 },
    sun: 7,
    tint: {
      sky0: [0.05, 0.13, 0.12],
      sky1: [0.5, 0.66, 0.4],
      key: [0.62, 0.8, 0.6],
      k: 0.85,
    },
    puffs: [[0, 0, 0, 0.95]],
    bolts: [{ a: [0.5, 0.32, 0.35], b: [0.42, -0.5, 0.42], w: 0.8, arms: 3 }],
    rain: { at: [0.42, 0.45, 0.42, 0.36], k: 1 },
    lean: 0.35,
    ground: GRASS,
    keep: ["cloud"],
  },
  "early-riser": {
    on: { K: 1, G: 7 },
    sun: 2,
    disc: [-0.1, -0.12],
    puffs: cumulus(0.44, 0.44, 0.2, 0.5),
    fog: 1,
    ground: GRASS,
    keep: ["sun"],
  },
  "pocket-radar": {
    on: { K: 1, G: 2, P: 3 },
    sun: -9,
    puffs: [
      ...cumulus(-0.5, 0.36, 0.32, 0.6),
      ...cumulus(0.52, 0.42, 0.3, 0.55),
    ],
    ground: GRASS,
    flash: [0.3, 1, 0.55],
    keep: ["sun"],
  },
  "first-call": {
    on: { K: 1, G: 2 },
    sun: 22,
    bow: 1,
    puffs: [
      ...cumulus(-0.44, 0.38, 0.16, 0.95),
      [-0.1, 0.5, 0.2, 0.22],
      [-0.66, 0.5, 0.1, 0.2],
    ],
    rain: { at: [-0.46, 0.18, 0.4, 0.34], k: 0.55 },
    ground: GRASS,
    keep: ["sun", "cloud"],
  },
  "quiz-taker": {
    on: { K: 4, G: 1 },
    sun: -3,
    puffs: tower(0, 0.02, 0.92),
    bolts: [{ a: [0.02, 0, -0.1], b: [0.08, -0.5, -0.16], w: 1, arms: 2 }],
    ground: SEA,
    flash: [1, 0.82, 0.42],
    keep: ["cloud"],
  },
  voice: {
    on: { K: 1, G: 2 },
    sun: 48,
    puffs: [
      [-0.56, 0.3, -0.1, 0.2],
      [-0.1, 0.26, -0.36, 0.2],
      [0.42, 0.3, -0.2, 0.22],
      [-0.32, 0.36, 0.3, 0.2],
      [0.14, 0.34, 0.2, 0.2],
      [0.6, 0.38, 0.32, 0.18],
      [-0.66, 0.4, 0.42, 0.16],
      [-0.06, 0.42, 0.62, 0.16],
      [0.36, 0.44, 0.6, 0.15],
      [0.16, 0.56, -0.05, 0.14],
    ],
    ground: GRASS,
  },
  logbook: {
    on: { K: 4, G: 2, P: 4, ROAD: 1 },
    sun: 16,
    puffs: tower(-0.32, 0.3, 0.92),
    rain: { at: [-0.34, 0.3, 0.32, 0.02], k: 0.9 },
    ground: GRASS,
    keep: ["cloud"],
  },
  "week-streak": {
    on: { K: 3, G: 1 },
    sun: 0.5,
    light: [-0.7, -0.2, -0.42],
    disc: [0.1, -0.3],
    tint: { sky1: [1.25, 0.36, 0.08], key: [1.9, 0.72, 0.28], k: 0.7 },
    ground: SEA,
    keep: ["sun", "cloud"],
  },
  cartographer: {
    on: { K: 1, G: 4 },
    sun: 52,
    puffs: [
      ...cumulus(0.46, 0.34, 0.16, 0.5),
      ...cumulus(-0.52, 0.42, 0.3, 0.42),
    ],
    ground: [
      [0.006, 0.09, 0.16],
      [0.02, 0.3, 0.4],
    ],
  },
  "tropics-watch": {
    on: { K: 6, G: 1 },
    sun: 40,
    tint: { sky0: [0.05, 0.24, 0.42], sky1: [0.2, 0.62, 0.74], k: 0.8 },
    ground: SEA,
    keep: ["cloud"],
  },
  "storm-scholar": {
    on: { K: 4, G: 6, P: 5 },
    sun: -4,
    tint: {
      sky0: [0.05, 0.035, 0.05],
      sky1: [0.34, 0.17, 0.08],
      key: [1.35, 0.95, 0.6],
      k: 0.85,
    },
    puffs: tower(0, -0.12, 0.86),
    rain: { at: [0, -0.14, 0.3, 0.02], k: 0.8 },
    bolts: [
      { a: [0.04, -0.02, -0.2], b: [-0.02, -0.42, -0.22], w: 0.9, arms: 2 },
    ],
    ground: [
      [0.09, 0.04, 0.018],
      [0.27, 0.13, 0.06],
    ],
    flash: [0.55, 0.8, 1],
    keep: ["sun", "cloud"],
  },
  sharpshooter: {
    on: { K: 1, G: 9 },
    sun: 5,
    tint: { sky0: [0.05, 0.1, 0.2], sky1: [0.3, 0.42, 0.56], k: 0.7 },
    puffs: [
      ...cumulus(0.04, 0.42, 0.05, 1.12),
      [-0.5, 0.46, 0.14, 0.24],
      [0.58, 0.48, 0.12, 0.24],
    ],
    bolts: [{ a: [0.0, 0.28, 0.02], b: [0.04, -0.5, -0.06], w: 1.1, arms: 2 }],
    ground: GRASS,
    keep: ["cloud"],
  },
  supporter: {
    on: { K: 11, G: 1 },
    sun: 5,
    disc: [0.0, -0.32],
    tint: {
      sky0: [0.34, 0.2, 0.52],
      sky1: [1.2, 0.5, 0.52],
      key: [1.7, 0.95, 0.86],
      cloud: [1, 0.86, 0.89],
      k: 0.75,
    },
    ground: SEA,
    keep: ["cloud"],
  },
  "month-streak": {
    on: { K: 4, G: 1 },
    sun: -16,
    puffs: tower(0.02, 0.12, 1.2),
    rain: { at: [0.05, 0.2, 0.34, 0.02], k: 0.6 },
    bolts: [
      { a: [-0.16, -0.02, -0.02], b: [-0.42, -0.5, -0.1], w: 1.1, arms: 2 },
      { a: [0.14, 0, -0.04], b: [0.2, -0.5, -0.24], w: 1, arms: 2 },
      { a: [0.26, 0.04, 0.1], b: [0.62, -0.5, 0.22], w: 0.7, arms: 1 },
    ],
    ground: SEA,
    flash: VIOLET,
    keep: ["sun", "cloud"],
  },
  "trivia-ace": {
    on: { G: 5 },
    sun: -24,
    aurora: 1,
    snow: 0.16,
    ground: [
      [0.02, 0.09, 0.15],
      [0.1, 0.3, 0.4],
    ],
    keep: ["sun"],
  },
  "storm-chaser": {
    on: { K: 5, G: 2, P: 4, ROAD: 1 },
    sun: -2,
    tint: { sky0: [0.13, 0.08, 0.32], sky1: [0.72, 0.34, 0.72], k: 0.6 },
    bolts: [{ a: [-0.34, 0.06, 0.2], b: [-0.5, -0.5, 0.26], w: 1, arms: 3 }],
    ground: GRASS,
    flash: VIOLET,
    keep: ["cloud"],
  },
  "tornado-witness": {
    on: { K: 7, G: 2 },
    sun: 5,
    tint: { sky0: [0.12, 0.09, 0.28], sky1: [0.62, 0.42, 0.7], k: 0.6 },
    funnels: [[0, 0, 0.3, 0.3]],
    ground: GRASS,
    flash: VIOLET,
    keep: ["cloud"],
  },
  recruiter: {
    on: { K: 7, G: 1 },
    sun: 3,
    tint: { sky0: [0.12, 0.12, 0.34], sky1: [0.72, 0.42, 0.74], k: 0.55 },
    funnels: [
      [-0.44, 0.1, 0.15, 0.17],
      [0.02, -0.18, 0.19, 0.2],
      [0.46, 0.16, 0.14, 0.16],
    ],
    wave: 1.5,
    ground: SEA,
    keep: ["cloud"],
  },
  "all-in": {
    on: { K: 10, G: 2 },
    sun: 1,
    light: [-0.62, 0.1, -0.62],
    disc: [-0.3, -0.3],
    tint: {
      sky0: [0.2, 0.1, 0.36],
      sky1: [1.2, 0.45, 0.24],
      key: [1.9, 0.86, 0.5],
      k: 0.65,
    },
    ground: GRASS,
    keep: ["sun", "cloud"],
  },
  centurion: {
    on: { K: 9, G: 2 },
    sun: 9,
    light: [-0.8, 0.62, -0.12],
    tint: {
      sky0: [0.08, 0.1, 0.28],
      sky1: [0.3, 0.62, 0.66],
      key: [1.35, 1.12, 1.2],
      k: 0.7,
    },
    ground: GRASS,
    flash: VIOLET,
    keep: ["cloud"],
  },
  ironman: {
    on: { G: 20 },
    sun: -30,
    ground: SEA,
    keep: ["all"],
  },
  champion: {
    on: { K: 5, G: 2 },
    sun: 2,
    disc: [0.6, -0.32],
    tint: {
      sky0: [0.16, 0.14, 0.36],
      sky1: [1.3, 0.58, 0.16],
      key: [2, 1.05, 0.5],
      k: 0.7,
    },
    bolts: [
      {
        a: [0.02, 0.46, -0.66],
        b: [-0.7, 0.42, -0.3],
        w: 0.45,
        arms: 3,
        wild: 0.8,
      },
      {
        a: [0.06, 0.45, -0.66],
        b: [0.74, 0.44, -0.28],
        w: 0.45,
        arms: 3,
        wild: 0.8,
      },
    ],
    ground: WHEAT,
    flash: [1, 0.72, 0.38],
    keep: ["sun", "cloud"],
  },
  grandmaster: {
    on: { G: 6, P: 7, HALO: 1 },
    sun: 16,
    disc: [0.0, 0.1],
    tint: { sky0: [0.08, 0.26, 0.6], sky1: [0.72, 0.84, 1], k: 0.5 },
    snow: 0.3,
    ground: SNOW,
    keep: ["sun", "cloud"],
  },
  "road-warrior": {
    on: { K: 7, G: 2, P: 8, ROAD: 2 },
    sun: -5,
    tint: { sky0: [0.05, 0.07, 0.26], sky1: [0.95, 0.4, 0.22], k: 0.5 },
    funnels: [[-0.22, 0.42, 0.4, 0.34]],
    ground: GRASS,
    flash: [1, 0.72, 0.4],
    keep: ["sun", "cloud"],
  },
  "year-one": {
    on: { K: 13, G: 8, P: 6 },
    sun: 38,
    puffs: [
      [-0.34, 0.12, 0, 0.27],
      [0.34, 0.12, 0.02, 0.27],
      [-0.17, 0.28, 0.02, 0.28],
      [0.17, 0.29, 0, 0.28],
      [0, 0.4, 0.03, 0.27],
      [-0.12, 0.08, -0.14, 0.23],
      [0.14, 0.09, -0.13, 0.23],
      [0, 0.14, 0.24, 0.26],
    ],
    snow: 0.55,
    ground: GRASS,
    keep: ["cloud"],
  },
  founding: {
    on: { K: 4, G: 1, SPRITES: 1 },
    sun: -20,
    puffs: tower(0, 0.1, 1.05).map(([x, y, z, r]) => [
      x,
      y * 0.5 - 0.1,
      z,
      r * 0.86,
    ]),
    anvil: [0, 0.2, 0.1, 1.02],
    bolts: [{ a: [0.05, 0, -0.06], b: [-0.05, -0.5, -0.12], w: 1, arms: 3 }],
    ground: SEA,
    flash: [1, 0.62, 0.3],
    keep: ["sun", "cloud"],
  },
  ambassador: {
    on: { G: 21 },
    sun: -30,
    ground: SEA,
    flash: [1, 0.78, 0.34],
    keep: ["all"],
  },
  "founders-gift": {
    on: { K: 7, G: 2, ROAD: 1 },
    sun: 3,
    tint: { sky0: [0.2, 0.16, 0.32], sky1: [1.05, 0.5, 0.16], k: 0.8 },
    funnels: [[0, 0, 0.3, 0.3]],
    bolts: [{ a: [0.42, 0.22, 0.1], b: [0.5, -0.5, 0.05], w: 0.9, arms: 3 }],
    ground: GRASS,
    flash: [1, 0.62, 0.26],
    keep: ["cloud"],
  },
} as const satisfies Record<string, Scene>;

export type SceneId = keyof typeof SCENES;
