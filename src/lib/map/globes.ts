/** Admin → Globes (docs/13 §5.3): which globe shows in each slot. app_config "globe_settings". */
export type GlobeChoice = {
  globe: "pulse" | "jet" | "map" | "merge" | "none";
  look: "dots" | "map" | "merge";
};
export const GLOBE_SLOTS: {
  id: string;
  label: string;
  def: GlobeChoice;
  /** The slot always shows this globe; only its look is chosen. */
  only?: GlobeChoice["globe"];
}[] = [
  {
    id: "radar-jet",
    label: "Radar & Model Runs · Jet Stream Globe tab",
    def: { globe: "jet", look: "map" },
    only: "jet",
  },
  {
    id: "weather-patterns",
    label: "Weather Patterns",
    def: { globe: "jet", look: "dots" },
  },
];
export const GLOBE_NAMES: Record<GlobeChoice["globe"], string> = {
  pulse: "Planet Pulse (live hazards)",
  jet: "Jet Stream (GFS winds)",
  map: "Map Globe",
  merge: "Merged (dots + map)",
  none: "No globe",
};
export const GLOBES_TAG = "globe-settings";
export const PULSE: { k: string; label: string; def: string }[] = [
  { k: "EQ", label: "Earthquake", def: "#ffb020" },
  { k: "WF", label: "Wildfire", def: "#ff3b30" },
  { k: "FL", label: "Flood", def: "#2f9bff" },
  { k: "DR", label: "Drought", def: "#c9935a" },
  { k: "ICE", label: "Sea & lake ice", def: "#a8f0ff" },
  { k: "TC", label: "Tropical cyclone", def: "#c27bff" },
  { k: "VO", label: "Volcano", def: "#ff4fa3" },
];
const G = new Set(["pulse", "jet", "map", "merge", "none"]);
const L = new Set(["dots", "map", "merge"]);
export function cleanGlobes(raw: unknown): Record<string, GlobeChoice> {
  const r = ((raw as { slots?: unknown })?.slots ?? {}) as Record<
    string,
    Partial<GlobeChoice>
  >;
  return Object.fromEntries(
    GLOBE_SLOTS.map((s) => {
      const v = r[s.id] ?? {};
      return [
        s.id,
        {
          globe: s.only ?? (G.has(String(v.globe)) ? v.globe! : s.def.globe),
          look: L.has(String(v.look)) ? v.look! : s.def.look,
        },
      ];
    }),
  );
}
