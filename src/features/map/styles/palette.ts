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
    id: "map-gray",
    label: "Map · Storm Gray",
    note: "Gunmetal gray (#353e43, a shade lighter) made for weather data: sharp 3D relief, darker water, white borders with a soft glow, every road and town.",
    entries: [
      e("map:gray:land", "Land and background", "#363f44"),
      e("map:gray:relief:0", "Elevation 0 ft", "#343d42"),
      e("map:gray:relief:1", "Elevation 2,000 ft", "#3a4348"),
      e("map:gray:relief:2", "Elevation 4,900 ft", "#414a4f"),
      e("map:gray:relief:3", "Elevation 8,200 ft", "#4d555b"),
      e("map:gray:relief:4", "Elevation 13,100 ft", "#626b71"),
      e("map:gray:shadow", "Relief shadow", "#101416"),
      e("map:gray:light", "Relief light", "#a8b1b6"),
      e("map:gray:water", "Water and lakes", "#171c1e"),
      e("map:gray:shore", "Coast line and glow", "#b4c1c9"),
      e("map:gray:river", "Rivers", "#1e2327"),
      e("map:gray:road", "Roads", "#e3e6ec"),
      e("map:gray:state", "State lines", "#ffffff"),
      e("map:gray:nation", "Country borders", "#ffffff"),
      e("map:gray:label", "Town names", "#ffffff"),
      e("map:gray:halo", "Town name outline", "#12171a"),
      e("map:gray:fog", "Horizon", "#4a545b"),
      e("map:gray:fog-high", "Upper sky", "#202629"),
      e("map:gray:space", "Haze", "#283034"),
    ],
  },
  {
    id: "map-titan",
    label: "Map · Titanium",
    note: "Brushed titanium land and a sculpted sea floor, lit warm from the west and cool from the east, with glowing coasts, city embers and 3D buildings.",
    entries: [
      e("map:titan:land", "Land and background", "#2c3446"),
      e("map:titan:deep:0", "Sea floor, deepest", "#0b101c"),
      e("map:titan:deep:1", "Sea floor, middle", "#162033"),
      e("map:titan:deep:2", "Sea floor, shelf", "#26344d"),
      e("map:titan:relief:0", "Elevation 0 ft", "#2b3445"),
      e("map:titan:relief:1", "Elevation 2,300 ft", "#353e50"),
      e("map:titan:relief:2", "Elevation 5,200 ft", "#475060"),
      e("map:titan:relief:3", "Elevation 8,500 ft", "#616978"),
      e("map:titan:relief:4", "Elevation 13,100 ft", "#969ca9"),
      e("map:titan:shadow", "Relief shadow", "#090d18"),
      e("map:titan:sun", "Warm light from the west", "#ffd09a"),
      e("map:titan:rim", "Cool light from the east", "#7fabff"),
      e("map:titan:water", "Water tint", "#0f1628"),
      e("map:titan:coast", "Coast line and glow", "#9cc4ff"),
      e("map:titan:river", "Rivers", "#8db6f2"),
      e("map:titan:ember", "City embers", "#ffc98a"),
      e("map:titan:road", "Roads", "#ffe2b8"),
      e("map:titan:building", "3D buildings", "#656c78"),
      e("map:titan:state", "State lines", "#f3f7ff"),
      e("map:titan:nation", "Country borders", "#ffffff"),
      e("map:titan:label", "Town names", "#ffffff"),
      e("map:titan:halo", "Town name outline", "#0e131c"),
      e("map:titan:fog", "Horizon", "#917258"),
      e("map:titan:fog-high", "Upper sky", "#162037"),
      e("map:titan:space", "Haze", "#242c3d"),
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
