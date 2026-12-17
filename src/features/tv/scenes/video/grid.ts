import { fill } from "@/lib/models/tpl";
import type { Recipe } from "@/lib/models/core";
import { merc } from "./field";

/**
 * A model field read at the points of a plain lat/lon grid, hour by hour (the Jet Stream Ribbon
 * and Gulf Moisture Return videos): the frame worker reads NOAA's file and hands back the value at
 * each point, so a video can paint, contour and animate the field itself. Rows run south to north.
 */
export type GridBox = { s: number; n: number; w: number; e: number; d: number };
export type Grid = GridBox & { nx: number; ny: number };

export const makeGrid = (b: GridBox): Grid => ({
  ...b,
  nx: Math.round((b.e - b.w) / b.d) + 1,
  ny: Math.round((b.n - b.s) / b.d) + 1,
});

export function gridPoints(g: Grid) {
  const out: [number, number][] = [];
  for (let j = 0; j < g.ny; j++)
    for (let i = 0; i < g.nx; i++) out.push([g.s + j * g.d, g.w + i * g.d]);
  return out;
}

/** The value at a lat/lon, blended between the four grid points around it (NaN off the grid or where the model had none). */
export function sample(g: Grid, v: Float32Array, lat: number, lon: number) {
  const fx = (lon - g.w) / g.d;
  const fy = (lat - g.s) / g.d;
  if (fx < 0 || fy < 0 || fx > g.nx - 1 || fy > g.ny - 1) return NaN;
  const i = Math.min(g.nx - 2, Math.floor(fx));
  const j = Math.min(g.ny - 2, Math.floor(fy));
  const tx = fx - i;
  const ty = fy - j;
  const o = j * g.nx + i;
  return (
    v[o] * (1 - tx) * (1 - ty) +
    v[o + 1] * tx * (1 - ty) +
    v[o + g.nx] * (1 - tx) * ty +
    v[o + g.nx + 1] * tx * ty
  );
}

/** 0 at the box's edge rising to 1 `deg` degrees inside, so a field laid on the map has no hard border. */
export function feather(g: GridBox, lat: number, lon: number, deg = 5) {
  return Math.max(
    0,
    Math.min(
      1,
      (lat - g.s) / deg,
      (g.n - lat) / deg,
      (lon - g.w) / deg,
      (g.e - lon) / deg,
    ),
  );
}

/** Two hours' grids blended (`k` 0 to 1 between them). */
export function blend(
  a: Float32Array,
  b: Float32Array,
  k: number,
  out?: Float32Array,
) {
  const r = out ?? new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) r[i] = a[i] + (b[i] - a[i]) * k;
  return r;
}

/** Canvas position of a lat/lon on a picture of the box laid on the map (its rows are Mercator rows). */
export function projector(g: GridBox, W: number, H: number) {
  const top = merc(g.n);
  const span = top - merc(g.s);
  return (lat: number, lon: number): [number, number] => [
    ((lon - g.w) / (g.e - g.w)) * W,
    ((top - merc(lat)) / span) * H,
  ];
}

/** A picture height that keeps the box's true shape on a Web Mercator map. */
export const mercHeight = (g: GridBox, W: number) =>
  Math.round((W * (merc(g.n) - merc(g.s))) / (((g.e - g.w) * Math.PI) / 180));

/** The four corners MapLibre lays a picture of the box on. */
export const corners = (g: GridBox) => [
  [g.w, g.n],
  [g.e, g.n],
  [g.e, g.s],
  [g.w, g.s],
];

/**
 * Each recipe read at every grid point for each hour, three hours at a time. Keeps the unbroken
 * run of hours from the start (a missing hour ends the video there). The png the worker also
 * draws is kept for `keepPng` (the first recipe), to lay a full resolution picture under the grid.
 */
