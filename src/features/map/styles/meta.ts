import { STYLE_LABEL, type StyleId } from "./types";

/** Each basemap's name, a line on what it looks like, and whether 3D terrain is on by default. */
export const STYLE_META: Record<
  StyleId,
  { label: string; desc: string; terrain: boolean }
> = {
  "vip-gold": {
    label: STYLE_LABEL["vip-gold"],
    desc: "Elevation tint, mountain light and a gold coast glow",
    terrain: false,
  },
  "golden-slate": {
    label: STYLE_LABEL["golden-slate"],
    desc: "Warm dark slate, strongly sculpted relief, black water and a gold coast glow",
    terrain: false,
  },
  "data-glass": {
    label: STYLE_LABEL["data-glass"],
    desc: "Near black glass with hairline borders, so the weather data is the brightest thing on screen",
    terrain: false,
  },
  "satellite-3d": {
    label: STYLE_LABEL["satellite-3d"],
    desc: "Aerial imagery draped on 3D terrain",
    terrain: true,
  },
  "satellite-night": {
    label: STYLE_LABEL["satellite-night"],
    desc: "Satellite imagery dimmed to sit under weather data",
    terrain: false,
  },
  "dot-matrix": {
    label: STYLE_LABEL["dot-matrix"],
    desc: "An even grid of dots colored by elevation",
    terrain: false,
  },
  "night-lights": {
    label: STYLE_LABEL["night-lights"],
    desc: "NASA city lights glowing over a dark land",
    terrain: false,
  },
  goes: {
    label: STYLE_LABEL.goes,
    desc: "Live clouds from GOES-East, updated every 10 minutes",
    terrain: false,
  },
  "storm-gray": {
    label: STYLE_LABEL["storm-gray"],
    desc: "Neutral mid gray land with extra sharp 3D relief, so every data color glows on top",
    terrain: true,
  },
  titanium: {
    label: STYLE_LABEL.titanium,
    desc: "Brushed metal land and a sculpted sea floor in two-tone light, with glowing coasts, city embers and 3D buildings",
    terrain: true,
  },
  "true-earth": {
    label: STYLE_LABEL["true-earth"],
    desc: "Real satellite color on 3D terrain, with sharp US imagery up close",
    terrain: false,
  },
  "paper-relief": {
    label: STYLE_LABEL["paper-relief"],
    desc: "A warm paper map with clean relief, red roads, blue water and named peaks",
    terrain: false,
  },
  "golden-hour": {
    label: STYLE_LABEL["golden-hour"],
    desc: "Sunset light raking across 3D terrain under a glowing orange horizon",
    terrain: false,
  },
};
