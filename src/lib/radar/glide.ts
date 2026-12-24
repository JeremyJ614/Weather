/**
 * The smooth loop's own arithmetic (upgrade 7.3): which radar tiles cover a view, which two
 * pictures a moment lies between, and where the archives keep a moment's picture. Pure.
 */

/** Across and down the web map, 0 to 1 over the whole world. */
export const xOf = (lon: number) => (lon + 180) / 360;
export const yOf = (lat: number) =>
  0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI);
export const lonOf = (x: number) => x * 360 - 180;
export const latOf = (y: number) =>
  (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;

/** What the map shows: its edges on the web map, its zoom and its width and height in CSS pixels. */
export type View = {
  /** West, north, east, south, 0 to 1. */
  box: number[];
  zoom: number;
  w: number;
  h: number;
};
/** The tiles a picture is put together from, and the edges they reach. */
export type Cover = {
  z: number;
  x: number;
  y: number;
  nx: number;
  ny: number;
  box: number[];
};

/** Map libraries count 512-pixel tiles, the radar's are 256: one level deeper is one to one. */
const depth = (zoom: number, top: number) =>
  Math.max(3, Math.min(top, Math.ceil(zoom + 0.7)));

export function coverFor(v: View, top = 8, most = 20): Cover {
  const [w, n, e, s] = v.box;
  for (let z = depth(v.zoom, top); ; z--)
    // A little beyond the edges, so a nudge of the map needs nothing new; less when that's too many.
    for (const spare of [0.12, 0.03]) {
      const [mx, my] = [(e - w) * spare, (s - n) * spare];
      const k = 2 ** z;
      const x0 = Math.max(0, Math.floor((w - mx) * k));
      const x1 = Math.min(k - 1, Math.floor((e + mx) * k));
      const y0 = Math.max(0, Math.floor((n - my) * k));
      const y1 = Math.min(k - 1, Math.floor((s + my) * k));
      const [nx, ny] = [x1 - x0 + 1, y1 - y0 + 1];
      if (nx * ny > most && z > 2) continue;
      return {
        z,
        x: x0,
        y: y0,
        nx,
        ny,
        box: [x0 / k, y0 / k, (x1 + 1) / k, (y1 + 1) / k],
      };
    }
}
/** A cover still good for a view: nothing of it is missing, and no sharper one is to be had. */
export function covers(c: Cover, v: View, top = 8) {
  const [w, n, e, s] = v.box;
  const slip = 0.02 * (e - w);
  return (
    c.box[0] <= w + slip &&
    c.box[1] <= n + slip &&
    c.box[2] >= e - slip &&
    c.box[3] >= s - slip &&
    coverFor(v, top).z <= c.z
  );
}
/** One tile's address for each square of a cover, left to right, top to bottom. */
export const tilesOf = (
  c: Cover,
  url: (z: number, x: number, y: number) => string,
) =>
  Array.from({ length: c.nx * c.ny }, (_, i) =>
    url(c.z, c.x + (i % c.nx), c.y + Math.floor(i / c.nx)),
  );
/** A cover's edges as [west, south, east, north]. */
export const degrees = (c: Cover) => [
  lonOf(c.box[0]),
  latOf(c.box[3]),
  lonOf(c.box[2]),
  latOf(c.box[1]),
];

/** The live key counts a picture in squares this many each way, in this many steps (7.4). */
const SQUARES = 16;
const STEPS = 128;
/**
 * How much of each measurement (1 to 255, two to a step) a picture has, square by square, so the
 * part of it on screen can be told by itself.
 */
export function tally(v: ArrayLike<number>, w: number, h: number, most = 255) {
  const out = new Uint16Array(SQUARES * SQUARES * STEPS);
  const col = Array.from({ length: w }, (_, x) =>
    Math.floor((x * SQUARES) / w),
  );
  for (let y = 0; y < h; y++) {
    const row = Math.floor((y * SQUARES) / h) * SQUARES;
    for (let x = 0, i = y * w; x < w; x++, i++)
      if (v[i] && v[i] <= most) out[(row + col[x]) * STEPS + (v[i] >> 1)]++;
  }
  return out;
}
/** What of it is in view: how much there is of each step. Both are edges on the web map. */
export function inView(t: Uint16Array, box: number[], view: number[]) {
  const out = new Float64Array(STEPS);
  const [w, h] = [(box[2] - box[0]) / SQUARES, (box[3] - box[1]) / SQUARES];
  for (let r = 0; r < SQUARES; r++)
    for (let c = 0; c < SQUARES; c++) {
      const [x, y] = [box[0] + (c + 0.5) * w, box[1] + (r + 0.5) * h];
      if (x < view[0] || x > view[2] || y < view[1] || y > view[3]) continue;
      const at = (r * SQUARES + c) * STEPS;
      for (let i = 0; i < STEPS; i++) out[i] += t[at + i];
    }
  return out;
}

/** The last picture at or before a moment (0 when it's before them all). */
export function slotOf(times: number[], t: number) {
  let lo = 0;
  let hi = times.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (times[mid] <= t) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}
export function nearest(times: number[], t: number) {
  const i = slotOf(times, t);
  return i + 1 < times.length && times[i + 1] - t < t - times[i] ? i + 1 : i;
}

const MIN = 60_000;
/** The mosaic is kept every five minutes. */
export const five = (t: number) => Math.floor(t / (5 * MIN)) * 5 * MIN;
/** Between these the archive only has the older mosaic, in steps of 5 dBZ. */
const COARSE = [Date.UTC(2011, 11, 4, 12), Date.UTC(2012, 11, 5, 12)];
/** Iowa State's archive of the national mosaic, one address per five minutes since 2011. */
type N = number | string;
export function mosaicUrl(t: number, z: N, x: N, y: N) {
  const s = new Date(five(t)).toISOString().replace(/[-:T]/g, "").slice(0, 12);
  const kind = t >= COARSE[0] && t < COARSE[1] ? "N0R" : "N0Q";
  return `https://mesonet.agron.iastate.edu/c/tile.py/1.0.0/ridge::USCOMP-${kind}-${s}/${z}/${x}/${y}.png`;
}
/** Evenly spaced moments that end at `end`. */
export const every = (end: number, minutes: number, step: number) =>
  Array.from(
    { length: Math.floor(minutes / step) + 1 },
    (_, i, n = Math.floor(minutes / step)) => end - (n - i) * step * MIN,
  );

/** Colors spread evenly over 256 steps, as pixels. */
export function inkOf(colors: string[]) {
  const rgb = colors.map((c) =>
    [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)),
  );
  const out = new Uint8Array(1024);
  for (let i = 0; i < 256; i++) {
    const u = (i / 255) * (rgb.length - 1);
    const k = Math.min(rgb.length - 2, Math.floor(u));
    const a = rgb[Math.max(0, k)];
    const b = rgb[Math.min(rgb.length - 1, k + 1)];
    for (let q = 0; q < 3; q++)
      out[i * 4 + q] = Math.round(a[q] + (b[q] - a[q]) * (u - k));
    out[i * 4 + 3] = 255;
  }
  return out;
}
