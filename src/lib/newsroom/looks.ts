import { pick, type Colors } from "@/lib/colors/pick";

/**
 * The Newsroom's three graphics packages (upgrade 9.1). Every color is editable in Admin → Map &
 * data colors → Newsroom; a package is only a set of colors, so changing one changes every board.
 */
type Parts = Record<(typeof PARTS)[number][0], string>;
export const PARTS = [
  ["deep", "Deep water"],
  ["shelf", "Water by the coast"],
  ["low", "Low land"],
  ["hills", "Hills"],
  ["high", "High ground"],
  ["peaks", "Mountain tops"],
  ["shore", "Coast glow"],
  ["line", "Borders"],
  ["road", "Highways"],
  ["haze", "Far haze"],
  ["lights", "City lights"],
  ["ink", "Words"],
  ["soft", "Quiet words"],
  ["glass", "Glass panels"],
  ["accent", "Accent"],
  ["second", "Second accent"],
  ["hot", "Warm"],
  ["cold", "Cold"],
] as const;
export const LOOKS = [
  {
    id: "storm",
    name: "Storm Glass",
    note: "Midnight blue, lightning gold",
    c: {
      deep: "#020711",
      shelf: "#0b2a45",
      low: "#17333d",
      hills: "#255049",
      high: "#52766a",
      peaks: "#d5e2dd",
      shore: "#3fb6ee",
      line: "#eef6ff",
      road: "#ffb84d",
      haze: "#081425",
      lights: "#ffc46b",
      ink: "#f6faff",
      soft: "#a9bfd8",
      glass: "#07121f",
      accent: "#ffd23f",
      second: "#38c6ff",
      hot: "#ff6f3c",
      cold: "#58b2ff",
    },
  },
  {
    id: "titanium",
    name: "Titanium",
    note: "Graphite and ember",
    c: {
      deep: "#07090c",
      shelf: "#1a222a",
      low: "#2f353b",
      hills: "#454c53",
      high: "#6f777e",
      peaks: "#e6e9eb",
      shore: "#9fb6c9",
      line: "#ffffff",
      road: "#e0a94e",
      haze: "#12161b",
      lights: "#ffd08a",
      ink: "#fafbfc",
      soft: "#b7c0c9",
      glass: "#0c0f13",
      accent: "#ff7d33",
      second: "#cfd8e0",
      hot: "#ff6a3a",
      cold: "#78b8ee",
    },
  },
  {
    id: "daybreak",
    name: "Daybreak",
    note: "Natural land, morning light",
    c: {
      deep: "#082540",
      shelf: "#1a5f88",
      low: "#3c5a35",
      hills: "#6e7546",
      high: "#a08f66",
      peaks: "#f4eee2",
      shore: "#8adcf5",
      line: "#ffffff",
      road: "#ffd98a",
      haze: "#1a3049",
      lights: "#ffd79a",
      ink: "#ffffff",
      soft: "#c9d8e6",
      glass: "#0e1b2c",
      accent: "#ffb52e",
      second: "#ff8a5c",
      hot: "#ff7a45",
      cold: "#6cc0ff",
    },
  },
] as const satisfies readonly {
  id: string;
  name: string;
  note: string;
  c: Parts;
}[];
export type LookId = (typeof LOOKS)[number]["id"];
export type Look = Parts & {
  id: LookId;
  land: [string, string, string, string, string, string];
};

const made = new Map<string, Look>();
/** A package with the owner's own colors in it. The same answer every time, so nothing redraws. */
export function lookOf(id: string, colors?: Colors): Look {
  const l = LOOKS.find((x) => x.id === id) ?? LOOKS[0];
  const parts = Object.fromEntries(
    PARTS.map(([k]) => [k, pick(colors, `newsroom:${l.id}:${k}`, l.c[k])]),
  ) as Parts;
  const key = l.id + Object.values(parts).join("");
  const have = made.get(key);
  if (have) return have;
  const look: Look = {
    ...parts,
    id: l.id,
    land: [
      parts.deep,
      parts.shelf,
      parts.low,
      parts.hills,
      parts.high,
      parts.peaks,
    ],
  };
  made.set(key, look);
  return look;
}
