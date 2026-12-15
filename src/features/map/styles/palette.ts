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
    id: "map-storm",
    label: "Map · Storm Glass",
    note: "Blue black land with glowing cyan rivers, ember roads and bright state lines.",
    entries: [
      e("map:storm:land", "Land and background", "#070c11"),
      e("map:storm:relief:0", "Elevation 0 ft", "#060a0e"),
      e("map:storm:relief:1", "Elevation 4,900 ft", "#0b141b"),
      e("map:storm:relief:2", "Elevation 8,200 ft", "#122029"),
      e("map:storm:relief:3", "Elevation 11,500 ft", "#1c303b"),
      e("map:storm:relief:4", "Elevation 14,100 ft", "#2a4552"),
      e("map:storm:light", "Mountain light, bright side", "#8fb7c9"),
      e("map:storm:light-mid", "Mountain light, middle", "#4b6b7a"),
      e("map:storm:light-low", "Mountain light, soft side", "#36505c"),
      e("map:storm:water", "Water and lakes", "#03070b"),
      e("map:storm:river-glow", "River glow", "#34d6ff"),
      e("map:storm:river", "River core", "#7fe6ff"),
      e("map:storm:road", "Highways", "#ff8a5c"),
      e("map:storm:state", "State lines", "#f4fbff"),
      e("map:storm:nation", "Country borders", "#ffffff"),
      e("map:storm:label", "Town names", "#e9f4f8"),
      e("map:storm:halo", "Town name outline", "#05090c"),
      e("map:storm:fog", "Horizon", "#ff6a3d"),
      e("map:storm:fog-high", "Upper sky", "#0a1622"),
      e("map:storm:space", "Space", "#0b1520"),
    ],
  },
  {
    id: "map-earth",
    label: "Map · True Earth",
    note: "Sentinel-2 satellite color on 3D terrain, with USGS imagery up close in the US.",
    entries: [
      e("map:earth:bg", "Background", "#0b1a2a"),
      e("map:earth:shadow", "Mountain shadow", "#000000"),
      e("map:earth:light", "Mountain light", "#ffffff"),
      e("map:earth:state", "State lines", "#ffffff"),
      e("map:earth:nation", "Country borders", "#ffffff"),
      e("map:earth:label", "Town names", "#ffffff"),
      e("map:earth:halo", "Town name outline", "#0d1b2a"),
      e("map:earth:fog", "Horizon", "#cfe6ff"),
      e("map:earth:fog-high", "Upper sky", "#3d7fd6"),
      e("map:earth:space", "Haze", "#dbe8f5"),
    ],
  },
  {
    id: "map-paper",
    label: "Map · Paper Relief",
    note: "A warm paper map: cream land, soft woods, clear blue water, brick red roads and named peaks.",
    entries: [
      e("map:paper:land", "Paper", "#f4eee2"),
      e("map:paper:relief:0", "Elevation 0 ft", "#eef0de"),
      e("map:paper:relief:1", "Elevation 1,600 ft", "#e9e6cf"),
      e("map:paper:relief:2", "Elevation 3,900 ft", "#e6dcc0"),
      e("map:paper:relief:3", "Elevation 6,600 ft", "#e3d3b8"),
      e("map:paper:relief:4", "Elevation 9,800 ft", "#efe9e0"),
      e("map:paper:relief:5", "Elevation 14,100 ft", "#ffffff"),
      e("map:paper:wood", "Woods", "#cfe0b8"),
      e("map:paper:shadow", "Relief shadow", "#5b5a6e"),
      e("map:paper:light", "Relief light", "#fffdf5"),
      e("map:paper:water", "Water and lakes", "#a9cde0"),
      e("map:paper:shore", "Shorelines", "#6aa3c2"),
      e("map:paper:river", "Rivers", "#7ab0cc"),
      e("map:paper:road", "Highways", "#c0563a"),
      e("map:paper:state", "State lines", "#8a7a6a"),
      e("map:paper:peak", "Peak names", "#5a4636"),
      e("map:paper:label", "Town names", "#2b2b33"),
      e("map:paper:halo", "Town name outline", "#f6f0e4"),
      e("map:paper:fog", "Horizon", "#f6efe2"),
      e("map:paper:fog-high", "Upper sky", "#cfe0ee"),
      e("map:paper:space", "Haze", "#f6efe2"),
    ],
  },
  {
    id: "map-blue",
    label: "Map · Blueprint",
    note: "Blue drafting paper, white linework and translucent 3D buildings.",
    entries: [
      e("map:blue:land", "Paper", "#0b3a7a"),
      e("map:blue:water", "Water", "#082c5e"),
      e("map:blue:edge", "Shorelines", "#cfe3ff"),
      e("map:blue:park", "Park outlines", "#8fb8ff"),
      e("map:blue:road", "Streets", "#bcd6ff"),
      e("map:blue:building", "Buildings", "#1b5aae"),
      e("map:blue:outline", "Building outlines", "#e8f1ff"),
      e("map:blue:state", "State lines", "#e8f1ff"),
      e("map:blue:label", "Names", "#ffffff"),
      e("map:blue:halo", "Name outline", "#0b3a7a"),
      e("map:blue:fog", "Horizon", "#0f4a99"),
      e("map:blue:fog-high", "Upper sky", "#072a5a"),
      e("map:blue:space", "Space", "#061f45"),
    ],
  },
  {
    id: "map-golden",
    label: "Map · Golden Hour",
    note: "Sunset light across 3D terrain: bronze to gold ground, purple shadows and a glowing horizon.",
    entries: [
      e("map:golden:land", "Land and background", "#3a2a22"),
      e("map:golden:relief:0", "Elevation 0 ft", "#3b4a2c"),
      e("map:golden:relief:1", "Elevation 3,900 ft", "#5a5a34"),
      e("map:golden:relief:2", "Elevation 5,900 ft", "#8a6a44"),
      e("map:golden:relief:3", "Elevation 7,900 ft", "#b88a5a"),
      e("map:golden:relief:4", "Elevation 9,800 ft", "#e8c08a"),
      e("map:golden:relief:5", "Elevation 12,500 ft", "#fff0d6"),
      e("map:golden:wood", "Woods", "#2e3f22"),
      e("map:golden:shadow", "Shadow side", "#1a0e14"),
      e("map:golden:light", "Sunlit side", "#ffcf8a"),
      e("map:golden:water", "Water and lakes", "#2a4660"),
      e("map:golden:river", "Rivers", "#ffc37a"),
      e("map:golden:state", "State lines", "#ffd9a8"),
      e("map:golden:label", "Town names", "#fff4e0"),
      e("map:golden:halo", "Town name outline", "#3a1f12"),
      e("map:golden:sun", "Sunlight on 3D", "#ffd6a0"),
      e("map:golden:fog", "Horizon", "#ffb36b"),
      e("map:golden:fog-high", "Upper sky", "#2b3d6b"),
      e("map:golden:space", "Haze", "#f2a65e"),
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
