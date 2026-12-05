/**
 * Share pages (Fix list #44 B1): the screens the owner shares on their own, drawn as on Weather
 * Center TV but clean (`/tv?scene=<id>&clean=1`): the title and legend, no tickers or widgets.
 */
export type ShareGroup = { label: string; ids: string[] };

const spcDay = (d: 1 | 2) =>
  ["cat", "torn", "torn-i", "hail", "hail-i", "wind", "wind-i"].map(
    (h) => `spc-d${d}-${h}`,
  );

export const SHARE_GROUPS: ShareGroup[] = [
  { label: "Globes", ids: ["globe-jet", "globe-pulse", "earth-watch"] },
  {
    label: "Warnings & discussions",
    ids: ["warnings", "warn-reports", "mds"],
  },
  {
    label: "SPC outlooks",
    ids: [...spcDay(1), ...spcDay(2), "spc-d3-cat"],
  },
  {
    label: "SPC probability",
    ids: [1, 2, 3, 4, 5, 6, 7, 8].map((d) => `prob-d${d}`),
  },
  {
    label: "Climate Prediction Center",
    ids: [
      "610t",
      "610p",
      "814t",
      "814p",
      "mt",
      "mp",
      "st",
      "sp",
      "dm",
      "ds",
    ].map((p) => `cpc-${p}`),
  },
  { label: "Flood risk", ids: [1, 2, 3, 4, 5].map((d) => `ero-d${d}`) },
  { label: "Storm chasing", ids: ["chase", "sounding-risk"] },
  { label: "Tornado history", ids: ["tracks-warn"] },
  { label: "Satellite", ids: ["sat-ir", "sat-geocolor"] },
  {
    label: "Recaps & season",
    ids: [
      "patterns-yesterday",
      "patterns-week",
      "patterns-month",
      "patterns-year",
      "season",
    ],
  },
  {
    label: "Sun, sky & daylight",
    ids: ["engine-sunset", "daylight", "sky-stars", "sky-aurora", "sky-both"],
  },
  { label: "Power & winter", ids: ["outages", "winter-ground"] },
  { label: "Climate extremes", ids: ["extremes"] },
  {
    label: "Weather engines",
    ids: [
      "stp",
      "scp",
      "llj",
      "rainbow",
      "deer-d0",
      "deer-d1",
      "fish-d0",
      "dcp",
      "ltg",
      "nst",
      "bound",
      "blizz",
      "first",
      "rwrap",
      "tctor",
      "pyro",
    ].map((k) => `engine-${k}`),
  },
];

/** Screens with two designs to pick from (A, B). */
/** The owner's picks (Fix list #44 B1, 2026-12-05): used until a design is saved in admin. */
export const DEFAULT_LOOK: Record<string, string> = {
  "warn-reports": "board",
  mds: "map",
};

export const LOOKS: Record<
  string,
  { id: string; label: string; hint: string }[]
> = {
  "warn-reports": [
    {
      id: "map",
      label: "A · Map",
      hint: "Full map, warnings and report dots, legend card",
    },
    {
      id: "board",
      label: "B · Board",
      hint: "Map plus a live board of the newest reports",
    },
  ],
  mds: [
    {
      id: "map",
      label: "A · Map",
      hint: "Numbered outlines and a legend with watch chances",
    },
    {
      id: "cards",
      label: "B · Cards",
      hint: "Map plus a card per discussion with its summary",
    },
  ],
};

/** The address of a share page. */
export function shareUrl(
  base: string,
  id: string,
  o: { fit?: string; embed?: boolean; opt?: Record<string, string | number> },
) {
  const q = new URLSearchParams({ scene: id, clean: "1" });
  if (o.fit) q.set("fit", o.fit);
  if (o.embed) q.set("embed", "1");
  for (const [k, v] of Object.entries(o.opt ?? {})) q.set(`o.${k}`, String(v));
  return `${base}/tv?${q.toString()}`;
}
