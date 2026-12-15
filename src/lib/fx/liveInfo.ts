/**
 * The owner's names and notes for each live component switch (admin only, kept out of the pages'
 * shared bundle). The ids and the stored rules live in ./live.
 */
import type { LiveId } from "./live";

export const LIVE: readonly { id: LiveId; label: string; hint: string }[] = [
  {
    id: "spcMeter",
    label: "Severe risk meter",
    hint: "Dashboard and Daily Brief: a needle swings to today's SPC risk. Off shows the plain gauge.",
  },
  {
    id: "snowPile",
    label: "Snow that piles up",
    hint: "Winter Center: flakes settle on the card when snow is forecast.",
  },
  {
    id: "starBorder",
    label: "Star Border on join buttons",
    hint: "Join and upgrade buttons (Join, plans, the city pages, locked page previews, Settings): two comets of light orbit the edge. Off shows the plain button.",
  },
  {
    id: "stormButton",
    label: "Mesocyclone button",
    hint: "See plans in the Guide and Settings: the turning storm border. Off shows a plain button.",
  },
  {
    id: "hail",
    label: "True size hail badges",
    hint: "Storm Reports: ice stones on hail rows and the hail size scale.",
  },
  {
    id: "reportDrop",
    label: "Storm reports drop in",
    hint: "Storm Reports map: reports land oldest to newest with a ripple. Off shows them at once.",
  },
  {
    id: "routeTrail",
    label: "Chase routes that draw themselves",
    hint: "Chasing Log season map: routes draw as light trails when it opens. Off shows them drawn.",
  },
  {
    id: "moon3d",
    label: "Moon in 3D",
    hint: "Astronomy and Star Gazing: the lit sphere. Off shows the flat moon.",
  },
  {
    id: "sunDome",
    label: "Sun path dome",
    hint: "Daylight Tracker: the hemisphere with the sun's arcs.",
  },
  {
    id: "vortexTabs",
    label: "Vortex tab bar",
    hint: "Dashboard, SPC Probability, Tornado Archive and Leaderboard. Off shows plain tabs.",
  },
  {
    id: "hodoDraw",
    label: "Self drawing hodograph",
    hint: "3D Soundings: the hodograph draws from the ground up. Off shows it drawn.",
  },
];
