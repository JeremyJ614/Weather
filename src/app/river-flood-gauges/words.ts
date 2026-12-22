import type { Gauge } from "@/lib/rivers/data";
import { limits } from "@/lib/rivers/read";
import { GAUGE_LEVELS } from "@/lib/rivers/style";
import { STATE_NAMES } from "@/lib/geo/stateNames";

export type Paint = (level: string) => string;

export const levelName = (l: string) =>
  GAUGE_LEVELS.find((x) => x.key === l)?.label ?? l;
/** A gauge's level in words; many small gauges have no flood stage to be under. */
export const levelOf = (g: Gauge) =>
  g.level === "normal" && !limits(g).length
    ? "No flood stage set"
    : levelName(g.level);
export const stateName = (s: string) => STATE_NAMES[s] ?? s;
/** "Lake Harney, FL", or the river's own name when the gauge has no other. */
export const placeOf = (g: Gauge) =>
  `${g.name === g.river ? "" : g.name}${g.state ? `${g.name === g.river ? "" : ", "}${g.name === g.river ? stateName(g.state) : g.state}` : ""}`;

/** "Wed 6 AM" where the reader is. */
export const dayHour = (iso: string | number) =>
  new Date(iso).toLocaleString("en-US", { weekday: "short", hour: "numeric" });
