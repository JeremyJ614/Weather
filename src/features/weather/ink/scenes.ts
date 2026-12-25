import type { Kind } from "../kinds";
import { LOOP, mix, wave, type P, type Pen } from "./brush";
import {
  bolt,
  cloud,
  crystal,
  funnel,
  glaze,
  gust,
  leaf,
  moon,
  rain,
  shooting,
  snow,
  stars,
  stones,
  strike,
  sun,
  veil,
  type Drop,
} from "./parts";

/** Every condition as a small scene (upgrade 10.1), back to front. */
type Scene = (pen: Pen) => void;
const night = (k: string) => k.endsWith("night");
const DROPS: Drop[] = [
  [30, 0.1, 1],
  [43, 0.62, 1],
  [56, 0.3, 1],
  [69, 0.84, 1],
  [36, 0.46, 0.6],
  [50, 0.02, 0.6],
  [63, 0.7, 0.6],
];
const some = (pen: Pen, d: Drop[], n: number) => (pen.fine ? d : d.slice(0, n));

/** The sun or the moon looking over a cloud's shoulder. */
const behind = (pen: Pen, k: string, x: number, y: number, r: number) =>
  night(k) ? moon(pen, x, y, r * 1.12) : sun(pen, x, y, r);

const clear: Scene = (pen) => void sun(pen, 50, 50, 19);
const clearNight: Scene = (pen) => {
  stars(pen, [
    [78, 22, 6, 0],
    [86, 48, 3.8, 0.35],
    [70, 76, 4.8, 0.7],
    [22, 18, 3.2, 0.55],
  ]);
  shooting(pen, 92, 12);
  moon(pen, 46, 51, 25);
};
const mostlyClear =
  (k: Kind): Scene =>
  (pen) => {
    const n = k === "mostly-clear";
    if (n)
      stars(pen, [
        [80, 20, 5, 0.1],
        [88, 44, 3.2, 0.6],
      ]);
    const light = n ? moon(pen, 44, 42, 23) : sun(pen, 45, 43, 17);
    cloud(pen, 64, 80, 0.72, { light, thin: 0.16 });
  };
const partly =
  (k: Kind): Scene =>
  (pen) => {
    if (night(k)) stars(pen, [[84, 20, 4.6, 0.2]]);
    const light = behind(pen, k, 36, 34, 14.5);
    cloud(pen, 56, 80, 1.08, { light });
  };
const mostlyCloudy =
  (k: Kind): Scene =>
  (pen) => {
    const light = behind(pen, k, 31, 30, 12);
    cloud(pen, 67, 56, 0.78, { dark: true, light, at: 0.4, detail: false });
    cloud(pen, 49, 82, 1.14, { light });
  };
const overcast: Scene = (pen) => {
  cloud(pen, 65, 52, 0.84, { dark: true, at: 0.45, detail: false });
  cloud(pen, 30, 60, 0.6, { dark: true, at: 0.75, detail: false });
  cloud(pen, 50, 82, 1.2);
};

const wet =
  (
    fall: (pen: Pen) => void,
    look: Parameters<typeof cloud>[4] = {},
    deep = false,
  ): Scene =>
  (pen) => {
    if (deep) cloud(pen, 66, 38, 0.72, { dark: true, at: 0.45, detail: false });
    fall(pen);
    cloud(pen, 50, 57, 1.06, look);
  };
const chance =
  (k: Kind, fall: (pen: Pen) => void): Scene =>
  (pen) => {
    const light = behind(pen, k, 29, 27, 11.5);
    fall(pen);
    cloud(pen, 54, 59, 0.98, { light });
  };

const RAIN = (pen: Pen) =>
  rain(pen, some(pen, DROPS, 4), { top: 56, times: 4 });
