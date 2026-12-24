import { pick, type Colors } from "@/lib/colors/pick";
import { SCALES } from "@/lib/models/scales";
import { hailName } from "@/lib/fx/hail";
import { dbzRamp } from "./n0q";
import type { Want } from "./mrms";

/**
 * The radar maps this device draws from NOAA's own MRMS files (owner's picks zzw2b, upgrade 6.1):
 * where each one lives, how its numbers become the ones people use, and what they mean in plain
 * words. The page's picker, the color key, the share and the Newsroom all read this list.
 */
export type NoaaMap = {
  id: string;
  label: string;
  /** NOAA's name for it, which is also its folder. */
  dir: string;
  /** One line for the picker. */
  tag: string;
  desc: string;
  unit: string;
  digits: number;
  scale: string;
  levels: number[];
  /** The numbers written along the key. */
  ticks: number[];
  times?: number;
  want: Omit<Want, "box" | "cols">;
  /** The newest file is at most this many hours old. */
  back: number;
  /** A map of this very minute can play its last hour: one frame every so many minutes. */
  every?: number;
  /** "Strongest spin", before the highest value on the map. */
  lead: string;
  /** What a value means. */
  says: (v: number) => string;
};

const step =
  (list: [number, string][]) =>
  (v: number): string =>
    list.findLast(([from]) => v >= from)?.[1] ?? "";
const inch = 1 / 25.4;
const kft = 3.28084;
/** Zero and the codes for "no radar here" both draw as nothing. */
const want: NoaaMap["want"] = { none: 0, fill: 0 };

const spin = step([
  [0, "Hardly any"],
  [6, "Weak"],
  [8, "Moderate"],
  [10, "Strong"],
  [14, "Intense"],
  [20, "Extreme"],
]);
const midSpin = step([
  [0, "Hardly any"],
  [5, "Weak"],
  [7, "Moderate"],
  [9, "Strong"],
  [12, "Intense"],
  [16, "Extreme"],
]);
const chance = step([
  [0, "Unlikely"],
  [20, "Possible"],
  [40, "Worth watching"],
  [60, "Likely"],
  [85, "Very likely"],
]);
export const echoSays = step([
  [0, "Drizzle or drifting"],
  [20, "Light"],
  [35, "Moderate"],
  [45, "Heavy"],
  [55, "Very heavy, hail possible"],
  [65, "Large hail likely"],
]);
export const rainSays = step([
  [0, "A trace"],
  [0.1, "A shower"],
  [0.5, "A good soaking"],
  [1.5, "A lot of rain"],
  [3, "Flooding rain"],
  [6, "Exceptional rain"],
]);
const tall = step([
  [0, "Low clouds"],
  [20, "A shower"],
  [35, "A thunderstorm"],
  [45, "A strong storm"],
  [55, "A towering storm"],
  [62, "Punching into the stratosphere"],
]);

const SPIN = [6, 8, 10, 14, 20];
const MID = [5, 7, 9, 12, 16];
const DBZ = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75];
const RAIN = [0.05, 0.25, 0.5, 1, 1.5, 2, 3, 4, 6, 8, 10, 15];
const PCT = [10, 25, 40, 55, 70, 85, 100];

