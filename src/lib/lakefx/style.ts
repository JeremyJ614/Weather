/** Lake Effect From Space colors (editable in admin → Map & data colors, `lakefx:*`). */
export const LAKEFX_COLORS = [
  { key: "lakefx:bar", label: "Snow total bars", def: "#9fd8ff" },
  { key: "lakefx:top", label: "The biggest total's bar", def: "#e7f6ff" },
  { key: "lakefx:warm", label: "Lake water temperature", def: "#4fb4ff" },
  { key: "lakefx:cold", label: "Air a mile up (850 mb)", def: "#c9b8ff" },
  {
    key: "lakefx:go",
    label: "Difference over the lake effect line",
    def: "#47e6c4",
  },
];
/** The 48 hour snowfall ramp (inches) on the 3D snow field. */
export const LAKEFX_SNOW = [0.5, 2, 4, 6, 9, 12, 18] as const;
const SNOW = [
  "#2a4a7a",
  "#3f7fd0",
  "#5fb3ff",
  "#9fd8ff",
  "#c9b8ff",
  "#e6a8ff",
  "#ffffff",
];
LAKEFX_COLORS.push(
  ...LAKEFX_SNOW.map((v, i) => ({
    key: `lakefx:snow:${i}`,
    label: `48 hour snow ${v} inches and up`,
    def: SNOW[i],
  })),
);
export const lakefxDef = (key: string) =>
  LAKEFX_COLORS.find((c) => c.key === key)?.def ?? "#888888";
