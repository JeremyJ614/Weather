import type { LookId } from "./looks";
import { seconds } from "./words";

/** A show's running order (Newsroom 9.1), kept on this device. Pure, so it is tested. */
export type Item = {
  key: string;
  board: string;
  opt: Record<string, string>;
  /** Seconds on air when nobody is talking; null follows the script. */
  secs: number | null;
  /** The owner's own words; null uses the ones written from the data. */
  script: string | null;
  /** Drawn on the board. */
  marks?: Mark[];
  /** Where the presenter is; left out, it goes by the kind of board. */
  cam?: Layout;
};
export type Shape = "wide" | "feed" | "tall";
export const SHAPES: Record<
  Shape,
  { name: string; note: string; w: number; h: number }
> = {
  wide: { name: "TV", note: "16:9, what newsrooms air", w: 1920, h: 1080 },
  feed: { name: "Feed", note: "4:5, Facebook and Instagram", w: 1080, h: 1350 },
  tall: { name: "Phone", note: "9:16, reels and stories", w: 1080, h: 1920 },
};
/** Something drawn on a board (9.2): it draws itself on, the way it was drawn. */
export type Mark = {
  kind: "pen" | "arrow" | "ring" | "spot";
  /** Shares of the web map when `map`, else of the picture. A ring or spotlight is two corners. */
  pts: [number, number][];
  map: boolean;
  /** Seconds into the board; null waits for the presenter's cue. */
  at: number | null;
  ink: 0 | 1 | 2;
};
/** Where the presenter is while a board is up. */
export type Layout = "front" | "window" | "two" | "full" | "off";
export const LAYOUTS: { id: Layout; name: string }[] = [
  { id: "front", name: "In front of it" },
  { id: "window", name: "In a window" },
  { id: "two", name: "Side by side" },
  { id: "full", name: "Full screen" },
  { id: "off", name: "Voice only" },
];
export type CamLook = {
  /** What is behind the presenter: their room, a green or blue wall to take out, or cut out by the app. */
  cut: "room" | "green" | "person";
  /** Shares of the picture's width from the middle: left is less than 0. */
  pos: number;
  size: number;
  flip: boolean;
  /** The wall's color, when it was tapped rather than found. */
  key: [number, number, number] | null;
  /** How much of the wall's shades to take, 0 to 1. */
  reach: number;
  device: string;
};
export const CAM: CamLook = {
  cut: "room",
  pos: 0.27,
  size: 0.86,
  flip: false,
  key: null,
  reach: 0.4,
  device: "",
};
/** How the finished files are made (9.2). */
export type Wants = {
  rate: "p30" | "p60" | "h60";
  /** Megabits a second. */
  mbps: number;
  /** A second file without titles, for a station's own graphics. */
  clean: boolean;
  /** Seconds the last board holds, so a director can get out late. */
  hold: number;
  /** Loudness: −24 for television, −14 for the web. */
  lkfs: number;
  polish: boolean;
  /** Milliseconds the voice moves later (or earlier). */
  shift: number;
};
export const WANTS: Wants = {
  rate: "p30",
  mbps: 16,
  clean: false,
  hold: 5,
  lkfs: -24,
  polish: true,
  shift: 0,
};
export type Show = {
  items: Item[];
  look: LookId;
  shape: Shape;
  who: string;
  role: string;
  name: string;
  site: string;
  /** Words a minute the script is timed for. */
  pace: number;
  /** Seconds the station gave; 0 is no limit. */
  target: number;
  /** Where the forecast is for; null follows the app's own place. */
  place: { label: string; lat: number; lon: number } | null;
  /** How it is being made: the graphics alone, or with a voice. */
  way: "silent" | "voice" | "camera";
  wants: Wants;
  cam: CamLook;
  /** The microphone chosen, and whether the browser hushes the room behind it. */
  mic: string;
  hush: boolean;
};
export const EMPTY: Show = {
  items: [],
  look: "storm",
  shape: "wide",
  who: "",
  role: "",
  name: "",
  site: "weather.sswx.space",
  pace: 150,
  target: 60,
  place: null,
  way: "voice",
  wants: WANTS,
  cam: CAM,
  mic: "",
  hush: true,
};

let n = 0;
export const item = (
  board: string,
  opt: Record<string, string> = {},
): Item => ({
  key: `${board}-${Date.now().toString(36)}${(n++).toString(36)}`,
  board,
  opt,
  secs: null,
  script: null,
});

