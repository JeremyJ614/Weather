/** Model Showdown colors (editable in admin → Map & data colors, `sd:*`). */
const RAIN = [
  "#0b3d5c",
  "#0f7ea3",
  "#19b3b0",
  "#3ccf74",
  "#e9dc4c",
  "#f7953a",
  "#ef4a4f",
  "#de46b8",
  "#f6c2ff",
];
const SNOW = [
  "#22416f",
  "#2f78cf",
  "#57abf7",
  "#8b85f2",
  "#b65ce6",
  "#e04fb5",
  "#ff7fa9",
  "#ffd3ec",
  "#ffffff",
];
export const SD_COLORS = [
  ...RAIN.map((def, i) => ({
    key: `sd:rain:${i}`,
    label: `Rain level ${i + 1}`,
    def,
  })),
  ...SNOW.map((def, i) => ({
    key: `sd:snow:${i}`,
    label: `Snow level ${i + 1}`,
    def,
  })),
  { key: "sd:corner:0", label: "First corner", def: "#ff4d5e" },
  { key: "sd:corner:1", label: "Second corner", def: "#38bdf8" },
  { key: "sd:corner:2", label: "Third corner", def: "#fbbf24" },
  { key: "sd:land", label: "State lines", def: "#cfd8e3" },
];
export const sdDef = (key: string) =>
  SD_COLORS.find((c) => c.key === key)?.def ?? "#888888";
