/** Model Spaghetti Lab colors, on their own so the color registry stays small. Client-safe. */
/** Line colors (Admin → Map & data colors → Model spaghetti). */
export const SPAG_FAMS = [
  {
    fam: "gefs",
    key: "trop:spag:gefs",
    def: "#6fb7ff",
    label: "GEFS",
    long: "American ensemble (GEFS)",
  },
  {
    fam: "ecens",
    key: "trop:spag:ecens",
    def: "#ff9b5c",
    label: "ECMWF",
    long: "European ensemble (ECMWF)",
  },
] as const;

/** Track probability ramp: the share of members passing within 75 miles. */
export const PROB_RAMP = [
  { v: 5, key: "trop:prob:5", def: "#2a2350", a: 0.25 },
  { v: 20, key: "trop:prob:20", def: "#5b3fa8", a: 0.45 },
  { v: 40, key: "trop:prob:40", def: "#c27bff", a: 0.55 },
  { v: 60, key: "trop:prob:60", def: "#ff4fa3", a: 0.65 },
  { v: 80, key: "trop:prob:80", def: "#ffe08a", a: 0.75 },
] as const;