type Line = [board: string, opt?: Record<string, string>];
export const PRESETS: {
  id: string;
  name: string;
  about: string;
  /** Seconds it is meant to fill. */
  target: number;
  lines: Line[];
}[] = [
  {
    id: "hit",
    name: "30-second hit",
    about: "Three things, radar, seven-day",
    target: 30,
    lines: [["headline"], ["radar"], ["week"]],
  },
  {
    id: "minute",
    name: "One-minute forecast",
    about: "The everyday show",
    target: 60,
    lines: [
      ["open"],
      ["now"],
      ["radar"],
      ["future"],
      ["temps"],
      ["week"],
      ["close"],
    ],
  },
  {
    id: "full",
    name: "Two-minute full weather",
    about: "Everything a newscast covers",
    target: 120,
    lines: [
      ["open"],
      ["headline"],
      ["now"],
      ["clouds"],
      ["radar"],
      ["future"],
      ["temps"],
      ["wind"],
      ["hours"],
      ["week"],
      ["almanac"],
      ["close"],
    ],
  },
  {
    id: "severe",
    name: "Severe weather",
    about: "Risk, warnings, radar, timing",
    target: 90,
    lines: [
      ["open"],
      ["severe", { day: "1" }],
      ["alerts"],
      ["radar", { area: "local" }],
      ["future", { hours: "12" }],
      ["reports"],
      ["severe", { day: "2" }],
      ["close"],
    ],
  },
  {
    id: "winter",
    name: "Winter storm",
    about: "Snow, wind chill, timing",
    target: 90,
    lines: [
      ["open"],
      ["alerts"],
      ["future", { hours: "36" }],
      ["snow"],
      ["feels"],
      ["wind"],
      ["hours"],
      ["week"],
      ["close"],
    ],
  },
];
export const fromLines = (l: Line[]) => l.map(([b, o]) => item(b, o));

/** The show today calls for, from what the forecast says matters. */
export function planFor(o: {
  facts: { id: string; kind: string; weight: number }[];
  alerts: number;
  risk: number;
  /** The coldest and warmest hour ahead, and the chance of anything falling. */
  low: number;
  high: number;
  snow: boolean;
}): Line[] {
  const has = (id: string) => o.facts.some((f) => f.id.startsWith(id));
  const wet = has("wet");
  return [
    ["open"],
    ["headline"],
    ...(o.risk >= 1 ? ([["severe"]] as Line[]) : []),
    ...(o.alerts ? ([["alerts"]] as Line[]) : []),
    ["now"],
    ["radar"],
    ...(wet ? ([["future"]] as Line[]) : ([["clouds"]] as Line[])),
    ...(o.snow ? ([["snow"]] as Line[]) : wet ? ([["rain"]] as Line[]) : []),
    ["temps"],
    ...(o.low <= 25 || o.high >= 95 ? ([["feels"]] as Line[]) : []),
    ...(has("gust") ? ([["wind"]] as Line[]) : []),
    ["hours"],
    ["week"],
    ["close"],
  ];
}

/** How long a scene is on: long enough to say its words, and never a blink. */
export function lengthOf(
  i: Pick<Item, "secs">,
  words: string,
  usual: number,
  pace: number,
) {
  if (i.secs) return i.secs;
  if (!words.trim()) return usual;
  return Math.max(4.5, Math.round((seconds(words, pace) + 1.1) * 2) / 2);
}
export const mmss = (s: number) =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** A saved show, made whole again if it came from an older version. */
export function readShow(raw: string | null): Show | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as Partial<Show>;
    if (!Array.isArray(s.items)) return null;
    return {
      ...EMPTY,
      ...s,
      wants: { ...WANTS, ...s.wants },
      cam: { ...CAM, ...s.cam },
      shape: s.shape && s.shape in SHAPES ? s.shape : "wide",
      items: s.items
        .filter((i) => i && typeof i.board === "string")
        .map((i) => ({ ...item(i.board), ...i, opt: i.opt ?? {} })),
    };
  } catch {
    return null;
  }
}
/** An item moved from one spot in the order to another. */
export function moved<T>(list: T[], from: number, to: number) {
  const out = list.slice();
  const [x] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(out.length, to)), 0, x);
  return out;
}

/** The reading speed that makes a slightly long show fit, or 0 when only cutting will do. */
export function faster(total: number, target: number, pace: number) {
  const to = Math.ceil((pace * total) / target / 5) * 5;
  return target && total > target + 2 && total <= target * 1.15 && to <= 190
    ? to
    : 0;
}
/** What a tight show can lose first; the radar, the risk, the highs and the week are never dropped. */
const SPARE = [
  "note",
  "photo",
  "almanac",
  "reports",
  "clouds",
  "feels",
  "rain",
  "wind",
  "hours",
  "now",
  "headline",
  "open",
  "close",
];
const spare = (x: { board: string }) => SPARE.indexOf(x.board);
/** Which boards come off so a show fits its time: least needed first, and back on if there is room. */
export function trim<T extends { key: string; board: string; secs: number }>(
  list: T[],
  target: number,
): T[] {
  let total = list.reduce((a, x) => a + x.secs, 0);
  const off: T[] = [];
  for (const x of list
    .filter((q) => spare(q) >= 0)
    .sort((a, b) => spare(a) - spare(b))) {
    if (total <= target + 2) break;
    total -= x.secs;
    off.push(x);
  }
  // The last one off may have made room for something smaller but more useful.
  return off
    .sort((a, b) => spare(b) - spare(a))
    .filter((x) => {
      if (total + x.secs > target + 2) return true;
      total += x.secs;
      return false;
    });
}
/** About how long each board runs once it has its words. */
const USUAL: Record<string, number> = {
  open: 9,
  headline: 14,
  week: 17,
  alerts: 6,
  close: 7,
  almanac: 14,
};
/** A plan cut to the time the station gave. */
export function fitted(items: Item[], target: number) {
  if (!target) return items;
  const off = new Set(
    trim(
      items.map((x) => ({
        key: x.key,
        board: x.board,
        secs: USUAL[x.board] ?? 9.5,
      })),
      target,
    ).map((x) => x.key),
  );
  return items.filter((x) => !off.has(x.key));
}