const POUR = (pen: Pen) =>
  rain(
    pen,
    some(
      pen,
      [
        [30, 0.05, 1],
        [40, 0.55, 1],
        [50, 0.25, 1],
        [60, 0.78, 1],
        [71, 0.42, 1],
        [79, 0.12, 1],
        [35, 0.33, 0.6],
        [46, 0.9, 0.6],
        [56, 0.5, 0.6],
        [67, 0.18, 0.6],
        [75, 0.66, 0.6],
      ],
      5,
    ),
    { top: 53, times: 6, len: 17, lean: 0.34 },
  );
const DRIZZLE = (pen: Pen) =>
  rain(
    pen,
    some(
      pen,
      [
        [29, 0.1, 0.75],
        [40, 0.62, 0.75],
        [51, 0.35, 0.75],
        [62, 0.85, 0.75],
        [73, 0.48, 0.75],
        [35, 0.25, 0.55],
        [57, 0.72, 0.55],
      ],
      4,
    ),
    { top: 56, times: 2, len: 6, lean: 0.08 },
  );
const SNOW: Drop[] = [
  [30, 0.05, 6],
  [47, 0.55, 5],
  [64, 0.28, 6.4],
  [74, 0.8, 4],
  [38, 0.72, 3.4],
  [56, 0.95, 3.2],
];

const thunder =
  (k: Kind): Scene =>
  (pen) => {
    const sky = k !== "tstorm" && k !== "severe";
    const bad = k === "severe";
    const [a, b] = [strike(pen.t, 0.08), strike(pen.t, 0.58)];
    const flash = Math.max(a, b * 0.85);
    const light = sky ? behind(pen, k, 28, 26, 11) : null;
    if (!sky)
      cloud(pen, 66, 36, 0.76, {
        dark: true,
        at: 0.45,
        flash: b * 0.6,
        detail: false,
      });
    if (bad) cloud(pen, 27, 42, 0.6, { dark: true, at: 0.8, detail: false });
    rain(
      pen,
      bad
        ? [
            [29, 0.2, 0.9],
            [76, 0.6, 0.9],
          ]
        : some(
            pen,
            [
              [29, 0.2, 1],
              [73, 0.6, 1],
              [36, 0.75, 0.6],
              [66, 0.1, 0.6],
            ],
            2,
          ),
      { top: 57, times: 4 },
    );
    const x = sky ? 55 : 51;
    if (bad)
      stones(
        pen,
        [
          [33, 0.1, 3.6],
          [68, 0.6, 3.1],
        ],
        { top: 58 },
      );
    bolt(pen, x, 55, 1.04, a, 0);
    if (b > 0.05) bolt(pen, x + 13, 53, 0.86, b, 1, 0);
    cloud(pen, sky ? 54 : 50, 58, sky ? 1 : 1.1, {
      dark: true,
      light,
      flash,
    });
  };

