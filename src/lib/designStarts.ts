/**
 * The look each design begins with (Admin → Designs lists them all: src/lib/designs.ts). On its
 * own because every page carries it, and none of them needs the names and notes.
 */
export const STARTS = {
  badges: "globes",
  "badge-news": "show",
  "badge-wall": "shelves",
  engines: "buttons",
  "radar-picker": "sheet",
  "storm-tracker": "on",
  "radar-loop": "smooth",
  "radar-lens": "on",
  "map-key": "live",
  "radar-tools": "off",
  "time-machine": "on",
  "map-share": "broadcast",
  "weather-icons": "ink",
  "real-sky": "on",
  "lit-edges": "on",
  "home-top": "clock",
  "story-pages": "dealt",
  "storm-legends": "ghost",
  "date-wheels": "on",
  "select-wheel": "on",
  "storm-dial": "on",
  "wind-table": "on",
  "ridge-week": "on",
  "isobar-field": "on",
  "page-newsroom": "admins",
} as const;

export type DesignId = keyof typeof STARTS;
/** The owner's picks that differ from the start; anything missing is the start. */
export type Designs = Record<string, string>;

/** The choice in use. */
export const designIn = (picks: Designs, id: DesignId): string =>
  picks[id] ?? STARTS[id];