export const NOAA_MAPS: NoaaMap[] = [
  {
    id: "spin-low",
    label: "Low-level rotation",
    dir: "MergedAzShear_0-2kmAGL_00.50",
    tag: "Spin near the ground, right now",
    desc: "Live spin in the lowest mile, where a tornado would form. A tight, bright spot under a storm is the first place a tornado shows. It can flicker close to a radar site.",
    unit: "/s",
    digits: 0,
    scale: "spin",
    levels: SPIN,
    ticks: SPIN,
    want,
    back: 1,
    every: 6,
    lead: "Strongest spin",
    says: spin,
  },
  {
    id: "spin-mid",
    label: "Mid-level rotation",
    dir: "MergedAzShear_3-6kmAGL_00.50",
    tag: "The storm's rotating core",
    desc: "Live spin 2 to 4 miles up: the mesocyclone. It often tightens 10 to 20 minutes before the spin reaches the ground.",
    unit: "/s",
    digits: 0,
    scale: "spin",
    levels: MID,
    ticks: MID,
    want,
    back: 1,
    every: 6,
    lead: "Strongest spin",
    says: midSpin,
  },
  {
    id: "tracks-24",
    label: "Rotation tracks, 24 hours",
    dir: "RotationTrack1440min_00.50",
    tag: "The whole day's paths",
    desc: "Every path of strong low-level spin in the last 24 hours. The morning after an outbreak, the long bright streaks are where to look for damage.",
    unit: "/s",
    digits: 0,
    scale: "spin",
    levels: SPIN,
    ticks: SPIN,
    want,
    back: 4,
    lead: "Strongest track",
    says: spin,
  },
  {
    id: "tracks-mid",
    label: "Mid-level tracks, 1 hour",
    dir: "RotationTrackML60min_00.50",
    tag: "Where mesocyclones went",
    desc: "The last hour of mesocyclone paths, 2 to 4 miles up. A track that lines up with a low-level one is a storm that stayed organized.",
    unit: "/s",
    digits: 0,
    scale: "spin",
    levels: MID,
    ticks: MID,
    want,
    back: 2,
    lead: "Strongest track",
    says: midSpin,
  },
  {
    id: "hail-24",
    label: "Hail swaths, 24 hours",
    dir: "MESH_Max_1440min_00.50",
    tag: "The day's biggest hail",
    desc: "The largest hail the radar saw over every spot in the last 24 hours, drawn as the swaths storms left behind. It's a radar estimate, not a ruler on the ground.",
    unit: "in",
    digits: 2,
    scale: "hail",
    levels: [0.25, 0.5, 0.75, 1, 1.5, 2, 2.75, 4],
    ticks: [0.25, 0.5, 0.75, 1, 1.5, 2, 2.75, 4],
    times: inch,
    want,
    back: 4,
    lead: "Biggest hail",
    says: (v) => hailName(v).replace(/^./, (c) => c.toUpperCase()),
  },
  {
    id: "hail-chance",
    label: "Chance of severe hail",
    dir: "POSH_00.50",
    tag: "1-inch hail, right now",
    desc: "The chance, out of 100, that a storm is dropping hail an inch across or bigger right now. It runs high in very warm air.",
    unit: "%",
    digits: 0,
    scale: "chance",
    levels: PCT,
    ticks: PCT,
    want,
    back: 1,
    every: 6,
    lead: "Highest chance",
    says: chance,
  },
  {
    id: "hail-index",
    label: "Severe hail index",
    dir: "SHI_00.50",
    tag: "Hail energy in the storm",
    desc: "How much hail-making energy the radar sees above the freezing level. Under 25 is mostly rain; past 100 a storm is a serious hail maker.",
    unit: "",
    digits: 0,
    scale: "hail",
    levels: [5, 25, 50, 100, 175, 275, 400, 550],
    ticks: [5, 25, 50, 100, 175, 275, 400, 550],
    want,
    back: 1,
    every: 6,
    lead: "Highest index",
    says: step([
      [0, "Mostly rain"],
      [25, "Small hail"],
      [75, "Severe hail possible"],
      [150, "Severe hail likely"],
      [300, "Giant hail possible"],
    ]),
  },
  {
    id: "top-18",
    label: "Storm height",
    dir: "EchoTop_18_00.50",
    tag: "How tall the storms are",
    desc: "The highest point with any rain or ice in it (18 dBZ), in thousands of feet. Taller storms are stronger storms.",
    unit: "kft",
    digits: 0,
    scale: "height",
    levels: [5, 15, 25, 35, 45, 55, 65],
    ticks: [5, 15, 25, 35, 45, 55, 65],
    times: kft,
    want,
    back: 1,
    every: 6,
    lead: "Tallest storm",
    says: tall,
  },
  {
    id: "top-30",
    label: "Height of solid rain",
    dir: "EchoTop_30_00.50",
    tag: "Tops without the thin cloud",
    desc: "The highest point with solid rain or hail in it (30 dBZ), in thousands of feet. Thin anvil cloud can't fool it.",
    unit: "kft",
    digits: 0,
    scale: "height",
    levels: [5, 15, 25, 35, 45, 55, 65],
    ticks: [5, 15, 25, 35, 45, 55, 65],
    times: kft,
    want,
    back: 1,
    every: 6,
    lead: "Tallest core",
    says: tall,
  },
  {
    id: "top-50",
    label: "Height of the violent core",
    dir: "EchoTop_50_00.50",
    tag: "One of the best hail signals",
    desc: "The highest point with a very heavy core in it (50 dBZ), in thousands of feet. A core that reaches 30,000 feet is almost always making large hail. Quiet days are empty.",
    unit: "kft",
    digits: 0,
    scale: "height",
    levels: [5, 12, 19, 26, 33, 40, 48],
    ticks: [5, 12, 19, 26, 33, 40, 48],
    times: kft,
    want,
    back: 1,
    every: 6,
    lead: "Tallest core",
    says: step([
      [0, "A heavy shower"],
      [15, "Small hail possible"],
      [25, "Severe hail possible"],
      [32, "Large hail likely"],
      [40, "Giant hail possible"],
    ]),
  },
  {
    id: "vil",
    label: "Water in the storm (VIL)",
    dir: "VIL_00.50",
    tag: "Everything above you",
    desc: "Vertically integrated liquid: all the water and hail in the column over one spot, in kilograms on every square meter. Chasers have read it for 40 years; it means most next to the height map.",
    unit: "kg/m²",
    digits: 0,
    scale: "liquid",
    levels: [2, 8, 15, 25, 35, 45, 55, 70],
    ticks: [2, 8, 15, 25, 35, 45, 55, 70],
    want,
    back: 1,
    every: 6,
    lead: "Most water",
    says: step([
      [0, "Light rain"],
      [10, "Heavy rain"],
      [25, "A strong storm"],
      [40, "Large hail possible"],
      [55, "Large hail likely"],
    ]),
  },
  {
    id: "vil-density",
    label: "VIL density",
    dir: "VIL_Density_00.50",
    tag: "Hail, even in short storms",
    desc: "The water and hail in a storm divided by its height. Past 3.5 a storm usually holds large hail, however short it is.",
    unit: "g/m³",
    digits: 1,
    scale: "liquid",
    levels: [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4.5],
    ticks: [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4.5],
    want,
    back: 1,
    every: 6,
    lead: "Densest storm",
    says: step([
      [0, "Rain"],
      [2, "Heavy rain"],
      [2.8, "Hail possible"],
      [3.5, "Large hail likely"],
    ]),
  },
  {
    id: "ice",
    label: "Ice in the storm",
    dir: "VII_00.50",
    tag: "Jumps before lightning does",
    desc: "How much ice a storm holds above the freezing level. A sudden jump often comes a few minutes before the lightning does.",
    unit: "kg/m²",
    digits: 0,
    scale: "ice",
    levels: [1, 4, 8, 15, 25, 40, 60, 85],
    ticks: [1, 4, 8, 15, 25, 40, 60, 85],
    want,
    back: 1,
    every: 6,
    lead: "Most ice",
    says: step([
      [0, "A little ice"],
      [5, "Lightning possible"],
      [15, "Lightning likely"],
      [35, "Hail likely"],
      [60, "A core full of hail"],
    ]),
  },
  {
    id: "strike-30",
    label: "Lightning chance, 30 minutes",
    dir: "LightningProbabilityNext30minGrid_scale_1",
    tag: "Will it strike here soon?",
    desc: "NOAA's own chance, out of 100, of a lightning strike in the next half hour. For ball games, pools and boats.",
    unit: "%",
    digits: 0,
    scale: "strike",
    levels: PCT,
    ticks: PCT,
    want,
    back: 1,
    lead: "Highest chance",
    says: chance,
  },
  {
    id: "strike-60",
    label: "Lightning chance, 60 minutes",
    dir: "LightningProbabilityNext60minGrid_scale_1",
    tag: "The same, an hour out",
    desc: "NOAA's own chance, out of 100, of a lightning strike in the next hour. More warning time, with softer edges.",
    unit: "%",
    digits: 0,
    scale: "strike",
    levels: PCT,
    ticks: PCT,
    want,
    back: 1,
    lead: "Highest chance",
    says: chance,
  },
  {
    id: "echo-hour",
    label: "Strongest radar, 1 hour",
    dir: "BREF_1HR_MAX_00.50",
    tag: "A storm's whole path at once",
    desc: "The strongest echo over every spot in the past hour, so one picture shows a storm's whole path.",
    unit: "dBZ",
    digits: 0,
    scale: "dbz",
    levels: DBZ,
    ticks: [5, 15, 25, 35, 45, 55, 65, 75],
    want: { none: -30, fill: -30 },
    back: 3,
    lead: "Strongest echo",
    says: echoSays,
  },
  {
    id: "echo-low",
    label: "Seamless hybrid scan",
    dir: "SeamlessHSR_00.00",
    tag: "Truest rain in the mountains",
    desc: "The lowest clean radar beam everywhere, with the gaps behind mountains filled in: the closest thing to what's reaching the ground.",
    unit: "dBZ",
    digits: 0,
    scale: "dbz",
    levels: DBZ,
    ticks: [5, 15, 25, 35, 45, 55, 65, 75],
    want: { none: -30, fill: -30 },
    back: 1,
    every: 6,
    lead: "Strongest echo",
    says: echoSays,
  },
  {
    id: "rain-24",
    label: "Rain, last 24 hours",
    dir: "RadarOnly_QPE_24H_00.00",
    tag: "How much fell overnight",
    desc: "Rain the radar measured over the last 24 hours, in inches. New every hour.",
    unit: "in",
    digits: 2,
    scale: "rain",
    levels: RAIN,
    ticks: [0.05, 0.5, 1.5, 3, 6, 10],
    times: inch,
    want,
    back: 6,
    lead: "Most rain",
    says: rainSays,
  },
  {
    id: "rain-72",
    label: "Rain, last 72 hours",
    dir: "MultiSensor_QPE_72H_Pass2_00.00",
    tag: "Checked against rain gauges",
    desc: "Three days of rain, corrected with real rain gauges: the most trusted total NOAA has. It runs about 90 minutes behind.",
    unit: "in",
    digits: 2,
    scale: "rain",
    levels: RAIN,
    ticks: [0.05, 0.5, 1.5, 3, 6, 10],
    times: inch,
    want,
    back: 8,
    lead: "Most rain",
    says: rainSays,
  },
  {
    id: "rain-rare",
    label: "Rain rarity",
    dir: "FLASH_QPE_ARIMAX_00.00",
    tag: "A once in 100 years rain?",
    desc: "How rare this rain is for the spot it fell on: a 10 means rain like this comes about once in 10 years. The scale ends at 200. Most days the map is empty.",
    unit: "yr",
    digits: 0,
    scale: "rare",
    levels: [1, 2, 5, 10, 25, 50, 100, 200],
    ticks: [1, 2, 5, 10, 25, 50, 100, 200],
    want,
    back: 2,
    lead: "Rarest rain",
    says: (v) =>
      v >= 200
        ? "Once in 200 years, or rarer"
        : v < 1.5
          ? "An ordinary downpour"
          : `About once in ${Math.round(v)} years`,
  },
  {
    id: "rain-flash",
    label: "Rain vs. flash flood level",
    dir: "FLASH_QPE_FFGMAX_00.00",
    tag: "Is it more than the ground can take?",
    desc: "Rain so far against what the ground can take before it floods (100%). Past 100, small streams start to flood; past 200, expect dangerous flash flooding.",
    unit: "%",
    digits: 0,
    scale: "flash",
    levels: [25, 50, 75, 100, 125, 150, 200, 300],
    ticks: [25, 50, 75, 100, 125, 150, 200, 300],
    want,
    back: 2,
    every: 10,
    lead: "Highest",
    says: step([
      [0, "The ground can take it"],
      [75, "Close to the limit"],
      [100, "Flash flooding can start"],
      [150, "Flash flooding likely"],
      [200, "Dangerous flash flooding"],
    ]),
  },
];
const BY_ID = new Map(NOAA_MAPS.map((m) => [m.id, m]));
export const noaaMap = (id: string) => BY_ID.get(id) ?? null;

