import { pick, type Colors } from "@/lib/colors/pick";

/**
 * The few basemap colors a map's first drawing needs. Every page with a map carries these; the
 * rest are in ./palette.ts and arrive with the map itself.
 */
export const FIRST: Record<string, string> = {
  "map:vip:water": "#04050b",
  "map:vip:hypso:1": "#10142a",
  "map:vip:state": "#cdbf9a",
  "map:vip:accent": "#d9b76f",
  "map:slate:water": "#020203",
  "map:slate:land": "#201e1b",
  "map:slate:state": "#cdbf9a",
  "map:slate:accent": "#daa520",
  "map:glass:water": "#05080c",
  "map:glass:land": "#0c1118",
  "map:glass:state": "#8496b2",
  "map:glass:accent": "#8fa3bf",
  "map:goes:bg": "#020305",
  "map:lights:land": "#121220",
  "map:sat:state": "#fff0d2",
  "map:sat:accent": "#d9b76f",
  "map:dots:bg": "#11121a",
  "map:dots:land": "#14151e",
  "map:dots:state": "#ffffff",
  "map:dots:accent": "#c3b5ff",
  "map:lights:bg": "#07070c",
  "map:lights:state": "#ffffff",
  "map:lights:accent": "#cbbcff",
  "map:goes:state": "#fff0d2",
  "map:goes:accent": "#d9b76f",
  "map:gray:water": "#171c1e",
  "map:gray:relief:0": "#343d42",
  "map:gray:state": "#ffffff",
  "map:gray:shore": "#b4c1c9",
  "map:titan:deep:1": "#162033",
  "map:titan:relief:0": "#2b3445",
  "map:titan:state": "#f3f7ff",
  "map:titan:coast": "#9cc4ff",
  "map:earth:bg": "#0b1a2a",
  "map:golden:relief:0": "#3b4a2c",
  "map:earth:state": "#ffffff",
  "map:earth:nation": "#ffffff",
  "map:paper:water": "#a9cde0",
  "map:paper:land": "#f4eee2",
  "map:paper:state": "#8a7a6a",
  "map:paper:shore": "#6aa3c2",
  "map:golden:water": "#2a4660",
  "map:golden:state": "#ffd9a8",
};
export const firstColor = (colors: Colors | undefined, key: string) =>
  pick(colors, key, FIRST[key] ?? "#ff00ff");
