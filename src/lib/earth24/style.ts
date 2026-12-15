/** Earth in 24 Hours colors (editable in admin → Map & data colors, `earth24:*`). */
export const EARTH24_COLORS = [
  { key: "earth24:night", label: "Night side shade", def: "#02050f" },
  { key: "earth24:line", label: "Day and night line glow", def: "#ffb347" },
  {
    key: "earth24:flash",
    label: "Lightning flashes (GOES GLM)",
    def: "#c9f0ff",
  },
];
export const earth24Def = (key: string) =>
  EARTH24_COLORS.find((c) => c.key === key)?.def ?? "#888888";
