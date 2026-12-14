/** Farm & Garden Weather colors; editable in admin → Map & data colors (`farm:*`). */
export const FARM_COLORS = [
  { key: "gdd", label: "Growing degree days: season curve", color: "#a3e635" },
  {
    key: "ahead",
    label: "Growing degree days: forecast days",
    color: "#fde047",
  },
  { key: "stage", label: "Crop stage marks", color: "#f8fafc" },
  { key: "good", label: "Spray, field and moisture: good", color: "#4ade80" },
  {
    key: "caution",
    label: "Spray, field and moisture: marginal",
    color: "#fbbf24",
  },
  { key: "no", label: "Spray, field and moisture: no", color: "#f87171" },
  { key: "frozen", label: "Frozen ground", color: "#93c5fd" },
  { key: "frost", label: "Frost possible", color: "#a5f3fc" },
  { key: "freeze", label: "Freeze", color: "#60a5fa" },
  { key: "hard", label: "Hard freeze", color: "#a78bfa" },
  { key: "cold", label: "Soil temperature: cold", color: "#60a5fa" },
  { key: "warm", label: "Soil temperature: warm", color: "#fb923c" },
  { key: "dry", label: "Soil moisture: dry", color: "#d6a35c" },
  { key: "wet", label: "Soil moisture: wet", color: "#38bdf8" },
  { key: "rain", label: "Water balance: rain", color: "#38bdf8" },
  { key: "use", label: "Water balance: crop water use", color: "#f59e0b" },
] as const;
export type FarmColorKey = (typeof FARM_COLORS)[number]["key"];
