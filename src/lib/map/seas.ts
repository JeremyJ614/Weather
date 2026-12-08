/**
 * The stretches of ocean a wave video can show (Jay's Social Corner): a name, the box
 * [west, south, east, north] in degrees (west is negative) and the time zone its clock reads in.
 * Pure, shared by `/api/maps/waves` and the screen.
 */
export type Sea = {
  id: string;
  name: string;
  box: [number, number, number, number];
  tz: string;
};

export const SEAS: Sea[] = [
  {
    id: "westcoast",
    name: "West Coast",
    box: [-142, 28, -114, 52],
    tz: "America/Los_Angeles",
  },
  {
    id: "northpacific",
    name: "North Pacific",
    box: [-180, 24, -118, 62],
    tz: "America/Los_Angeles",
  },
  {
    id: "gulfofalaska",
    name: "Gulf of Alaska",
    box: [-170, 48, -122, 64],
    tz: "America/Anchorage",
  },
  {
    id: "hawaii",
    name: "Hawaii",
    box: [-165, 12, -145, 28],
    tz: "Pacific/Honolulu",
  },
  {
    id: "gulf",
    name: "Gulf of Mexico",
    box: [-99, 18, -80, 31],
    tz: "America/Chicago",
  },
  {
    id: "eastcoast",
    name: "East Coast",
    box: [-82, 25, -58, 46],
    tz: "America/New_York",
  },
  {
    id: "newengland",
    name: "New England and the Maritimes",
    box: [-76, 38, -55, 50],
    tz: "America/New_York",
  },
  {
    id: "northatlantic",
    name: "North Atlantic",
    box: [-82, 28, -30, 62],
    tz: "America/New_York",
  },
  {
    id: "caribbean",
    name: "Caribbean",
    box: [-90, 9, -58, 24],
    tz: "America/Puerto_Rico",
  },
];

export const SEA_CHOICES: [string, string][] = SEAS.map((s) => [s.id, s.name]);

/** "w,s,e,n" as a box the wave model covers (up to 100° across, 70° tall, not over the date line); null otherwise. */
export function parseBox(
  raw: string | null | undefined,
): [number, number, number, number] | null {
  const p = String(raw ?? "")
    .split(",")
    .map((x) => Number(x.trim()));
  if (p.length !== 4 || p.some((x) => !Number.isFinite(x))) return null;
  const [w, s, e, n] = p;
  if (
    w < -180 ||
    e > 180 ||
    s < -77 ||
    n > 77 ||
    e - w < 4 ||
    n - s < 4 ||
    e - w > 100 ||
    n - s > 70
  )
    return null;
  return [w, s, e, n];
}

/** The clock a box reads in, by where its middle sits (for a box the owner typed). */
export function zoneOfBox(b: [number, number, number, number]): string {
  const lon = (b[0] + b[2]) / 2;
  const lat = (b[1] + b[3]) / 2;
  if (lon < -140 && lat < 24) return "Pacific/Honolulu";
  if (lon < -140) return "America/Anchorage";
  if (lon < -114) return "America/Los_Angeles";
  if (lon < -101) return "America/Denver";
  if (lon < -85) return "America/Chicago";
  return "America/New_York";
}

/** Wave height colors: where each color starts (meters), its default hex. The owner edits them in Map & data colors. */
export const WAVE_RAMP: [number, string][] = [
  [0, "#16254f"],
  [0.5, "#1d4e9f"],
  [1, "#2a7fd4"],
  [2, "#27b6d6"],
  [3, "#25c9a0"],
  [4, "#4ccf5b"],
  [5, "#a8d93c"],
  [6, "#f2d83a"],
  [8, "#f59b2d"],
  [10, "#ec5a2a"],
  [12, "#d62a5c"],
  [15, "#b43adb"],
];

export const M_TO_FT = 3.28084;
