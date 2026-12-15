/** Spaghetti Storm Track colors (editable in admin → Map & data colors, `spag:*`). */
const MEMBERS = [
  "#4fb4ff",
  "#47e6c4",
  "#f5e663",
  "#ffa337",
  "#ff6b9a",
  "#b18cff",
];
export const SPAG_COLORS = [
  ...MEMBERS.map((def, i) => ({
    key: `spag:${i}`,
    label: `Member lines, color ${i + 1}`,
    def,
  })),
  { key: "spag:mean", label: "Consensus track", def: "#ffffff" },
  {
    key: "spag:ribbon",
    label: "Consensus ribbon (the spread)",
    def: "#ff4b5c",
  },
];
export const spagDef = (key: string) =>
  SPAG_COLORS.find((c) => c.key === key)?.def ?? "#888888";