/** Each scale's colors from low to high (Admin → Map & data colors → Radar maps). */
export const NOAA_SCALES: Record<string, { name: string; colors: string[] }> = {
  hail: {
    name: "Hail",
    colors: [
      "#2f6f8f",
      "#35a7a8",
      "#8fd15a",
      "#ffd84a",
      "#ff9330",
      "#ff4b3e",
      "#e63ab8",
      "#ffffff",
    ],
  },
  chance: {
    name: "Chance of severe hail",
    colors: [
      "#28577e",
      "#2f9aa0",
      "#a6cf4f",
      "#ffd84a",
      "#ff8a30",
      "#ff3f45",
      "#f04cc8",
    ],
  },
  height: {
    name: "Storm height",
    colors: [
      "#23395f",
      "#2b6cb0",
      "#36b1d6",
      "#8fe6c4",
      "#ffe07a",
      "#ff8f4a",
      "#ffffff",
    ],
  },
  liquid: {
    name: "Water in the storm",
    colors: [
      "#1f4e6e",
      "#1f8a8f",
      "#3dbf77",
      "#c9dc4c",
      "#ffbe3d",
      "#ff6f35",
      "#ef3a5d",
      "#f3a6ff",
    ],
  },
  ice: {
    name: "Ice in the storm",
    colors: [
      "#27406b",
      "#2f6fb4",
      "#41a7e6",
      "#86d6ff",
      "#d3f3ff",
      "#ffffff",
      "#ffc4f0",
      "#ff6fd0",
    ],
  },
  strike: {
    name: "Lightning chance",
    colors: [
      "#33306b",
      "#5a45b8",
      "#8c5cf0",
      "#c67cf2",
      "#ffb35c",
      "#ffe05a",
      "#ffffff",
    ],
  },
  dbz: { name: "Radar echoes (dBZ)", colors: dbzRamp(5, 75, 15) },
  rare: {
    name: "Rain rarity",
    colors: [
      "#23506f",
      "#2b86a8",
      "#4cc3b0",
      "#c8d957",
      "#ffb63f",
      "#ff6a3b",
      "#e93a78",
      "#ffd3f4",
    ],
  },
  flash: {
    name: "Rain vs. flash flood level",
    colors: [
      "#24506e",
      "#2b86a0",
      "#5dc39b",
      "#ffe15c",
      "#ff9d3a",
      "#ff5a3a",
      "#e8307e",
      "#ffd0f2",
    ],
  },
};
const SPIN_KEYS = [
  ["rotation:6", "#8b2fc9"],
  ["rotation:8", "#e040a0"],
  ["rotation:10", "#ff7a50"],
  ["rotation:14", "#ffe08a"],
  ["rotation:20", "#ffffff"],
];

