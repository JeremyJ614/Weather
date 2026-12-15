import { HAIL_LEVELS } from "./swath";

/** Hail Swath Reveal colors (editable in admin → Map & data colors, `hail:*`). */
const DEFS = ["#4fb4ff", "#47e6c4", "#f5e663", "#ffa337", "#ff4b5c", "#e45bff"];
export const HAIL_COLORS = [
  ...HAIL_LEVELS.map((l, i) => ({
    key: `hail:${i}`,
    label: `Hail ${l.inch} in and larger (${l.thing.toLowerCase()})`,
    def: DEFS[i],
  })),
  { key: "hail:report", label: "Hail report pins", def: "#ffffff" },
  { key: "hail:flash", label: "The hour's new swath glow", def: "#fff6d8" },
];
export const hailDef = (key: string) =>
  HAIL_COLORS.find((c) => c.key === key)?.def ?? "#888888";