const fog: Scene = (pen) => {
  cloud(pen, 52, 56, 0.94, { thin: 0.2 });
  veil(pen, 64, [20, 84], { wide: 1.5, at: 0.1 });
  veil(pen, 74, [10, 70], { wide: 1.25, at: 0.5, way: -1, a: 0.75 });
  if (pen.fine)
    veil(pen, 74.5, [76, 92], { wide: 0.9, at: 0.5, way: -1, a: 0.5 });
  veil(pen, 84, [26, 90], { wide: 1.4, at: 0.8, a: 0.62 });
};
const haze: Scene = (pen) => {
  sun(pen, 50, 38, 16, { dim: 0.85 });
  const o = { color: mix(pen.c.fog, pen.c.sun, 0.4), amp: 2.2 };
  veil(pen, 47, [22, 80], { ...o, a: 0.8, at: 0.2 });
  veil(pen, 61, [12, 74], { ...o, wide: 1.3, way: -1, at: 0.6 });
  veil(pen, 72, [28, 90], { ...o, wide: 1.2, at: 0.9, a: 0.8 });
  veil(pen, 83, [18, 72], { ...o, wide: 1, way: -1, at: 0.35, a: 0.6 });
};
const smoke: Scene = (pen) => {
  const { c } = pen;
  sun(pen, 66, 30, 12.5, { hot: true, dim: 0.75, rays: false });
  const o = { color: c.smoke, trace: 0.42, long: 0.7 };
  const curl = (x: number, y: number, k: number): P[] => [
    [x - 34 * k, y + 8 * k],
    [x - 14 * k, y + 2 * k],
    [x + 6 * k, y + 5 * k],
    [x + 24 * k, y - 2 * k],
    [x + 25 * k, y - 13 * k],
    [x + 14 * k, y - 14 * k],
    [x + 14 * k, y - 6 * k],
  ];
  gust(pen, curl(44, 48, 0.86), { ...o, at: 0.1, wide: 1.5 });
  gust(pen, curl(56, 66, 1), { ...o, at: 0.45, wide: 1.8 });
  gust(pen, curl(42, 84, 0.92), { ...o, at: 0.8, wide: 1.6 });
};
const BLOW: P[][] = [
  [
    [8, 40],
    [34, 37],
    [58, 40],
    [76, 34],
    [77, 21],
    [64, 18],
    [60, 27],
  ],
  [
    [6, 56],
    [36, 58],
    [66, 53],
    [88, 58],
    [92, 71],
    [80, 77],
    [74, 68],
  ],
  [
    [14, 74],
    [32, 72],
    [48, 76],
    [58, 84],
    [50, 91],
    [43, 85],
  ],
];
const wind: Scene = (pen) => {
  gust(pen, BLOW[0], { at: 0, times: 2, wide: 1.15 });
  gust(pen, BLOW[1], { at: 0.35, times: 2, wide: 1.3 });
  gust(pen, BLOW[2], { at: 0.7, times: 2, wide: 0.95 });
  if (pen.fine)
    leaf(pen, BLOW[1].slice(0, 4), 0.2, mix("#7fd66b", pen.c.sun, 0.35));
};
const dust: Scene = (pen) => {
  const { g, t, c, fine } = pen;
  const o = { color: c.dust, times: 2, trace: 0.3 };
  gust(pen, BLOW[0], { ...o, at: 0.1, wide: 1.3 });
  gust(pen, BLOW[1], { ...o, at: 0.5, wide: 1.5 });
  gust(pen, BLOW[2], { ...o, at: 0.85, wide: 1.1 });
  g.fillStyle = c.dust;
  for (let i = 0; i < (fine ? 16 : 6); i++) {
    const p = (t * (1 + (i % 3)) + i * 0.137) % 1;
    g.globalAlpha = Math.sin(Math.PI * p) * 0.9;
    g.beginPath();
    g.arc(
      6 + 88 * p,
      26 + ((i * 41) % 62) + 3 * wave(p, 2, i * 0.2),
      0.8 + (i % 3) * 0.45,
      0,
      Math.PI * 2,
    );
    g.fill();
  }
  g.globalAlpha = 1;
};
const hot: Scene = (pen) => {
  sun(pen, 50, 38, 17, { hot: true });
  // Heat coming off the ground, rising and thinning.
  for (let i = 0; i < 4; i++) {
    const p = (pen.t * 1 + i / 4) % 1;
    veil(pen, 95 - 26 * p, [24 + 5 * p, 76 - 5 * p], {
      color: mix(pen.c.hot, pen.c.sun, p * 0.6),
      a: Math.sin(Math.PI * p) * 0.95,
      amp: 2.1,
      long: 22,
      at: i * 0.3,
    });
  }
};
const cold: Scene = (pen) => {
  crystal(pen, 50, 50, 36);
  if (pen.fine)
    stars(pen, [
      [16, 24, 4.4, 0.1],
      [86, 30, 3.4, 0.5],
      [80, 82, 4.6, 0.8],
      [18, 78, 3.2, 0.35],
    ]);
};

