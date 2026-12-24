import type { View } from "./view";
import type { AnyMap } from "@/features/map/WeatherMap";

/**
 * The broadcast share for looping maps (ZW1, 2026-12-23): the live map itself, filmed at the
 * share's shape, under a TV-style title, clock, timeline, key and readings. Radar and models each
 * describe their loop as a `Cast`; ./stage.ts films the map, ./paint.ts draws, ./film.ts encodes.
 */
export type ShapeId = "feed" | "story" | "wide";
export type Pad = { top: number; right: number; bottom: number; left: number };
export type Box = { x: number; y: number; w: number; h: number };
export type Shape = {
  id: ShapeId;
  name: string;
  ratio: string;
  /** Laid out in these units and saved at twice them (2160 across, or 3840 for Wide). */
  w: number;
  h: number;
  /** How wide the live map is while it's filmed, in CSS pixels: this sets its labels' size. */
  css: number;
  /** What the design covers at each edge, so the view sits in the clear part. */
  pad: Pad;
  head: { y: number; plate: Box };
  deck: Box;
};

const feedPad = { top: 214, right: 26, bottom: 392, left: 26 };
export const SHAPES: Shape[] = [
  {
    id: "feed",
    name: "Post",
    ratio: "4:5",
    w: 1080,
    h: 1350,
    css: 540,
    pad: feedPad,
    head: { y: 24, plate: { x: 112, y: 72, w: 934, h: 114 } },
    deck: { x: 34, y: 966, w: 1012, h: 330 },
  },
  {
    id: "story",
    name: "Story",
    ratio: "9:16",
    w: 1080,
    h: 1920,
    css: 540,
    // Clear of the buttons Stories and Reels lay over the top and the bottom.
    pad: { top: 364, right: 26, bottom: 666, left: 26 },
    head: { y: 170, plate: { x: 112, y: 218, w: 934, h: 114 } },
    deck: { x: 34, y: 1262, w: 1012, h: 330 },
  },
  {
    id: "wide",
    name: "Wide",
    ratio: "16:9",
    w: 1920,
    h: 1080,
    css: 960,
    pad: { top: 200, right: 40, bottom: 262, left: 40 },
    head: { y: 28, plate: { x: 128, y: 78, w: 1010, h: 114 } },
    deck: { x: 40, y: 832, w: 1840, h: 204 },
  },
];
export const shapeOf = (id: ShapeId) => SHAPES.find((s) => s.id === id)!;

/** Map only (W18): a line of words at the top and the key along the bottom. */
export const PLAIN_PAD: Pad = { top: 92, right: 20, bottom: 104, left: 20 };

export type CastKey = {
  /** "dBZ", "°F": set small before the bar. */
  unit?: string;
  /** Colors evenly along the bar. */
  colors: string[];
  /** Numbers evenly along it, end to end. */
  ticks?: (string | number)[];
  /** Words centered under equal parts of it. */
  words?: string[];
};
export type Stat = {
  k: string;
  v: string;
  sub?: string;
  color?: string;
  /** Where the reading sits on the key, 0 to 1. */
  at?: number;
};
/** A spot called out on the map: the strongest echo, a model's highest value. */
export type Mark = {
  lon: number;
  lat: number;
  text: string;
  color: string;
  /** The place, set before the value on maps already full of labels: a smaller callout. */
  name?: string;
};
export type Reading = { stats: Stat[]; marks: Mark[] };
export type Warn = {
  id: string;
  event: string;
  color: string;
  rings: [number, number][][];
  /** When it was issued. */
  from: number;
  /** When it ended, for a replay. */
  to?: number;
};

export type Cast = {
  map: AnyMap;
  /** The small lit flag over the title ("LIVE RADAR", "HRRR FORECAST"); red when it's live. */
  flag: string;
  live: boolean;
  title: string;
  /** Under the title: the place, or the region and the run. */
  sub: string;
  /** A line about what the map shows, for a loop with no readings. */
  about?: string;
  key: CastKey | null;
  /** Who the data is from; the basemap's own credit is added to it. */
  source: string;
  count: number;
  /** The frame on screen when the share was opened. */
  at: number;
  /** How long a frame shows at normal speed (ms). */
  dwell: number;
  time: (k: number) => Date;
  /** "LATEST", "20 MIN AGO", "F036". */
  tag: (k: number) => string;
  /** Puts frame `k` on the map; false when it can't be had. */
  show: (k: number) => Promise<boolean>;
  /** True once frame `k` is drawn at its best on the map as it stands (at most a few seconds). */
  ready: (k: number) => Promise<void>;
  /** Puts the map's data back as the viewer left it. */
  restore: () => void;
  /** The region the page frames (w, s, e, n): used when the viewer is looking at all of it. */
  focus?: number[];
  /** What the frame says inside the visible box (w, s, e, n). */
  read?: (k: number, view: View) => Promise<Reading>;
  /** Warnings in force, drawn with their official colors. */
  warnings?: () => Promise<Warn[]>;
};

export type CastFormat = "image" | "gif" | "video";
export type Speed = "slow" | "normal" | "fast";
export const SPEEDS: { id: Speed; name: string; k: number }[] = [
  { id: "slow", name: "Slow", k: 1.65 },
  { id: "normal", name: "Normal", k: 1 },
  { id: "fast", name: "Fast", k: 0.62 },
];
