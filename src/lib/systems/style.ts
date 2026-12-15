/** Storm Systems Tracker colors (editable in admin → Map & data colors, `systems:*`). */
export const SYSTEM_COLORS = [
  { key: "systems:cold", label: "Cold front", def: "#3b82f6" },
  { key: "systems:warm", label: "Warm front", def: "#ef4444" },
  { key: "systems:stnry", label: "Stationary front", def: "#a855f7" },
  { key: "systems:ocfnt", label: "Occluded front", def: "#c084fc" },
  { key: "systems:trof", label: "Trough", def: "#f59e0b" },
  { key: "systems:dryline", label: "Dryline", def: "#d6a35c" },
  { key: "systems:high", label: "High", def: "#60a5fa" },
  { key: "systems:low", label: "Low", def: "#f87171" },
  { key: "systems:gfs", label: "GFS track", def: "#e5e7eb" },
  { key: "systems:ec", label: "ECMWF track", def: "#22d3ee" },
  { key: "systems:bomb", label: "Bomb cyclone", def: "#ff3d7f" },
] as const;
export const FRONT_KEY: Record<string, string> = {
  COLD: "systems:cold",
  WARM: "systems:warm",
  STNRY: "systems:stnry",
  OCFNT: "systems:ocfnt",
  TROF: "systems:trof",
  DRYLINE: "systems:dryline",
};
export const sysDef = (key: string) =>
  SYSTEM_COLORS.find((c) => c.key === key)?.def ?? "#888888";
