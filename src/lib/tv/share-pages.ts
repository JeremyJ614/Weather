/**
 * Screens with two designs to pick from (A, B), used by the Weather Center TV and Jay's Social
 * Corner (`/tv?scene=<id>&clean=1&o.look=<design>` draws one screen alone).
 */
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
  "trop-active": [
    {
      id: "cards",
      label: "A · Cards",
      hint: "Map with a card per storm: category, wind, pressure, movement",
    },
    {
      id: "board",
      label: "B · Board",
      hint: "Map with the strongest storm up close and the whole season's scale",
    },
  ],
  "trop-world": [
    {
      id: "cards",
      label: "A · Cards",
      hint: "Map with a card per storm: category, wind, pressure, movement",
    },
    {
      id: "board",
      label: "B · Board",
      hint: "Map with the strongest storm up close and the whole season's scale",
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
