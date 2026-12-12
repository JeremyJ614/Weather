import { STATE_BOUNDS } from "./stateBounds";

/**
 * The areas a video can spotlight (Jay's Social Corner): one state, several states, or a named
 * region. Pure and shared by the server (`/api/maps/area`) and the screens.
 */
export const STATE_NAME: Record<string, string> = {
  AL: "Alabama",
  AK: "Alaska",
  AZ: "Arizona",
  AR: "Arkansas",
  CA: "California",
  CO: "Colorado",
  CT: "Connecticut",
  DE: "Delaware",
  DC: "Washington, D.C.",
  FL: "Florida",
  GA: "Georgia",
  HI: "Hawaii",
  ID: "Idaho",
  IL: "Illinois",
  IN: "Indiana",
  IA: "Iowa",
  KS: "Kansas",
  KY: "Kentucky",
  LA: "Louisiana",
  ME: "Maine",
  MD: "Maryland",
  MA: "Massachusetts",
  MI: "Michigan",
  MN: "Minnesota",
  MS: "Mississippi",
  MO: "Missouri",
  MT: "Montana",
  NE: "Nebraska",
  NV: "Nevada",
  NH: "New Hampshire",
  NJ: "New Jersey",
  NM: "New Mexico",
  NY: "New York",
  NC: "North Carolina",
  ND: "North Dakota",
  OH: "Ohio",
  OK: "Oklahoma",
  OR: "Oregon",
  PA: "Pennsylvania",
  RI: "Rhode Island",
  SC: "South Carolina",
  SD: "South Dakota",
  TN: "Tennessee",
  TX: "Texas",
  UT: "Utah",
  VT: "Vermont",
  VA: "Virginia",
  WA: "Washington",
  WV: "West Virginia",
  WI: "Wisconsin",
  WY: "Wyoming",
};

/** Census state codes (the map service filters on these). */
export const STATE_FIPS: Record<string, string> = {
  AL: "01",
  AK: "02",
  AZ: "04",
  AR: "05",
  CA: "06",
  CO: "08",
  CT: "09",
  DE: "10",
  DC: "11",
  FL: "12",
  GA: "13",
  HI: "15",
  ID: "16",
  IL: "17",
  IN: "18",
  IA: "19",
  KS: "20",
  KY: "21",
  LA: "22",
  ME: "23",
  MD: "24",
  MA: "25",
  MI: "26",
  MN: "27",
  MS: "28",
  MO: "29",
  MT: "30",
  NE: "31",
  NV: "32",
  NH: "33",
  NJ: "34",
  NM: "35",
  NY: "36",
  NC: "37",
  ND: "38",
  OH: "39",
  OK: "40",
  OR: "41",
  PA: "42",
  RI: "44",
  SC: "45",
  SD: "46",
  TN: "47",
  TX: "48",
  UT: "49",
  VT: "50",
  VA: "51",
  WA: "53",
  WV: "54",
  WI: "55",
  WY: "56",
};

/** Named regions, the way a forecaster says them. */
export const REGIONS: { id: string; name: string; states: string[] }[] = [
  {
    id: "northeast",
    name: "the Northeast",
    states: ["ME", "NH", "VT", "MA", "RI", "CT", "NY", "NJ", "PA"],
  },
  {
    id: "newengland",
    name: "New England",
    states: ["ME", "NH", "VT", "MA", "RI", "CT"],
  },
  {
    id: "midatlantic",
    name: "the Mid-Atlantic",
    states: ["NY", "NJ", "PA", "DE", "MD", "DC", "VA", "WV"],
  },
  {
    id: "southeast",
    name: "the Southeast",
    states: ["VA", "NC", "SC", "GA", "FL", "AL", "MS", "TN"],
  },
  {
    id: "gulfcoast",
    name: "the Gulf Coast",
    states: ["TX", "LA", "MS", "AL", "FL"],
  },
  {
    id: "ohiovalley",
    name: "the Ohio Valley",
    states: ["OH", "IN", "KY", "WV", "IL"],
  },
  {
    id: "greatlakes",
    name: "the Great Lakes",
    states: ["MN", "WI", "MI", "IL", "IN", "OH", "PA", "NY"],
  },
  {
    id: "midwest",
    name: "the Midwest",
    states: [
      "OH",
      "IN",
      "IL",
      "MI",
      "WI",
      "MN",
      "IA",
      "MO",
      "ND",
      "SD",
      "NE",
      "KS",
    ],
  },
  {
    id: "plains",
    name: "the Plains",
    states: ["ND", "SD", "NE", "KS", "OK", "TX"],
  },
  {
    id: "tornadoalley",
    name: "Tornado Alley",
    states: ["TX", "OK", "KS", "NE", "SD", "IA", "MO"],
  },
  {
    id: "dixiealley",
    name: "Dixie Alley",
    states: ["AR", "LA", "MS", "AL", "TN", "GA"],
  },
  {
    id: "southwest",
    name: "the Southwest",
    states: ["AZ", "NM", "NV", "UT", "CO"],
  },
  {
    id: "mountainwest",
    name: "the Mountain West",
    states: ["MT", "ID", "WY", "CO", "UT", "NV"],
  },
  {
    id: "pacificnw",
    name: "the Pacific Northwest",
    states: ["WA", "OR", "ID"],
  },
  { id: "westcoast", name: "the West Coast", states: ["CA", "OR", "WA"] },
];