/**
 * A map's colors, one per level, in the owner's palette. Spin shares the rotation tracks' colors
 * and rain the models' rain scale, so one thing is one color everywhere.
 */
export function noaaColors(m: NoaaMap, colors: Colors | undefined): string[] {
  if (m.scale === "spin")
    return SPIN_KEYS.map(([k, def]) => pick(colors, k, def));
  if (m.scale === "rain") {
    const stops = SCALES.qpf.map((c, i) => pick(colors, `model:qpf:${i}`, c));
    return m.levels.map(
      (_, i) =>
        stops[Math.round((i / (m.levels.length - 1)) * (stops.length - 1))],
    );
  }
  return NOAA_SCALES[m.scale].colors.map((c, i) =>
    pick(colors, `noaa:${m.scale}:${i}`, c),
  );
}

/** Where a value sits on the map's key, 0 to 1 (levels are evenly spaced along it). */
export function keyAt(levels: number[], v: number) {
  const last = levels.length - 1;
  if (v <= levels[0]) return 0;
  if (v >= levels[last]) return 1;
  const k = levels.findLastIndex((l) => v >= l);
  return (k + (v - levels[k]) / (levels[k + 1] - levels[k])) / last;
}

/** A value as people write it: 1.75 in, 45%, 52 kft; spin in thousandths of a second. */
export function noaaValue(m: NoaaMap, v: number) {
  if (m.unit === "/s") return `0.${String(Math.round(v)).padStart(3, "0")}/s`;
  const n = v.toLocaleString("en-US", {
    maximumFractionDigits: m.digits,
    minimumFractionDigits: m.digits === 2 ? 2 : 0,
  });
  return m.unit === "%" ? `${n}%` : m.unit ? `${n} ${m.unit}` : n;
}