export async function readGrids(o: {
  tpl: string;
  cycle: string;
  hours: number[];
  recipes: Recipe[];
  grid: Grid;
  live: () => boolean;
  note: (s: string) => void;
  png?: { colors: string[]; box: number[]; width: number };
}) {
  const { drawFrame } = await import("@/features/models/frames");
  const points = gridPoints(o.grid);
  const got: ({ v: Float32Array[]; png?: Blob } | null)[] = o.hours.map(
    () => null,
  );
  let next = 0;
  let done = 0;
  const url = (h: number) =>
    fill(o.tpl, o.cycle.slice(0, 8), o.cycle.slice(8), h);
  const one = async (h: number, r: Recipe, png: boolean) => {
    const out = await drawFrame(
      {
        url: url(h),
        // Only the values are wanted: the picture beside them is drawn empty.
        recipe:
          png && o.png
            ? r
            : { ...r, levels: [1e9], full: false, clearAbove: undefined },
        colors: png && o.png ? o.png.colors : ["#000000"],
        box:
          png && o.png ? o.png.box : [o.grid.w, o.grid.s, o.grid.e, o.grid.n],
        width: png && o.png ? o.png.width : 48,
        cities: false,
        points,
      },
      false,
    );
    const v = new Float32Array(points.length);
    (out.values ?? []).forEach((x, i) => (v[i] = x == null ? NaN : x));
    return { v, png: png ? out.png : undefined };
  };
  const worker = async () => {
    while (o.live() && next < o.hours.length) {
      const i = next++;
      for (let tries = 0; tries < 2 && !got[i]; tries++)
        try {
          const rs = await Promise.all(
            o.recipes.map((r, k) => one(o.hours[i], r, k === 0 && !!o.png)),
          );
          got[i] = { v: rs.map((r) => r.v), png: rs[0].png };
        } catch {
          /* retried once; a gap ends the video there */
        }
      done++;
      if (o.live())
        o.note(`Reading forecast hour ${done} of ${o.hours.length}`);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  const gap = got.findIndex((x) => !x);
  const n = gap < 0 ? got.length : gap;
  return {
    hours: o.hours.slice(0, n),
    fields: got.slice(0, n).map((x) => x!.v),
    pngs: got.slice(0, n).map((x) => x!.png),
  };
}

/**
 * `readGrids` over the newest run, falling back to the one before when the newest is still
 * being published (its later hours missing) or its files don't answer. Returns the run used.
 */
export async function readNewest(
  o: Omit<Parameters<typeof readGrids>[0], "cycle"> & { cycles: string[] },
) {
  let best: (Awaited<ReturnType<typeof readGrids>> & { cycle: string }) | null =
    null;
  for (const cycle of o.cycles.slice(0, 2)) {
    if (!o.live()) break;
    try {
      const got = await readGrids({ ...o, cycle });
      if (!best || got.hours.length > best.hours.length)
        best = { ...got, cycle };
      if (got.hours.length >= Math.min(4, o.hours.length)) break;
    } catch {
      /* try the run before */
    }
    o.note("The newest run is still coming in: reading the one before");
  }
  return best ?? { hours: [], fields: [], pngs: [], cycle: o.cycles[0] ?? "" };
}

/** At most `n` hours, evenly spaced and always ending on the last. */
export function thin(h: number[], n: number) {
  if (h.length <= n) return h;
  return Array.from(
    { length: n },
    (_, i) => h[Math.round((i * (h.length - 1)) / (n - 1))],
  );
}

/** A small, repeatable random number in 0 to 1 from two integers (particles that redraw the same at any second). */
export function hash(a: number, b: number) {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export const cycleMs = (c: string) =>
  Date.UTC(+c.slice(0, 4), +c.slice(4, 6) - 1, +c.slice(6, 8), +c.slice(8));

/** SPC's "202612141200" (UTC) as a time. */
export const spcMs = (s: string | null | undefined) =>
  s && /^\d{12}$/.test(s)
    ? Date.UTC(
        +s.slice(0, 4),
        +s.slice(4, 6) - 1,
        +s.slice(6, 8),
        +s.slice(8, 10),
        +s.slice(10),
      )
    : NaN;
