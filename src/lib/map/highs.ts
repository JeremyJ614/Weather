/**
 * The week's highs (Jay's Social Corner, upgrade list A6): the colors a forecast high is painted
 * in, and which GFS forecast hours make up each day's high. Pure, so both are tested.
 */

/** A forecast high in °F and the color from there up to the next step (editable in Map & data colors). */
export const HIGH_STEPS: readonly (readonly [number, string])[] = [
  [-10, "#3b2f9a"],
  [0, "#4a43c9"],
  [10, "#4a6ce8"],
  [20, "#3f9cf2"],
  [30, "#38c6ec"],
  [40, "#3fe0bd"],
  [50, "#86e873"],
  [60, "#cfee4c"],
  [70, "#f7d53b"],
  [80, "#fa9f2e"],
  [90, "#f4672b"],
  [100, "#e0393f"],
  [105, "#c82a7d"],
  [110, "#ef63d0"],
  [115, "#ffd2f1"],
];

/** The color a high of `f` °F is shown in. */
export function highColor(f: number, colors: readonly string[] = []) {
  let c = colors[0] ?? HIGH_STEPS[0][1];
  HIGH_STEPS.forEach(([at, def], i) => {
    if (f >= at) c = colors[i] ?? def;
  });
  return c;
}

export type DayWindow = {
  /** The date (YYYY-MM-DD) of the afternoon the high belongs to. */
  date: string;
  /** Forecast hours of this day's high: every three hours from 12Z, so any US afternoon is inside. */
  hours: number[];
};

/**
 * The days of a model run (`cycle` is YYYYMMDDHH, UTC) as windows of forecast hours. A day runs
 * 12Z to 12Z: an afternoon peak is between 18Z (the East) and 03Z (the West Coast), so every
 * peak lands in one window. Hours before the run starts are left out; a window with fewer than
 * three hours left is dropped.
 */
export function dayWindows(
  cycle: string,
  days = 7,
  step = 3,
  last = 180,
): DayWindow[] {
  if (!/^\d{10}$/.test(cycle)) return [];
  const y = +cycle.slice(0, 4);
  const m = +cycle.slice(4, 6) - 1;
  const d = +cycle.slice(6, 8);
  const t0 = Date.UTC(y, m, d, +cycle.slice(8, 10));
  const out: DayWindow[] = [];
  for (let k = 0; k < days; k++) {
    const start = Date.UTC(y, m, d + k, 12);
    const hours: number[] = [];
    for (let j = 0; j < 24 / step; j++) {
      const fh = (start + j * step * 3_600_000 - t0) / 3_600_000;
      if (fh >= 0 && fh <= last) hours.push(fh);
    }
    if (hours.length >= 3)
      out.push({ date: new Date(start).toISOString().slice(0, 10), hours });
  }
  return out;
}
