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
export const lakefxDef = (key: string) =>
  LAKEFX_COLORS.find((c) => c.key === key)?.def ?? "#888888";
