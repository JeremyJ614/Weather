/** Tornado Alley Through the Year colors (editable in admin → Map & data colors, `talley:*`). */
export const ALLEY_COLORS = [
  { key: "talley:0", label: "Odds: a trace", def: "#3b1d6e" },
  { key: "talley:1", label: "Odds: low", def: "#7a2ca6" },
  { key: "talley:2", label: "Odds: moderate", def: "#d4357a" },
  { key: "talley:3", label: "Odds: high", def: "#ff6a3d" },
  { key: "talley:4", label: "Odds: very high", def: "#ffc93c" },
  { key: "talley:5", label: "Odds: the year's peak", def: "#fff4c2" },
  { key: "talley:zone", label: "Hot zone ring and label", def: "#ff8a3d" },
  { key: "talley:state", label: "Your state's outline", def: "#5fd4ff" },
  { key: "talley:here", label: '"We are here" marker', def: "#7cf29a" },
];
export const alleyDef = (key: string) =>
  ALLEY_COLORS.find((c) => c.key === key)?.def ?? "#888888";
