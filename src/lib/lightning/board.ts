/**
 * Lightning Leaderboard (Jay's Social Corner, list W3): the states and counties with the most
 * lightning in the last few hours, ranked like a scoreboard. The count is an ESTIMATE: NOAA's
 * strike-density frames give strikes per square kilometer per minute in bands, so each lit
 * 0.1 degree cell adds its band's rate over the 15 minutes the frame covers times its area. It
 * is not a count of individual flashes, and the screen says so. Counties come from a lookup grid
 * on the frames' own pixels (`county-grid.json`), so ranking is a table lookup. Pure.
 */
import grid from "./county-grid.json";
import { LT_CLASSES } from "./style";

export type Strikes = { id: number; strikes: number }[];
export type Row = { name: string; st: string; strikes: number };
export type Board = {
  from: string;
  to: string;
  total: number;
  states: { st: string; strikes: number; counties: number }[];
  counties: Row[];
  /** Estimated strikes in each frame (15 minutes), oldest first. */
  series: { t: string; strikes: number }[];
  /** The most intense cell of the window. */
  wild: { lat: number; lon: number; cls: number; rate: number } | null;
};

export const W = grid.w;
export const H = grid.h;
const BOX = grid.box;
const NAMES = grid.names;

let cells: Int16Array | null = null;
/** The county index of every pixel (-1 none), decoded once. */
export function countyCells() {
  if (cells) return cells;
  const out = new Int16Array(W * H).fill(-1);
  let at = 0;
  for (const run of grid.runs.split(",")) {
    const [v, n] = run.split(".").map((x) => parseInt(x, 36));
    out.fill(v - 1, at, at + n);
    at += n;
  }
  cells = out;
  return out;
}
export const countyName = (id: number) => {
  const [name, st] = NAMES[id].split("|");
  return { name, st };
};

/** Ground area in km² of a pixel on row `y`. */
const FRAME_MIN = 15;
const cellKm2 = (y: number) => {
  const lat = BOX[3] - (y + 0.5) * 0.1;
  return 0.1 * 111.2 * 0.1 * 111.2 * Math.cos((lat * Math.PI) / 180);
};
/** Strikes a pixel of class `c` adds in one frame. */
export const strikesOf = (c: number, y: number) =>
  c < 0 ? 0 : (LT_CLASSES[c].v / 1000) * FRAME_MIN * cellKm2(y);

/** Ranks the frames' counties and states. `frames` are class grids on `W` by `H` (row 0 north). */
export function tally(
  frames: { t: string; cls: Int8Array }[],
  top = 10,
): Board | null {
  if (!frames.length) return null;
  const where = countyCells();
  const byCounty = new Float64Array(NAMES.length);
  const series: Board["series"] = [];
  let peak = -1;
  let peakAt = 0;
  for (const f of frames) {
    let sum = 0;
    for (let y = 0; y < H; y++) {
      const k = cellKm2(y);
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const c = f.cls[i];
        if (c < 0) continue;
        const s = (LT_CLASSES[c].v / 1000) * FRAME_MIN * k;
        sum += s;
        if (c > peak) {
          peak = c;
          peakAt = i;
        }
        const id = where[i];
        if (id >= 0) byCounty[id] += s;
      }
    }
    series.push({ t: f.t, strikes: Math.round(sum) });
  }
  const states = new Map<string, { strikes: number; counties: number }>();
  const rows: Row[] = [];
  byCounty.forEach((strikes, id) => {
    if (strikes < 1) return;
    const { name, st } = countyName(id);
    rows.push({ name, st, strikes: Math.round(strikes) });
    const s = states.get(st) ?? { strikes: 0, counties: 0 };
    s.strikes += strikes;
    s.counties++;
    states.set(st, s);
  });
  const wild =
    peak < 0
      ? null
      : {
          lat: BOX[3] - (Math.floor(peakAt / W) + 0.5) * 0.1,
          lon: BOX[0] + ((peakAt % W) + 0.5) * 0.1,
          cls: peak,
          rate: LT_CLASSES[peak].v,
        };
  return {
    from: frames[0].t,
    to: frames[frames.length - 1].t,
    total: series.reduce((a, s) => a + s.strikes, 0),
    states: [...states]
      .map(([st, s]) => ({
        st,
        strikes: Math.round(s.strikes),
        counties: s.counties,
      }))
      .sort((a, b) => b.strikes - a.strikes)
      .slice(0, top),
    counties: rows.sort((a, b) => b.strikes - a.strikes).slice(0, top),
    series,
    wild,
  };
}

/** The strongest class of each pixel over every frame, for the heat map. */
export function peakGrid(frames: { cls: Int8Array }[]) {
  const out = new Int8Array(W * H).fill(-1);
  for (const f of frames)
    for (let i = 0; i < out.length; i++)
      if (f.cls[i] > out[i]) out[i] = f.cls[i];
  return out;
}
