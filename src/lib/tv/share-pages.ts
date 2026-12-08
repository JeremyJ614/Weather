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
  "place-timing": [
    {
      id: "window",
      label: "A · Window",
      hint: "The worst window large, each hazard's peak, the hour-by-hour bars and the days ahead",
    },
    {
      id: "graph",
      label: "B · 3D graph",
      hint: "The worst window with a swaying 3D graph of each hazard's chances by hour",
    },
  ],
  "place-rivers": [
    {
      id: "hydro",
      label: "A · Hydrograph",
      hint: "Stage now and its category, the last 3 days and the forecast against the flood stages, gauges near you",
    },
    {
      id: "d3",
      label: "B · 3D rivers",
      hint: "Stage now with a swaying 3D graph of the nearest gauges as a share of their flood stage",
    },
  ],
  "fall-map": [
    {
      id: "map",
      label: "A · Map",
      hint: "The map with a playback card: date, reports so far and the color front",
    },
    {
      id: "board",
      label: "B · Board",
      hint: "The map with a card that adds the weekly bars as the season fills in",
    },
  ],
  "fall-stats": [
    {
      id: "tiles",
      label: "A · Tiles",
      hint: "The season in six tiles, the weekly bars and where color showed first",
    },
    {
      id: "regions",
      label: "B · Regions",
      hint: "The color front by band, earliest states, species, mountains and lowlands",
    },
  ],
  "place-brief": [
    {
      id: "cards",
      label: "A · Cards",
      hint: "Hero temperature, the day in four parts and a tile per fact",
    },
    {
      id: "story",
      label: "B · Story",
      hint: "The day in a line each, with the hour-by-hour rain chart",
    },
  ],
  "place-air": [
    {
      id: "air",
      label: "A · Air",
      hint: "Air quality ring, what is in the air and the days ahead",
    },
    {
      id: "pollen",
      label: "B · Pollen",
      hint: "Pollen by type, the days ahead and the plants in bloom",
    },
  ],
  "place-mosquito": [
    {
      id: "dial",
      label: "A · Dial",
      hint: "Index ring, what drives it and the when-they-bite dial",
    },
    {
      id: "hours",
      label: "B · Hours",
      hint: "Index ring and the next 48 hours, best and worst time",
    },
  ],
  "place-astro": [
    {
      id: "tonight",
      label: "A · Tonight",
      hint: "The moon, sun times and the planets up tonight",
    },
    {
      id: "calendar",
      label: "B · Calendar",
      hint: "Moon phases, seasons and the next meteor showers",
    },
  ],
  "place-afd": [
    {
      id: "cards",
      label: "A · Cards",
      hint: "A card for each part: the big picture, today, the days ahead, what to watch",
    },
    {
      id: "reader",
      label: "B · Reader",
      hint: "The big picture large, the rest in cards beneath",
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
