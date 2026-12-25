import { pick, type Colors } from "@/lib/colors/pick";
import type { Kind } from "@/features/weather/kinds";

/** The colors of the four living pieces (upgrade 10.3), all editable in admin → Map & data colors. */
export type RGB = [number, number, number];
type Stop = [at: number, key: string, def: string];

const TEMP: Stop[] = [
  [-20, "living:temp:-20", "#e3c8ff"],
  [0, "living:temp:0", "#a78bff"],
  [18, "living:temp:18", "#6f8cff"],
  [32, "living:temp:32", "#43b4ff"],
  [45, "living:temp:45", "#3fdcc4"],
  [58, "living:temp:58", "#9ce26a"],
  [72, "living:temp:72", "#ffd650"],
  [86, "living:temp:86", "#ff9440"],
  [100, "living:temp:100", "#ff4f5f"],
];
const WIND: Stop[] = [
  [0, "living:wind:0", "#4a7fc0"],
  [6, "living:wind:6", "#3fb4e0"],
  [12, "living:wind:12", "#5fe3c0"],
  [20, "living:wind:20", "#cdf26e"],
  [30, "living:wind:30", "#ffd067"],
  [42, "living:wind:42", "#ff8d5c"],
  [58, "living:wind:58", "#ff5f93"],
];
const REST = {
  rain: ["living:rain", "#4db2ff"],
  snow: ["living:snow", "#e6efff"],
  ice: ["living:ice", "#ff9fd6"],
  storm: ["living:storm", "#ffb83d"],
  day: ["living:day", "#ffcf6b"],
  night: ["living:night", "#5b74c9"],
  dew: ["living:dew", "#45c9a4"],
  high: ["living:high", "#74bcff"],
  low: ["living:low", "#ff7285"],
} as const;
export type Part = keyof typeof REST;

export const rgb = (hex: string): RGB => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];
export const css = (c: ArrayLike<number>, a = 1) =>
  `rgb(${c[0] | 0} ${c[1] | 0} ${c[2] | 0} / ${a})`;
export const mix = (
  a: ArrayLike<number>,
  b: ArrayLike<number>,
  k: number,
): RGB => [
  a[0] + (b[0] - a[0]) * k,
  a[1] + (b[1] - a[1]) * k,
  a[2] + (b[2] - a[2]) * k,
];
export const clamp = (v: number, lo = 0, hi = 1) =>
  Math.min(hi, Math.max(lo, v));
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function ramp(stops: Stop[], own?: Colors) {
  const c = stops.map(
    ([at, key, def]) => [at, rgb(pick(own, key, def))] as const,
  );
  return (v: number): RGB => {
    const i = c.findIndex(([at]) => at >= v);
    if (i < 0) return c[c.length - 1][1];
    if (!i) return c[0][1];
    const [[a, x], [b, y]] = [c[i - 1], c[i]];
    return mix(x, y, (v - a) / (b - a));
  };
}
export type Paints = {
  temp: (f: number) => RGB;
  wind: (mph: number) => RGB;
  part: Record<Part, RGB>;
};
export function paintsOf(own?: Colors): Paints {
  return {
    temp: ramp(TEMP, own),
    wind: ramp(WIND, own),
    part: Object.fromEntries(
      Object.entries(REST).map(([k, [key, def]]) => [
        k,
        rgb(pick(own, key, def)),
      ]),
    ) as Record<Part, RGB>,
  };
}
/** For the admin page's list. */
export const LIVING_COLORS = [
  ...TEMP.map(([at, key, def]) => ({
    key,
    label: `Temperature · ${at}°F`,
    def,
  })),
  ...WIND.map(([at, key, def]) => ({ key, label: `Wind · ${at} mph`, def })),
  ...(
    [
      ["rain", "Rain chance"],
      ["snow", "Snow chance"],
      ["ice", "Ice chance"],
      ["storm", "Thunderstorms"],
      ["day", "Daylight"],
      ["night", "Night"],
      ["dew", "Dew point range"],
      ["high", "Pressure · high"],
      ["low", "Pressure · low"],
    ] as const
  ).map(([k, label]) => ({ key: REST[k][0], label, def: REST[k][1] })),
];

/** What falls in a kind of weather, if anything can. */
export function fallOf(kind: Kind): "rain" | "snow" | "ice" | "storm" {
  if (/storm|severe|tornado|hail/.test(kind)) return "storm";
  if (/sleet|freez|mix/.test(kind)) return "ice";
  if (/snow|flurr/.test(kind)) return "snow";
  return "rain";
}

const POINTS = "N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW".split(" ");
/** "NW 5 to 10 mph" → where it blows from (degrees, or null when calm) and its top speed. */
export function windOf(text: string): { from: number | null; mph: number } {
  const i = POINTS.indexOf(text.split(" ")[0]);
  const mph = Math.max(0, ...(text.match(/\d+/g) ?? []).map(Number));
  return { from: i < 0 || !mph ? null : i * 22.5, mph };
}
const NAMES =
  "north,north-northeast,northeast,east-northeast,east,east-southeast,southeast,south-southeast,south,south-southwest,southwest,west-southwest,west,west-northwest,northwest,north-northwest".split(
    ",",
  );
export const pointOf = (deg: number, words = false) =>
  (words ? NAMES : POINTS)[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