/** The files a loop steps through: the one nearest each step back from the newest. */
export function loopFiles<T extends { valid: string }>(
  files: T[],
  every: number,
  minutes = 60,
): T[] {
  const last = files[files.length - 1];
  if (!last) return [];
  const end = Date.parse(last.valid);
  const out: T[] = [];
  for (let back = Math.floor(minutes / every); back > 0; back--) {
    const t = end - back * every * 60_000;
    let best: T | null = null;
    let off = (every / 2) * 60_000;
    for (const f of files) {
      const d = Math.abs(Date.parse(f.valid) - t);
      if (d < off) {
        off = d;
        best = f;
      }
    }
    if (best && out[out.length - 1] !== best) out.push(best);
  }
  return [...out, last];
}

/** The picker's shelves: every radar and satellite map, by what you're looking for. */
export const SHELVES: { id: string; label: string; maps: string[] }[] = [
  {
    id: "radar",
    label: "Radar",
    maps: ["n0q", "nexrcomp", "nexrdhr", "echo-low", "echo-hour"],
  },
  {
    id: "rotation",
    label: "Rotation",
    maps: ["spin-low", "spin-mid", "mrmsrot", "tracks-24", "tracks-mid"],
  },
  {
    id: "hail",
    label: "Hail",
    maps: ["mrmsmesh", "hail-24", "hail-chance", "hail-index"],
  },
  {
    id: "storm",
    label: "Inside the storm",
    maps: ["top-18", "top-30", "top-50", "vil", "vil-density", "ice"],
  },
  { id: "lightning", label: "Lightning", maps: ["strike-30", "strike-60"] },
  {
    id: "rain",
    label: "Rain and flooding",
    maps: [
      "mrmsrate",
      "nexr1hpcp",
      "rain-24",
      "rain-72",
      "rain-rare",
      "rain-flash",
      "nexrphase",
    ],
  },
  { id: "satellite", label: "Satellite", maps: ["band13", "truecolor", "wv"] },
];
