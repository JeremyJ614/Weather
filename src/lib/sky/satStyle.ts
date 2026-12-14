/** Space Station & Satellite Passes colors; editable in admin → Map & data colors (`sat:*`). */
export const SAT_COLORS = [
  { key: "iss", label: "Space station marker and its pass", color: "#7dd3fc" },
  { key: "track", label: "Ground track ahead", color: "#38bdf8" },
  { key: "past", label: "Ground track behind", color: "#64748b" },
  { key: "foot", label: "Where it can be seen from", color: "#22d3ee" },
  { key: "land", label: "Globe land dots", color: "#c9a84c" },
  { key: "night", label: "Night side of the globe", color: "#020617" },
  { key: "home", label: "Your place", color: "#fbbf24" },
  { key: "lit", label: "Sky dome: satellite in sunlight", color: "#f8fafc" },
  {
    key: "shade",
    label: "Sky dome: satellite in Earth's shadow",
    color: "#475569",
  },
  { key: "great", label: "Pass score: great", color: "#4ade80" },
  { key: "good", label: "Pass score: good", color: "#a3e635" },
  { key: "fair", label: "Pass score: fair", color: "#fbbf24" },
  { key: "poor", label: "Pass score: poor", color: "#f87171" },
] as const;
