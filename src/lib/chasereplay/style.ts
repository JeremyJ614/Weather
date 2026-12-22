/** Storm Chase Replay colors (editable in admin → Map & data colors, `chaser:*`). */
export const CHASER_COLORS = [
  { key: "chaser:route", label: "The chaser's route and car", def: "#47e6c4" },
  { key: "chaser:torn", label: "Tornado tracks", def: "#ff3b5c" },
  { key: "chaser:meet", label: "Intercept rings", def: "#fff1b8" },
];
export const chaseRDef = (key: string) =>
  CHASER_COLORS.find((c) => c.key === key)?.def ?? "#888888";
