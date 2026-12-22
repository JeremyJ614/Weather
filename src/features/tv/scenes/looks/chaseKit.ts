"use client";

import { useEffect, useRef, useState } from "react";
import { useScene } from "../../core";
import type { Win } from "./art";
import type { Boxes } from "./Stage";

/** What `/api/tv/chase` says about one target. The newer fields can be missing in a held answer. */
export type Target = {
  place: string;
  lat: number;
  lon: number;
  score: number;
  peak: string;
  motion?: { mph: number; to: number } | null;
  /** The chance (0 to 100) storms form near it at the peak hour. */
  ci?: number | null;
  /** The ingredients at the peak hour; `k` fills a bar, `word` says it plainly. */
  mix?: { id: string; v: number; unit: string; k: number; word: string }[];
  mode: { mode: string; flavor: string; hailIn: number; notes: string[] };
  bust: { pct: number; reasons: string[] };
  spc: { cat: number; torn: number; hail: number; wind: number };
  why: string[];
};
export type ChaseOut = {
  day: string | null;
  quiet: boolean;
  spcTop: number;
  targets: Target[];
};
export const HOUR = 3_600_000;
/** The middle of the country, for a day with no target. */
export const US: Target = {
  place: "",
  lat: 38.6,
  lon: -97.6,
  score: 0,
  peak: "",
  mode: { mode: "", flavor: "n/a", hailIn: 0, notes: [] },
  bust: { pct: 0, reasons: [] },
  spc: { cat: 0, torn: 0, hail: 0, wind: 0 },
  why: [],
};

export type Spot = { lat: number; lon: number };
/** The point `mi` miles from a spot along a bearing (flat enough at this size). */
export const away = (t: Spot, deg: number, mi: number) => {
  const a = (deg * Math.PI) / 180;
  return [
    t.lon + (Math.sin(a) * mi) / (69.1 * Math.cos((t.lat * Math.PI) / 180)),
    t.lat + (Math.cos(a) * mi) / 69.1,
  ] as [number, number];
};
export const bare = (place: string) => place.replace(/^near /, "");
/** The map's own projection, for drawing over it. */
export type Projected = {
  project?: (at: [number, number]) => { x: number; y: number };
};
export type At = (p: [number, number]) => [number, number];

/**
 * Seats the shared map in one part of the picture (a SceneDef's `maps` says "window"), and gives
 * it back when the design leaves. `seat` changes whenever the view has to be framed again.
 */
export function useMapPane(
  /** `foot`: how much of the map's bottom the design covers, so its credit button sits above. */
  place: (
    box: Boxes,
    w: number,
    h: number,
  ) => (Win & { key?: string; foot?: number }) | null,
) {
  const ctx = useScene();
  const pane = useRef<HTMLElement>(null);
  const [seat, setSeat] = useState("");
  useEffect(
    () => () => {
      for (const k of ["x", "y", "w", "h", "foot"])
        pane.current?.style.removeProperty(`--map-${k}`);
    },
    [],
  );
  const onBoxes = (box: Boxes, stage: HTMLElement) => {
    const pic = stage.closest<HTMLElement>("[data-pic]");
    const m = place(box, stage.clientWidth, stage.clientHeight);
    if (!pic || !m?.w) return;
    pane.current = pic;
    const a = stage.getBoundingClientRect();
    const b = pic.getBoundingClientRect();
    const k = stage.clientWidth / (a.width || 1);
    const to = {
      x: m.x + (a.left - b.left) * k,
      y: m.y + (a.top - b.top) * k,
      w: m.w,
      h: m.h,
      foot: m.foot ?? 0,
    };
    for (const [n, v] of Object.entries(to))
      pic.style.setProperty(`--map-${n}`, `${v.toFixed(1)}px`);
    const key = `${Math.round(m.w)}x${Math.round(m.h)}${m.key ?? ""}`;
    if (key === seat) return;
    ctx.map?.resize();
    setSeat(key);
  };
  return { seat, onBoxes };
}
