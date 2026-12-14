import { pick, type Colors } from "@/lib/colors/pick";

/**
 * The basemap colors (Fix list #43). Every one is editable in Admin → Map & data colors; the
 * keys are stable. Alphas stay in code (an admin edits the hue, not the transparency).
 */
export type MapEntry = { key: string; label: string; def: string };
export type MapGroup = {
  id: string;
  label: string;
  note: string;
  entries: MapEntry[];
};

/** Elevation (meters) of each VIP Gold tint stop. */
export const HYPSO_M = [-50, 150, 500, 1000, 1600, 2300, 2900, 3400, 3900];
const HYPSO_C = [
  "#0c0e1a",
  "#10142a",
  "#161d3a",
  "#20294c",
  "#313d66",
  "#56648c",
  "#97a3c2",
  "#d8deef",
  "#ffffff",
];
const ft = (m: number) => `${Math.round((m * 3.281) / 10) * 10} ft`;

/** Dot Matrix: elevation (meters) of each dot color stop. */
export const DOT_M = [0, 400, 1200, 2000, 2800, 3600];
const DOT_C = [
  "#34364c",
  "#4a4c6c",
  "#77739f",
  "#a89ad8",
  "#c3b5ff",
  "#ffffff",
];

const e = (key: string, label: string, def: string): MapEntry => ({
  key,
  label,
  def,
});

