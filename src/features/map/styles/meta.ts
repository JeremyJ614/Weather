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
  classic: {
    label: STYLE_LABEL.classic,
    desc: "The plain dark map",
    terrain: false,
  },
};
