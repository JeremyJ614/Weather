import { pick, type Colors } from "@/lib/colors/pick";
import { FIRST } from "./first";

/** Elevation (meters) of each VIP Gold tint stop. */
export const HYPSO_M = [-50, 150, 500, 1000, 1600, 2300, 2900, 3400, 3900];
const HYPSO_C = [
  "#0c0e1a",
  FIRST["map:vip:hypso:1"],
  "#161d3a",
  "#20294c",
  "#313d66",
  "#56648c",
  "#97a3c2",
  "#d8deef",
  "#ffffff",
];

/** Dot Matrix: elevation (meters) of each dot color stop. */
export const DOT_M = [0, 400, 1200, 2000, 2800, 3600];
const DOT_C = [
  "#34364c",
  "#4a4c6c",
  "#77739f",
  "#a89ad8",
  "#c3b5ff",
  "#ffffff",
];

/**
 * Every basemap's built-in colors, by the key the admin panel saves (Fix list #43). Their names for
 * the editor are in ./groups.ts, and the ones a map's first drawing needs are in ./first.ts.
 */
export const MAP_DEFS: Record<string, string> = {
  ...FIRST,
  "map:vip:land": HYPSO_C[0],
  "map:vip:highlight": "#ffecc8",
  "map:vip:mask": "#04050a",
  "map:vip:nation": "#f1e5c8",
  "map:vip:label": "#f1e5c8",
  "map:vip:halo": "#07080e",
  "map:vip:fog": "#0b0c14",
  "map:vip:fog-high": "#1b1e33",
  "map:vip:space": "#02030a",
  "map:slate:shade": "#2a2620",
  "map:slate:highlight": "#ffe2aa",
  "map:slate:glow": "#ffc88c",
  "map:slate:mask": "#060504",
  "map:slate:nation": "#e4d3a6",
  "map:slate:label": "#f1e5c8",
  "map:slate:halo": "#0b0a08",
  "map:slate:fog": "#0d0b09",
  "map:slate:fog-high": "#1d1a14",
  "map:slate:space": "#030302",
  "map:glass:relief": "#9fb4d1",
  "map:glass:mask": "#080b10",
  "map:glass:nation": "#c4d0e2",
  "map:glass:road": "#53627a",
  "map:glass:region": "#6f7f98",
  "map:glass:label": "#d5ddea",
  "map:glass:halo": "#05080c",
  "map:glass:fog": "#0a0f16",
  "map:glass:fog-high": "#141c28",
  "map:glass:space": "#020306",
  "map:gray:land": "#363f44",
  "map:gray:relief:1": "#3a4348",
  "map:gray:relief:2": "#414a4f",
  "map:gray:relief:3": "#4d555b",
  "map:gray:relief:4": "#626b71",
  "map:gray:shadow": "#101416",
  "map:gray:light": "#a8b1b6",
  "map:gray:river": "#1e2327",
  "map:gray:road": "#e3e6ec",
  "map:gray:nation": "#ffffff",
  "map:gray:label": "#ffffff",
  "map:gray:halo": "#12171a",
  "map:gray:fog": "#4a545b",
  "map:gray:fog-high": "#202629",
  "map:gray:space": "#283034",
  "map:titan:land": "#2c3446",
  "map:titan:deep:0": "#0b101c",
  "map:titan:deep:2": "#26344d",
  "map:titan:relief:1": "#353e50",
  "map:titan:relief:2": "#475060",
  "map:titan:relief:3": "#616978",
  "map:titan:relief:4": "#969ca9",
  "map:titan:shadow": "#090d18",
  "map:titan:sun": "#ffd09a",
  "map:titan:rim": "#7fabff",
  "map:titan:water": "#0f1628",
  "map:titan:river": "#8db6f2",
  "map:titan:ember": "#ffc98a",
  "map:titan:road": "#ffe2b8",
  "map:titan:building": "#656c78",
  "map:titan:nation": "#ffffff",
  "map:titan:label": "#ffffff",
  "map:titan:halo": "#0e131c",
  "map:titan:fog": "#917258",
  "map:titan:fog-high": "#162037",
  "map:titan:space": "#242c3d",
  "map:earth:shadow": "#000000",
  "map:earth:light": "#ffffff",
  "map:earth:label": "#ffffff",
  "map:earth:halo": "#0d1b2a",
  "map:earth:fog": "#cfe6ff",
  "map:earth:fog-high": "#3d7fd6",
  "map:earth:space": "#dbe8f5",
  "map:paper:relief:0": "#eef0de",
  "map:paper:relief:1": "#e9e6cf",
  "map:paper:relief:2": "#e6dcc0",
  "map:paper:relief:3": "#e3d3b8",
  "map:paper:relief:4": "#efe9e0",
  "map:paper:relief:5": "#ffffff",
  "map:paper:wood": "#cfe0b8",
  "map:paper:shadow": "#5b5a6e",
  "map:paper:light": "#fffdf5",
  "map:paper:river": "#7ab0cc",
  "map:paper:road": "#c0563a",
  "map:paper:peak": "#5a4636",
  "map:paper:label": "#2b2b33",
  "map:paper:halo": "#f6f0e4",
  "map:paper:fog": "#f6efe2",
  "map:paper:fog-high": "#cfe0ee",
  "map:paper:space": "#f6efe2",
  "map:golden:land": "#3a2a22",
  "map:golden:relief:1": "#5a5a34",
  "map:golden:relief:2": "#8a6a44",
  "map:golden:relief:3": "#b88a5a",
  "map:golden:relief:4": "#e8c08a",
  "map:golden:relief:5": "#fff0d6",
  "map:golden:wood": "#2e3f22",
  "map:golden:shadow": "#1a0e14",
  "map:golden:light": "#ffcf8a",
  "map:golden:river": "#ffc37a",
  "map:golden:label": "#fff4e0",
  "map:golden:halo": "#3a1f12",
  "map:golden:sun": "#ffd6a0",
  "map:golden:fog": "#ffb36b",
  "map:golden:fog-high": "#2b3d6b",
  "map:golden:space": "#f2a65e",
  "map:sat:label": "#f1e5c8",
  "map:sat:halo": "#07080e",
  "map:dots:label": "#ffffff",
  "map:lights:core": "#ffffff",
  "map:lights:label": "#ffffff",
  "map:goes:casing": "#000000",
  "map:goes:label": "#f1e5c8",
  ...Object.fromEntries(HYPSO_C.map((c, i) => [`map:vip:hypso:${i}`, c])),
  ...Object.fromEntries(DOT_C.map((c, i) => [`map:dots:dot:${i}`, c])),
};

/** A color by key, with the admin override and (when the style follows it) the theme accent. */
export function mapColor(
  colors: Colors | undefined,
  key: string,
  accent?: string,
): string {
  if (accent && /:accent$/.test(key)) return accent;
  return pick(colors, key, MAP_DEFS[key] ?? "#ff00ff");
}

/** `#rrggbb` + alpha → `rgba(...)`. */
export function rgba(hex: string, a: number): string {
  const h = hex.replace("#", "");
  const n = (i: number) => parseInt(h.slice(i, i + 2), 16) || 0;
  return `rgba(${n(0)},${n(2)},${n(4)},${a})`;
}