export const MAP_GROUPS: MapGroup[] = [
  {
    id: "map-vip",
    label: "Map · VIP Gold",
    note: "The default map: elevation tint, gold coast glow, borders and labels.",
    entries: [
      e("map:vip:land", "Land (lowest)", HYPSO_C[0]),
      ...HYPSO_M.map((m, i) =>
        e(`map:vip:hypso:${i}`, `Elevation ${ft(m)}`, HYPSO_C[i]),
      ),
      e("map:vip:highlight", "Mountain highlight", "#ffecc8"),
      e("map:vip:water", "Water", "#04050b"),
      e("map:vip:mask", "Other countries", "#04050a"),
      e("map:vip:accent", "Coast glow, coast and counties", "#d9b76f"),
      e("map:vip:state", "State lines", "#cdbf9a"),
      e("map:vip:nation", "Country borders", "#f1e5c8"),
      e("map:vip:label", "Town names", "#f1e5c8"),
      e("map:vip:halo", "Town name outline", "#07080e"),
      e("map:vip:fog", "Horizon", "#0b0c14"),
      e("map:vip:fog-high", "Upper sky", "#1b1e33"),
      e("map:vip:space", "Space", "#02030a"),
    ],
  },
  {
    id: "map-slate",
    label: "Map · Golden Slate",
    note: "Warm dark slate with sculpted relief, black water, cream state lines and a gold coast glow.",
    entries: [
      e("map:slate:land", "Land", "#201e1b"),
      e("map:slate:shade", "Relief shade side", "#2a2620"),
      e("map:slate:highlight", "Mountain highlight", "#ffe2aa"),
      e("map:slate:glow", "Soft southern light", "#ffc88c"),
      e("map:slate:water", "Water and lakes", "#020203"),
      e("map:slate:mask", "Other countries", "#060504"),
      e("map:slate:accent", "Coast glow, coast and counties", "#daa520"),
      e("map:slate:state", "State lines", "#cdbf9a"),
      e("map:slate:nation", "Country borders", "#e4d3a6"),
      e("map:slate:label", "Town names", "#f1e5c8"),
      e("map:slate:halo", "Town name outline", "#0b0a08"),
      e("map:slate:fog", "Horizon", "#0d0b09"),
      e("map:slate:fog-high", "Upper sky", "#1d1a14"),
      e("map:slate:space", "Space", "#030302"),
    ],
  },
  {
    id: "map-glass",
    label: "Map · Data Glass",
    note: "Near black glass: hairline state lines with a soft halo, a whisper of terrain and only the labels you need, so radar, tracks and warnings are the brightest things on screen.",
    entries: [
      e("map:glass:land", "Land", "#0c1118"),
      e("map:glass:relief", "Terrain light", "#9fb4d1"),
      e("map:glass:water", "Water and lakes", "#05080c"),
      e("map:glass:mask", "Other countries", "#080b10"),
      e("map:glass:accent", "Coast hairline and glow", "#8fa3bf"),
      e("map:glass:state", "State lines", "#8496b2"),
      e("map:glass:nation", "Country borders", "#c4d0e2"),
      e("map:glass:road", "Roads (zoomed in)", "#53627a"),
      e("map:glass:region", "State names", "#6f7f98"),
      e("map:glass:label", "Town names", "#d5ddea"),
      e("map:glass:halo", "Town name outline", "#05080c"),
      e("map:glass:fog", "Horizon", "#0a0f16"),
      e("map:glass:fog-high", "Upper sky", "#141c28"),
      e("map:glass:space", "Space", "#020306"),
    ],
  },
  {
    id: "map-sat",
    label: "Map · Satellite",
    note: "Satellite 3D and its night tint: borders, glow and labels drawn over the imagery.",
    entries: [
      e("map:sat:accent", "Coast glow", "#d9b76f"),
      e("map:sat:state", "State lines", "#fff0d2"),
      e("map:sat:label", "Town names", "#f1e5c8"),
      e("map:sat:halo", "Town name outline", "#07080e"),
    ],
  },
  {
    id: "map-dots",
    label: "Map · Dot Matrix",
    note: "An even grid of dots colored by elevation.",
    entries: [
      e("map:dots:bg", "Background and water", "#11121a"),
      e("map:dots:land", "Other countries", "#14151e"),
      ...DOT_M.map((m, i) =>
        e(`map:dots:dot:${i}`, `Dots at ${ft(m)}`, DOT_C[i]),
      ),
      e("map:dots:accent", "Coast rim and glow", "#c3b5ff"),
      e("map:dots:state", "State lines", "#ffffff"),
      e("map:dots:label", "Town names and dots", "#ffffff"),
    ],
  },
  {
    id: "map-lights",
    label: "Map · Night Lights",
    note: "NASA Black Marble city lights, tinted.",
    entries: [
      e("map:lights:bg", "Background and water", "#07070c"),
      e("map:lights:land", "Land", "#121220"),
      e("map:lights:accent", "City lights, coast rim and glow", "#cbbcff"),
      e("map:lights:core", "Brightest city cores", "#ffffff"),
      e("map:lights:state", "State lines", "#ffffff"),
      e("map:lights:label", "Town names and dots", "#ffffff"),
    ],
  },
  {
    id: "map-goes",
    label: "Map · GOES-19 satellite",
    note: "Live GOES-East imagery from NASA GIBS; 'Readable' dims it under data.",
    entries: [
      e("map:goes:bg", "Background", "#020305"),
      e("map:goes:casing", "Outline under data lines", "#000000"),
      e("map:goes:accent", "Coast glow", "#d9b76f"),
      e("map:goes:state", "State lines", "#fff0d2"),
      e("map:goes:label", "Town names", "#f1e5c8"),
    ],
  },
];

const DEFS = new Map(
  MAP_GROUPS.flatMap((g) => g.entries.map((x) => [x.key, x.def])),
);

/** A color by key, with the admin override and (when the style follows it) the theme accent. */
export function mapColor(
  colors: Colors | undefined,
  key: string,
  accent?: string,
): string {
  if (accent && /:accent$/.test(key)) return accent;
  return pick(colors, key, DEFS.get(key) ?? "#ff00ff");
}

/** `#rrggbb` + alpha → `rgba(...)`. */
export function rgba(hex: string, a: number): string {
  const h = hex.replace("#", "");
  const n = (i: number) => parseInt(h.slice(i, i + 2), 16) || 0;
  return `rgba(${n(0)},${n(2)},${n(4)},${a})`;
}
