import { useMemo } from "react";
import { useFeed } from "../../core";
import { ringsOf, type Geo } from "./kit";
import { spcMs } from "./grid";

/**
 * SPC's Day 1, 2 and 3 threat level maps as rings with their valid hours (the Jet Stream Ribbon and
 * Gulf Moisture Return videos light the severe area while the clock is inside its day).
 */
type Feed = {
  valid: string | null;
  expire: string | null;
  legend: { label: string; color: string }[];
  top: number;
  data: {
    features: {
      properties: { i: number; label: string; fill: string };
      geometry: Geo;
    }[];
  };
};
export type RiskDay = {
  day: number;
  from: number;
  to: number;
  /** Highest threat level drawn (1 Low to 5 Extreme; 0 general thunder only). */
  top: number;
  label: string;
  color: string;
  areas: { i: number; fill: string; rings: number[][][] }[];
  /** The middle of the highest level's biggest ring. */
  at: [number, number] | null;
  /** The box around everything Level 1 and up [w, s, e, n]. */
  box: [number, number, number, number] | null;
};

function toDay(day: number, f: Feed | null): RiskDay | null {
  if (!f) return null;
  const from = spcMs(f.valid);
  const to = spcMs(f.expire);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return null;
  const areas = f.data.features
    .filter((x) => x.properties.i >= 1)
    .map((x) => ({
      i: x.properties.i,
      fill: x.properties.fill,
      rings: ringsOf(x.geometry),
    }));
  const top = areas.reduce((m, a) => Math.max(m, a.i), 0);
  let at: [number, number] | null = null;
  let big = 0;
  let box: [number, number, number, number] | null = null;
  for (const a of areas)
    for (const r of a.rings) {
      let x0 = Infinity;
      let y0 = Infinity;
      let x1 = -Infinity;
      let y1 = -Infinity;
      for (const [x, y] of r) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
      box = box
        ? [
            Math.min(box[0], x0),
            Math.min(box[1], y0),
            Math.max(box[2], x1),
            Math.max(box[3], y1),
          ]
        : [x0, y0, x1, y1];
      const size = (x1 - x0) * (y1 - y0);
      if (a.i === top && size > big) {
        big = size;
        at = [(x0 + x1) / 2, (y0 + y1) / 2];
      }
    }
  const leg = f.legend[top];
  return {
    day,
    from,
    to,
    top,
    label: (leg?.label ?? "").split(" · ")[0],
    color: leg?.color ?? "#ffffff",
    areas,
    at,
    box,
  };
}

export function useRiskDays() {
  const a = useFeed<Feed>("/api/tv/spc?day=1", 900_000).data ?? null;
  const b = useFeed<Feed>("/api/tv/spc?day=2", 900_000).data ?? null;
  const c = useFeed<Feed>("/api/tv/spc?day=3", 900_000).data ?? null;
  return useMemo(
    () =>
      [toDay(1, a), toDay(2, b), toDay(3, c)].filter(
        (d): d is RiskDay => !!d && d.top >= 1,
      ),
    [a, b, c],
  );
}

/** The day whose hours hold `ms`, and how far into it (0 to 1). */
export function riskAt(days: RiskDay[], ms: number) {
  for (const d of days)
    if (ms >= d.from && ms < d.to)
      return { d, k: (ms - d.from) / (d.to - d.from) };
  return null;
}

/** Plain words for SPC's level number ("Level 3 Enhanced"). */
export const LEVEL_WORD = [
  "",
  "Marginal",
  "Slight",
  "Enhanced",
  "Moderate",
  "High",
];
