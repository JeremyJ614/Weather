/** Wildfire Growth Map colors (editable in admin → Map & data colors, `firegrow:*`). */
export const FIREGROW_COLORS = [
  {
    key: "firegrow:front",
    label: "Today's fire detections (the active front)",
    def: "#ffb02e",
  },
  { key: "firegrow:hot", label: "Hottest detections glow", def: "#fff1b8" },
  { key: "firegrow:scar", label: "Burn scar (earlier days)", def: "#7a1d12" },
  { key: "firegrow:edge", label: "Official perimeter line", def: "#ff5a36" },
];
export const firegrowDef = (key: string) =>
  FIREGROW_COLORS.find((c) => c.key === key)?.def ?? "#888888";
