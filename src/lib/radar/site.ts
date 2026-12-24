import {
  CC_DEFAULTS,
  CC_STOPS,
  FOLD,
  VEL_DEFAULTS,
  VEL_STOPS,
} from "@/features/replay/palette";
import { pick, type Colors } from "@/lib/colors/pick";
import { noaaColors, noaaMap } from "./noaa";

/**
 * One radar's own maps (upgrade 7.2): what its antenna measured, tilt by tilt, drawn on this
 * device. Colors are the ones the rest of the app uses for the same things: the reflectivity
 * scale of the national maps, and the velocity and correlation scales of the storm replays.
 */
export type SiteMap = {
  id: string;
  label: string;
  tag: string;
  desc: string;
  /** Which of the antenna's turns holds it, and which measurement it is. */
  want: "long" | "wind";
  moment: "REF" | "VEL" | "RHO";
  /** The storms' own motion is taken out. */
  relative?: boolean;
  /** The scale's ends, as measured (dBZ, meters a second, or 0 to 1). */
  lo: number;
  hi: number;
  /** As people read it: times this, in this unit. */
  by: number;
  unit: string;
  /** Numbers on the key, as people read them. */
  ticks: number[];
  says: (v: number) => string;
};
const MPH = 2.236936;
const wind = (v: number) =>
  Math.abs(v) < 2
    ? "neither toward nor away"
    : v < 0
      ? "toward the radar"
      : "away from the radar";

export const SITE_MAPS: SiteMap[] = [
  {
    id: "site-ref",
    label: "Rain, up close",
    tag: "One radar, live as it turns",
    desc: "One radar's own reflectivity, in steps of 270 yards, drawn as the antenna turns. The lowest tilt shows what's reaching the ground; higher tilts look inside the storm.",
    want: "long",
    moment: "REF",
    lo: 0,
    hi: 75,
    by: 1,
    unit: "dBZ",
    ticks: [5, 15, 25, 35, 45, 55, 65, 75],
    says: (v) => noaaMap("echo-low")!.says(v),
  },
  {
    id: "site-vel",
    label: "Wind, up close",
    tag: "Toward and away from the radar",
    desc: "Velocity: how fast the rain is moving along the beam. Green comes toward the radar, red goes away. Bright green touching bright red is spin.",
    want: "wind",
    moment: "VEL",
    lo: -100 / MPH,
    hi: 100 / MPH,
    by: MPH,
    unit: "mph",
    ticks: [-100, -60, -30, 0, 30, 60, 100],
    says: wind,
  },
  {
    id: "site-srv",
    label: "Spin, up close",
    tag: "Wind minus the storm's own speed",
    desc: "Storm-relative velocity: the same winds with the storms' own motion taken out, so rotation shows even in fast storms. Look for bright green touching bright red.",
    want: "wind",
    moment: "VEL",
    relative: true,
    lo: -100 / MPH,
    hi: 100 / MPH,
    by: MPH,
    unit: "mph",
    ticks: [-100, -60, -30, 0, 30, 60, 100],
    says: wind,
  },
  {
    id: "site-cc",
    label: "Debris detector",
    tag: "Rain looks alike, debris doesn't",
    desc: "Correlation: how alike everything in the beam is. Rain and snow are, in wine and mauve. Hail and melting snow turn yellow. A blue spot right where the wind is spinning can be tornado debris.",
    want: "long",
    moment: "RHO",
    lo: 0.2,
    hi: 1.05,
    by: 1,
    unit: "",
    ticks: [0.3, 0.5, 0.7, 0.8, 0.9, 1],
    says: (v) =>
      v >= 0.97
        ? "all alike: rain or snow"
        : v >= 0.9
          ? "mixed: hail, big drops or melting snow"
          : v >= 0.8
            ? "very mixed: hail, birds or bugs"
            : "nothing alike: debris, birds or smoke",
  },
];
export const siteMap = (id: string) =>
  SITE_MAPS.find((m) => m.id === id) ?? null;

/** Where the scale changes color: value, color, how solid. */
export type Stop = [number, string, number];
export function siteStops(m: SiteMap, colors?: Colors): Stop[] {
  if (m.moment === "VEL")
    return VEL_STOPS.map(([v, , a], i) => [
      v,
      pick(colors, `replay:vel:${v}`, VEL_DEFAULTS[i]),
      a,
    ]);
  if (m.moment === "RHO")
    return CC_STOPS.map(([v, , a], i) => [
      v,
      pick(colors, `replay:cc:${v}`, CC_DEFAULTS[i]),
      a,
    ]);
  const echo = noaaMap("echo-low")!;
  const ink = noaaColors(echo, colors);
  // Under 5 dBZ is dust, bugs and clear air: left out.
  return [
    [2, ink[0], 0],
    ...echo.levels.map((l, i): Stop => [
      l,
      ink[i],
      Math.min(0.95, 0.5 + i * 0.16),
    ]),
  ];
}
export const foldedColor = (colors?: Colors) =>
  pick(colors, "replay:folded", FOLD.default);

const rgb = (h: string) =>
  [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
/** A scale's color at a value: red, green, blue (0 to 255) and how solid (0 to 1). */
export function inkAt(
  stops: Stop[],
  v: number,
): [number, number, number, number] {
  const last = stops.length - 1;
  let k = stops.findLastIndex((s) => v >= s[0]);
  k = Math.max(0, Math.min(last - 1, k));
  const [a, b] = [stops[k], stops[k + 1]];
  const t = Math.max(0, Math.min(1, (v - a[0]) / (b[0] - a[0])));
  const [x, y] = [rgb(a[1]), rgb(b[1])];
  const mix = (i: number) => x[i] + (y[i] - x[i]) * t;
  return [mix(0), mix(1), mix(2), a[2] + (b[2] - a[2]) * t];
}
/** The scale as `n` pixels, for the map's painter. */
export function inkRow(m: SiteMap, stops: Stop[], n = 512) {
  const out = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const [r, g, b, a] = inkAt(stops, m.lo + ((m.hi - m.lo) * (i + 0.5)) / n);
    out.set([r, g, b, a * 255].map(Math.round), i * 4);
  }
  return out;
}
/** The scale as even steps of color, for the key under the map. */
export const inkSteps = (m: SiteMap, stops: Stop[], n = 41) =>
  Array.from({ length: n }, (_, i) => {
    const c = inkAt(stops, m.lo + ((m.hi - m.lo) * i) / (n - 1));
    return `#${c
      .slice(0, 3)
      .map((x) => Math.round(x).toString(16).padStart(2, "0"))
      .join("")}`;
  });
/** Where a measured value sits on the key, 0 to 1. */
export const siteKeyAt = (m: SiteMap, v: number) =>
  Math.max(0, Math.min(1, (v - m.lo) / (m.hi - m.lo)));
/** A measured value as people read it. */
export const siteValue = (m: SiteMap, v: number) =>
  m.moment === "RHO"
    ? Math.min(1, v).toFixed(2)
    : m.moment === "VEL"
      ? `${Math.abs(Math.round(v * m.by))} mph`
      : `${Math.round(v)} dBZ`;
