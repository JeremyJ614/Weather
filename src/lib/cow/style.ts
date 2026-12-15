/** Warning Scorecard colors (editable in admin → Map & data colors, `cow:*`). */
export const COW_COLORS = [
  { key: "cow:lead:0", label: "Lead under 8 minutes", def: "#f87171" },
  { key: "cow:lead:1", label: "Lead 8 to 12 minutes", def: "#fb923c" },
  { key: "cow:lead:2", label: "Lead 12 to 16 minutes", def: "#facc15" },
  { key: "cow:lead:3", label: "Lead 16 to 20 minutes", def: "#4ade80" },
  { key: "cow:lead:4", label: "Lead 20 minutes or more", def: "#22d3ee" },
  { key: "cow:pod", label: "Tornadoes warned (POD)", def: "#4ade80" },
  { key: "cow:far", label: "Warnings without a tornado (FAR)", def: "#f472b6" },
  { key: "cow:leadline", label: "Lead time trend", def: "#22d3ee" },
] as const;
export const LEAD_STEPS = [8, 12, 16, 20];
export const leadKey = (m: number | null) =>
  `cow:lead:${m == null ? 0 : LEAD_STEPS.filter((s) => m >= s).length}`;
export const cowDef = (key: string) =>
  COW_COLORS.find((c) => c.key === key)?.def ?? "#888888";
