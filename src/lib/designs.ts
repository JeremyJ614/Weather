/**
 * The owner's design switches (upgrade list, 2026-12-23): when a new look replaces an old one, the
 * old one stays here, one tap away in Admin → Designs. What the app shows until the owner picks
 * another is in designStarts.ts.
 */
import { STARTS, type DesignId, type Designs } from "./designStarts";

export type DesignChoice = { id: string; name: string; note: string };
export type Design = {
  id: DesignId;
  /** What it changes, and where it is in the app. */
  name: string;
  where: string;
  href?: string;
  choices: DesignChoice[];
};

export const DESIGNS = [
  {
    id: "badges",
    name: "Badges",
    where: "My Profile, sign in and every badge list",
    href: "/profile",
    choices: [
      {
        id: "globes",
        name: "Storm in Glass",
        note: "Every badge is a snow globe with its own little storm, under the real weather it was earned in. Tap one to see it move.",
      },
      {
        id: "plates",
        name: "Award plates",
        note: "The gunmetal plates with a medallion from before.",
      },
    ],
  },
  {
    id: "badge-news",
    name: "New badge moments",
    where: "Anywhere in the app, when a member earns a badge",
    choices: [
      {
        id: "show",
        name: "Card and lightning",
        note: "Common and rare badges come up as a small card in the lower left corner. Epic and legendary ones fill the screen and are struck by lightning.",
      },
      {
        id: "quiet",
        name: "Off",
        note: "New badges are only marked New on My Profile.",
      },
    ],
  },
  {
    id: "badge-wall",
    name: "Badge wall",
    where: "My Profile, under Badges (Storm in Glass look)",
    href: "/profile",
    choices: [
      {
        id: "shelves",
        name: "Glass shelves",
        note: "Earned badges on lit shelves, the next ones to earn in a list under them.",
      },
      {
        id: "honeycomb",
        name: "Honeycomb",
        note: "One wall of hexagons that fills any screen: earned badges lit, the rest dim with your progress running around the edge.",
      },
    ],
  },
  {
    id: "engines",
    name: "Weather Engines",
    where: "The engine buttons in Extras",
    href: "/extras",
    choices: [
      {
        id: "buttons",
        name: "Power buttons",
        note: "The round power buttons, by section.",
      },
      {
        id: "honeycomb",
        name: "Honeycomb",
        note: "All engines in one wall of hexagons, with a cell naming each section.",
      },
    ],
  },
  {
    id: "radar-picker",
    name: "Radar: choosing a map",
    where: "Above the map on Radar & Model Runs → Radar",
    href: "/radar-model-runs",
    choices: [
      {
        id: "sheet",
        name: "Pictures",
        note: "The map you're on, its neighbors, and a sheet of every map with the same storms drawn on each.",
      },
      {
        id: "rows",
        name: "Rows of buttons",
        note: "Buttons in rows that scroll sideways, as before, with the new maps added.",
      },
    ],
  },
  {
    id: "storm-tracker",
    name: "Radar: storm tracker",
    where: "On the map on Radar & Model Runs → Radar",
    href: "/radar-model-runs",
    choices: [
      {
        id: "on",
        name: "On from the start",
        note: "Every storm has its tag and path when the radar opens. Visitors can turn it off with the Storms button.",
      },
      {
        id: "ask",
        name: "Waits for a tap",
        note: "The Storms button is there, and nothing shows until it's tapped.",
      },
      {
        id: "off",
        name: "Off",
        note: "The radar as it was before, with no Storms button.",
      },
    ],
  },
  {
    id: "radar-loop",
    name: "Radar: how the loop moves",
    where: "On the map on Radar & Model Runs → Radar",
    href: "/radar-model-runs",
    choices: [
      {
        id: "smooth",
        name: "Smooth, sixty frames a second",
        note: "Storms glide between the radar's real scans, one or two hours back. Weak phones step from scan to scan by themselves, and visitors can pick Real scans. Shared pictures always use the real scans.",
      },
      {
        id: "steps",
        name: "Step by step",
        note: "The loop as it was before: one scan after another, with a slider.",
      },
    ],
  },
  {
    id: "radar-lens",
    name: "Maps: inspector lens",
    where: "Radar & Model Runs: press and hold any map",
    href: "/radar-model-runs",
    choices: [
      {
        id: "on",
        name: "On",
        note: "Press and hold the map: a glass magnifier shows the exact value under the finger, what it means in plain words, where it is, and how it went through the last hour.",
      },
      {
        id: "off",
        name: "Off",
        note: "Pressing and holding does nothing, as before.",
      },
    ],
  },
  {
    id: "weather-icons",
    name: "Weather icons",
    where: "The Daily Brief, the dashboard's week and every city page",
    href: "/daily-brief",
    choices: [
      {
        id: "ink",
        name: "Living ink",
        note: "Every condition drawn by hand with a brush, and alive: the sun lights the clouds it hides behind, lightning lights a storm from inside, rain splashes, hail bounces, a funnel spins.",
      },
      {
        id: "classic",
        name: "Animated lines",
        note: "The thin line icons from before, at their old sizes. City pages go back to words only.",
      },
    ],
  },
  {
    id: "real-sky",
    name: "Sky that matches your sky",
    where: "The top of every page, for anyone with a place set",
    href: "/dashboard",
    choices: [
      {
        id: "on",
        name: "The real sky",
        note: "Worked out from where the sun really is and the forecast for the hour: noon blue, amber and rose at sunset, true stars and moon, clouds, rain, snow and lightning. The header and the phone's status bar take its color too.",
      },
      {
        id: "off",
        name: "Theme color only",
        note: "The plain wash of the theme's color from before.",
      },
    ],
  },
  {
    id: "lit-edges",
    name: "Lit-edge cards",
    where: "Every card on the site",
    href: "/dashboard",
    choices: [
      {
        id: "on",
        name: "Light follows the finger",
        note: "A thin light runs around the edge of the card you touch, and follows the mouse on a computer. Off by itself on slow phones and with Reduce Motion.",
      },
      { id: "off", name: "Off", note: "Cards as they were before." },
    ],
  },
  {
    id: "home-top",
    name: "Top of the home page",
    where: "Home",
    href: "/?home=answer",
    choices: [
      {
        id: "clock",
        name: "Weather Clock",
        note: "Home as it is now, with the clock first.",
      },
      {
        id: "answer",
        name: "One giant answer",
        note: "What matters today in giant living words, made of their own weather, with the clock right below. See it first with your own weather: only admins can open the example.",
      },
    ],
  },
  {
    id: "story-pages",
    name: "Storm Stories pages",
    where: "Web Stories",
    href: "/web-stories",
    choices: [
      {
        id: "dealt",
        name: "Dealt pages",
        note: "Glass covers dealt like a hand of cards, a page at a time. Swipe or tap a number to turn the page, and a light crosses the cover you touch.",
      },
      {
        id: "grid",
        name: "One long grid",
        note: "The page as it was: every cover in one scroll, words under each.",
      },
    ],
  },
  {
    id: "storm-legends",
    name: "Storm Legends",
    where: "Tornado Archive, above the historic events",
    href: "/tornado-archive",
    choices: [
      {
        id: "ghost",
        name: "Ghost cards",
        note: "Every famous storm as a card you can tilt: a spirit skull drifts inside a foil frame and walks the storm's real path. Tap one for its story. The list stays below.",
      },
      {
        id: "off",
        name: "List only",
        note: "The page as it was: the plain list of historic events.",
      },
    ],
  },
  {
    id: "date-wheels",
    name: "Date and time wheels",
    where: "Every date and time field, public pages and admin",
    choices: [
      {
        id: "on",
        name: "Scroll wheels",
        note: "Your scroll wheels in a brushed metal frame, with a lit center row and a gentle click. The little speaker in the corner turns the click off.",
      },
      {
        id: "off",
        name: "The phone's own",
        note: "Each phone or computer shows its usual date and time picker.",
      },
    ],
  },
  {
    id: "select-wheel",
    name: "Select wheel",
    where: "Dropdowns on the public pages, like region and parameter",
    choices: [
      {
        id: "on",
        name: "Wheel",
        note: "Choices roll past in the middle of the screen: nearby ones blur away and the chosen one is sharp. iPhones keep their own wheel.",
      },
      {
        id: "off",
        name: "Plain list",
        note: "The browser's ordinary dropdown list.",
      },
    ],
  },
  {
    id: "storm-dial",
    name: "Storm Dial",
    where:
      "Dashboard (after Right now) and Daily Brief (after today's headline)",
    href: "/dashboard",
    choices: [
      {
        id: "on",
        name: "On",
        note: "The coming days on a ring you turn: temperature, rain chance and daylight around it, that hour's real sky in the glass, and buttons that spin it to the hours that matter. The page's own sky turns with it.",
      },
      { id: "off", name: "Off", note: "The page as it was before." },
    ],
  },
  {
    id: "wind-table",
    name: "Wind Table",
    where: "Dashboard (after Wind)",
    href: "/dashboard",
    choices: [
      {
        id: "on",
        name: "On",
        note: "The real land within ten miles as a relief model, with the forecast wind flowing over and around it. Swipe to turn the wind; it says how sheltered the place is from each side.",
      },
      { id: "off", name: "Off", note: "The page as it was before." },
    ],
  },
  {
    id: "ridge-week",
    name: "Ridge Week",
    where: "Daily Brief (at the end)",
    href: "/daily-brief",
    choices: [
      {
        id: "on",
        name: "On",
        note: "The week's hourly temperature as the skyline of a mountain range, with the dew point as a nearer range, rain and snow where they're likely, and any hour under a finger.",
      },
      { id: "off", name: "Off", note: "The page as it was before." },
    ],
  },
  {
    id: "isobar-field",
    name: "Isobar Field",
    where: "Behind the Forecast Discussion header",
    href: "/forecast-discussion",
    choices: [
      {
        id: "on",
        name: "On",
        note: "Today's real pressure lines behind the header. They bend around a finger as if a low were forming.",
      },
      { id: "off", name: "Off", note: "The page as it was before." },
    ],
  },
  {
    id: "map-key",
    name: "Maps: color keys",
    where: "Under the maps on Radar & Model Runs",
    href: "/radar-model-runs",
    choices: [
      {
        id: "live",
        name: "Live key",
        note: "A slim tube of lit color with a skyline on it: the taller a bar, the more of that value is on the screen right now. Under the lens, a glass bead runs to the exact value.",
      },
      {
        id: "classic",
        name: "Color bars and chips",
        note: "The keys from before.",
      },
    ],
  },
  {
    id: "radar-tools",
    name: "Radar: tool dial",
    where: "On the map on Radar & Model Runs → Radar",
    href: "/radar-model-runs",
    choices: [
      {
        id: "on",
        name: "On",
        note: "One round button on the map opens into a dial of tools around the thumb: maps, play, how the loop moves, storms, lens, your place, time machine and share. Tap, or press, slide and let go.",
      },
      {
        id: "off",
        name: "Off",
        note: "The tools stay where they are around the map.",
      },
    ],
  },
  {
    id: "time-machine",
    name: "Radar: time machine",
    where: "Under the map on Radar & Model Runs → Radar",
    href: "/radar-model-runs",
    choices: [
      {
        id: "on",
        name: "On",
        note: "A Time machine button that replays any day since 2011: the storms glide by with that day's warnings and reports, 32 famous storms to pick from, and a calendar of every day. Any moment can be shared as a link, a picture or a video.",
      },
      {
        id: "off",
        name: "Off",
        note: "The radar page shows live radar only.",
      },
    ],
  },
  {
    id: "map-share",
    name: "Radar and Model Runs: share and download",
    where: "Under the map on Radar & Model Runs",
    href: "/radar-model-runs",
    choices: [
      {
        id: "broadcast",
        name: "Broadcast",
        note: "The map you're looking at, full bleed, with a TV-style title, clock, timeline, key and readings. Post, Story or Wide, at three speeds.",
      },
      {
        id: "classic",
        name: "Classic",
        note: "The framed card from before, always 4:5.",
      },
    ],
  },
  {
    id: "page-newsroom",
    name: "New page: Newsroom",
    where: "The main menu, under Tools & Data",
    href: "/newsroom",
    choices: [
      {
        id: "admins",
        name: "Only admins",
        note: "You and your admins see it. Members and visitors don't, in the menus or by its address.",
      },
      {
        id: "everyone",
        name: "Everyone",
        note: "It is in every member's menu, open to all.",
      },
    ],
  },
] as const satisfies readonly Design[];

export type { DesignId, Designs };

const LIST: readonly Design[] = DESIGNS;
export const designById = (id: string) => LIST.find((d) => d.id === id);
export const startOf = (d: Design): string => STARTS[d.id];

/** Keeps only designs and choices that exist. */
export function cleanDesigns(raw: unknown): Designs {
  const v = (raw ?? {}) as Record<string, unknown>;
  const out: Designs = {};
  for (const d of LIST)
    if (d.choices.some((c) => c.id === v[d.id])) out[d.id] = String(v[d.id]);
  return out;
}