export const SCENES: Record<Kind, Scene> = {
  "clear-day": clear,
  "clear-night": clearNight,
  "mostly-sunny": mostlyClear("mostly-sunny"),
  "mostly-clear": mostlyClear("mostly-clear"),
  "partly-day": partly("partly-day"),
  "partly-night": partly("partly-night"),
  "mostly-cloudy-day": mostlyCloudy("mostly-cloudy-day"),
  "mostly-cloudy-night": mostlyCloudy("mostly-cloudy-night"),
  cloudy: overcast,
  fog,
  haze,
  smoke,
  dust,
  wind,
  drizzle: wet(DRIZZLE),
  "chance-rain-day": chance("chance-rain-day", RAIN),
  "chance-rain-night": chance("chance-rain-night", RAIN),
  rain: wet(RAIN),
  "heavy-rain": wet(POUR, { dark: true }, true),
  tstorm: thunder("tstorm"),
  "tstorm-day": thunder("tstorm-day"),
  "tstorm-night": thunder("tstorm-night"),
  severe: thunder("severe"),
  snow: wet((pen) => snow(pen, some(pen, SNOW, 3))),
  "heavy-snow": wet(
    (pen) =>
      snow(
        pen,
        some(
          pen,
          [
            ...SNOW,
            [84, 0.4, 5],
            [24, 0.4, 3.6],
            [68, 0.62, 3.8],
            [43, 0.2, 4.4],
          ],
          4,
        ),
        { times: 2, lean: 0.25 },
      ),
    { dark: true },
    true,
  ),
  flurries: wet((pen) =>
    snow(
      pen,
      [
        [36, 0.1, 5.2],
        [62, 0.6, 5.8],
        [50, 0.35, 3.4],
      ],
      { bank: false },
    ),
  ),
  "chance-snow-day": chance("chance-snow-day", (pen) =>
    snow(pen, some(pen, SNOW, 3), { top: 60 }),
  ),
  "chance-snow-night": chance("chance-snow-night", (pen) =>
    snow(pen, some(pen, SNOW, 3), { top: 60 }),
  ),
  sleet: wet((pen) => {
    rain(
      pen,
      [
        [40, 0.3, 0.85],
        [68, 0.8, 0.85],
      ],
      { top: 56 },
    );
    stones(
      pen,
      some(
        pen,
        [
          [31, 0.1, 2.3],
          [53, 0.55, 2.5],
          [72, 0.35, 2.1],
          [44, 0.8, 1.9],
        ],
        3,
      ),
      { times: 3 },
    );
  }),
  "freezing-rain": (pen) => {
    rain(pen, some(pen, DROPS, 3), {
      top: 50,
      floor: 80,
      splash: false,
      color: pen.c.ice,
    });
    glaze(pen, 82);
    cloud(pen, 50, 52, 1.02);
  },
  mix: wet((pen) => {
    rain(
      pen,
      [
        [32, 0.1, 1],
        [58, 0.55, 1],
      ],
      { top: 56 },
    );
    snow(
      pen,
      [
        [46, 0.3, 5.4],
        [70, 0.75, 6],
      ],
      { bank: false },
    );
  }),
  hail: wet(
    (pen) =>
      stones(
        pen,
        some(
          pen,
          [
            [32, 0.05, 4.2],
            [52, 0.55, 5],
            [71, 0.3, 3.8],
          ],
          3,
        ),
        { times: 2 },
      ),
    { dark: true },
  ),
  hot,
  cold,
  tornado: (pen) => {
    funnel(pen, 52, 34, 89);
    cloud(pen, 66, 33, 0.7, { dark: true, at: 0.4, detail: false });
    cloud(pen, 45, 39, 1.06, { dark: true });
  },
};
/** The frame a still icon shows: one with the most to see. */
export const POSE: Partial<Record<Kind, number>> = {
  "clear-night": 0.02,
  tstorm: 0.095,
  "tstorm-day": 0.095,
  "tstorm-night": 0.095,
  severe: 0.095,
};
export const FRAMES = LOOP * 24;
