/** Polar Plunge and Heat Dome colors (editable in admin → Map & data colors, `thermal:*`). */
export const PLUNGE_LEVELS = [-36, -28, -20, -12, -6, 0] as const;
export const DOME_LEVELS = [10, 14, 18, 22, 26, 30] as const;
const COLD = ["#f0e6ff", "#b18cff", "#6d5bff", "#2f7bff", "#29b6ff", "#9fe8ff"];
const HOT = ["#ffd27a", "#ffab3d", "#ff7a1a", "#f2441d", "#c81d2a", "#7d0b2e"];
export const THERMAL_COLORS = [
  ...PLUNGE_LEVELS.map((l, i) => ({
    key: `thermal:cold:${i}`,
    label: `850 mb ${l}°C and colder`,
    def: COLD[i],
  })),
  ...DOME_LEVELS.map((l, i) => ({
    key: `thermal:hot:${i}`,
    label: `850 mb ${l}°C and warmer`,
    def: HOT[i],
  })),
  { key: "thermal:stream", label: "Wind streamlines", def: "#e8f4ff" },
  { key: "thermal:vortex", label: "Polar vortex swirl", def: "#c9b8ff" },
];
export const thermalDef = (key: string) =>
  THERMAL_COLORS.find((c) => c.key === key)?.def ?? "#888888";
