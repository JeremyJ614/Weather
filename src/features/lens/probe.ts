/** A place, [latitude, longitude]. */
export type Spot = [number, number];

/** How a map's numbers look and read: what its color key and the inspector lens share (7.4). */
export type Look = {
  /** Changes when the map does. */
  id: string;
  label: string;
  unit: string;
  /** Its colors, evenly spaced from the low end to the high end. */
  colors: string[];
  ticks: { at: number; text: string }[];
  /** Where a value sits along the colors, 0 to 1. */
  at: (v: number) => number;
  /** The map draws nothing under this. */
  floor?: number;
  text: (v: number) => string;
  /** What the value means, in plain words. */
  says?: (v: number) => string;
  /** Where "nothing" sits: the low end, or the middle for wind toward and away. */
  zero?: number;
  /** How tall a value stands in a graph, where that isn't its place along the colors. */
  high?: (v: number) => number;
  /** Values that can't be blended (rain, snow, ice): the nearest one stands. */
  whole?: boolean;
};

export type Past = { t: number; v: number | null }[];
/** Reads the map on screen. */
export type Probe = {
  look: Look;
  /** What the map says at these places now; null where it draws nothing. */
  at: (spots: Spot[]) => (number | null)[] | Promise<(number | null)[]>;
  /**
   * One place through the scans (or forecast hours) at hand, oldest first. With `reach` what is
   * missing may be fetched; without it, null when something is.
   */
  past?: (spot: Spot, reach: boolean) => Past | null | Promise<Past>;
  /** The moment on the map (ms), and word of it changing while a loop plays. */
  when: () => number;
  listen?: (f: () => void) => () => void;
  /**
   * How much of what's on screen has each value: `BINS` shares, low to high. Null: none of it is
   * on screen. Nothing at all: not known.
   */
  spread?: () => Spread | Promise<Spread>;
  /** What to do to see the graph, while there is none. */
  hint?: string;
  /** The graph's values are only near enough: the number itself is always read. */
  rough?: boolean;
  /** How its times read; the time of day, unless it says otherwise. */
  clock?: (t: number) => string;
};

export type Spread = number[] | null | undefined;

export const BINS = 64;
/**
 * Counts of values gathered into the key's steps, as shares of the fullest one. Each count lies
 * somewhere between two points of the key and is spread evenly between them.
 */
export function shares(count: Iterable<[from: number, to: number, n: number]>) {
  const out = new Array<number>(BINS).fill(0);
  for (const [from, to, n] of count) {
    const a = Math.max(0, Math.min(1, from)) * BINS;
    const b = Math.max(0, Math.min(1, to)) * BINS;
    const first = Math.min(BINS - 1, Math.floor(a));
    if (b - a < 1e-6) {
      out[first] += n;
      continue;
    }
    for (let i = first; i < Math.min(BINS, Math.ceil(b)); i++)
      out[i] += (n * (Math.min(b, i + 1) - Math.max(a, i))) / (b - a);
  }
  const top = Math.max(...out);
  return top ? out.map((n) => n / top) : null;
}
export const drawn = (look: Look, v: number | null): v is number =>
  v !== null &&
  !Number.isNaN(v) &&
  (look.floor === undefined || v >= look.floor);
/** Places laid evenly over the map's view, for `spread`. */
export function gridOver(
  b: {
    getWest: () => number;
    getSouth: () => number;
    getEast: () => number;
    getNorth: () => number;
  },
  n = 42,
): Spot[] {
  const [w, s, e, t] = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
  return Array.from({ length: n * n }, (_, i) => [
    s + ((Math.floor(i / n) + 0.5) / n) * (t - s),
    w + (((i % n) + 0.5) / n) * (e - w),
  ]);
}
export async function spreadOver(p: Pick<Probe, "at" | "look">, spots: Spot[]) {
  const v = await p.at(spots);
  return shares(
    v
      .filter((x) => drawn(p.look, x))
      .map((x) => [p.look.at(x), p.look.at(x), 1]),
  );
}

/** A key's color at any point along it, as `rgb(…)`. */
export function inkAlong(colors: string[]) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 1;
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g) return () => colors[0] ?? "#fff";
  const ramp = g.createLinearGradient(0, 0, 256, 0);
  colors.forEach((k, i) =>
    ramp.addColorStop(i / Math.max(1, colors.length - 1), k),
  );
  g.fillStyle = ramp;
  g.fillRect(0, 0, 256, 1);
  const d = g.getImageData(0, 0, 256, 1).data;
  return (at: number) => {
    const i = Math.round(Math.max(0, Math.min(1, at)) * 255) * 4;
    return `rgb(${d[i]} ${d[i + 1]} ${d[i + 2]})`;
  };
}

/** What the finger is on, told to the key without the page drawing itself again. */
export class Touch {
  /** The value under it: null is "nothing here", undefined "nobody is touching". */
  v: number | null | undefined = undefined;
  private hear = new Set<() => void>();
  set(v: number | null | undefined) {
    if (v === this.v) return;
    this.v = v;
    for (const f of this.hear) f();
  }
  listen = (f: () => void) => {
    this.hear.add(f);
    return () => {
      this.hear.delete(f);
    };
  };
}

/** A place's value at any moment between the scans at hand. */
export function valueAt(past: Past, t: number, whole = false) {
  let a = -1;
  for (let i = 0; i < past.length && past[i].t <= t; i++) a = i;
  if (a < 0) return past[0]?.v ?? null;
  const [p, q] = [past[a], past[a + 1]];
  if (!q || whole || p.v === null || q.v === null)
    return !q || t - p.t < q.t - t ? p.v : q.v;
  return p.v + ((q.v - p.v) * (t - p.t)) / (q.t - p.t);
}