const BOUNDS: Record<string, [number, number, number, number]> = {
  ...STATE_BOUNDS,
  DC: [-77.12, 38.79, -76.91, 38.99],
};

/**
 * What the owner typed or picked ("OH", "OH,PA,WV", "ohio", "midwest") as state codes, in
 * order, no repeats; the lower 48 plus D.C. only (the model maps cover those). Empty = none.
 */
export function parseArea(raw: string | null | undefined): string[] {
  const out: string[] = [];
  const add = (c: string) => {
    if (STATE_NAME[c] && c !== "AK" && c !== "HI" && !out.includes(c))
      out.push(c);
  };
  for (const part of String(raw ?? "")
    .split(/[,;|]+/)
    .map((p) =>
      p
        .trim()
        .toLowerCase()
        .replace(/[\s_-]+/g, ""),
    )
    .filter(Boolean)) {
    const reg = REGIONS.find((r) => r.id === part);
    if (reg) reg.states.forEach(add);
    else if (part.length === 2) add(part.toUpperCase());
    else {
      const hit = Object.entries(STATE_NAME).find(
        ([, n]) => n.toLowerCase().replace(/[\s.,-]+/g, "") === part,
      );
      if (hit) add(hit[0]);
    }
  }
  return out.slice(0, 16);
}

/** "Ohio", "the Midwest", "Ohio and Pennsylvania", "OH, PA, WV, KY" or "7 states". */
export function areaName(codes: string[]): string {
  if (!codes.length) return "the lower 48";
  if (codes.length === 1) return STATE_NAME[codes[0]];
  const same = (a: string[], b: string[]) =>
    a.length === b.length && a.every((c) => b.includes(c));
  const reg = REGIONS.find((r) => same(r.states, codes));
  if (reg) return reg.name;
  if (codes.length === 2)
    return `${STATE_NAME[codes[0]]} and ${STATE_NAME[codes[1]]}`;
  return codes.length <= 4 ? codes.join(", ") : `${codes.length} states`;
}

/** [west, south, east, north] around the areas. */
export function areaBounds(
  codes: string[],
): [number, number, number, number] | null {
  const b = codes.map((c) => BOUNDS[c]).filter(Boolean);
  if (!b.length) return null;
  return [
    Math.min(...b.map((x) => x[0])),
    Math.min(...b.map((x) => x[1])),
    Math.max(...b.map((x) => x[2])),
    Math.max(...b.map((x) => x[3])),
  ];
}

/** The lower 48 and D.C., for a video over the whole country. */
export const CONUS: string[] = Object.keys(STATE_NAME).filter(
  (c) =>
    STATE_FIPS[c] && !["AK", "HI", "PR", "VI", "GU", "AS", "MP"].includes(c),
);

/** The same box with `k` of its size added on each side (room for the title and cards). */
export function padBox(
  b: [number, number, number, number],
  k = 0.08,
): [number, number, number, number] {
  const dx = (b[2] - b[0]) * k;
  const dy = (b[3] - b[1]) * k;
  return [b[0] - dx, b[1] - dy, b[2] + dx, b[3] + dy];
}

/** The choices for a screen's "Area" option: every state, then each region. */
export const AREA_CHOICES: [string, string][] = [
  ...REGIONS.map((r): [string, string] => [
    r.id,
    r.name.replace(/^the /, "").replace(/^./, (c) => c.toUpperCase()),
  ]),
  ...Object.entries(STATE_NAME)
    .filter(([c]) => c !== "AK" && c !== "HI")
    .map(([c, n]): [string, string] => [c, n]),
];

const TZ = {
  ET: "America/New_York",
  CT: "America/Chicago",
  MT: "America/Denver",
  AZ: "America/Phoenix",
  PT: "America/Los_Angeles",
} as const;
const STATE_ZONE: Record<string, keyof typeof TZ> = {
  ...Object.fromEntries(
    "CT DE DC FL GA IN KY ME MD MA MI NH NJ NY NC OH PA RI SC VT VA WV"
      .split(" ")
      .map((c) => [c, "ET"]),
  ),
  ...Object.fromEntries(
    "AL AR IL IA KS LA MN MS MO NE ND OK SD TN TX WI"
      .split(" ")
      .map((c) => [c, "CT"]),
  ),
  ...Object.fromEntries("CO ID MT NM UT WY".split(" ").map((c) => [c, "MT"])),
  AZ: "AZ",
  ...Object.fromEntries("CA NV OR WA".split(" ").map((c) => [c, "PT"])),
};

/** The time zone a video's clock reads in: the one most of the area's states keep (first named on a tie). */
export function areaZone(codes: string[]): string {
  const n = new Map<string, number>();
  for (const c of codes) {
    const z = STATE_ZONE[c] ?? "ET";
    n.set(z, (n.get(z) ?? 0) + 1);
  }
  let best: string = "ET";
  let max = 0;
  for (const [z, k] of n)
    if (k > max) {
      best = z;
      max = k;
    }
  return TZ[best as keyof typeof TZ];
}
