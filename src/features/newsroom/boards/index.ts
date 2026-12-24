import type { Board } from "./kit";
import { MAPS } from "./maps";
import { PANELS } from "./panels";

const by = new Map<string, Board>([...PANELS, ...MAPS].map((b) => [b.id, b]));
/** The wall, in the order a forecast usually runs. */
export const BOARDS: Board[] = [
  "open",
  "headline",
  "now",
  "radar",
  "clouds",
  "alerts",
  "severe",
  "reports",
  "future",
  "temps",
  "feels",
  "wind",
  "rain",
  "snow",
  "hours",
  "week",
  "almanac",
  "photo",
  "note",
  "close",
].map((id) => by.get(id)!);
export const boardOf = (id: string) => by.get(id);
export const GROUPS = [
  { id: "now", name: "Right now" },
  { id: "next", name: "What's next" },
  { id: "risk", name: "Storms and alerts" },
  { id: "show", name: "Show pieces" },
] as const;
export type { Board, Ctx, Opt, Opts } from "./kit";
