/** Storm of the Day card colors (editable in admin → Map & data colors, `card:*`). */
export const CARD_COLORS = [
  { key: "card:0", label: "Common frame", def: "#b8c2cc" },
  { key: "card:1", label: "Uncommon frame", def: "#4ade80" },
  { key: "card:2", label: "Rare frame", def: "#38bdf8" },
  { key: "card:3", label: "Epic frame", def: "#c084fc" },
  { key: "card:4", label: "Legendary frame", def: "#fbbf24" },
  { key: "card:torn", label: "Tornado reports", def: "#ff4d5e" },
  { key: "card:hail", label: "Hail reports", def: "#4ade80" },
  { key: "card:wind", label: "Wind reports", def: "#60a5fa" },
  { key: "card:track", label: "Storm track", def: "#ffffff" },
] as const;
export const cardDef = (key: string) =>
  CARD_COLORS.find((c) => c.key === key)?.def ?? "#888888";
