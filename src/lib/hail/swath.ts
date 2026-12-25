/**
 * Hail Swath Reveal (W4-9), the pure part: reading scripts/hail.py's MRMS MESH boxes, naming a
 * size by the everyday object it matches (the NWS hail size chart) and finding the towns a swath
 * crossed.
 */
export type HailDay = {
  built: string;
  day: string;
  start: string;
  step: number;
  lat0: number;
  lon0: number;
  peak: number;
  /** Flat [row, col, mm*10, hour, ...]. */
  cells: number[];
  /** [hour from 12Z, inches, lat, lon, town, state]. */
  reports: [number, number, number, number, string, string][];
};

export type Cell = { lat: number; lon: number; inch: number; hour: number };

/** Swath color steps in inches, each with the object it matches. */
export const HAIL_LEVELS = [
  { inch: 0.5, thing: "Marble" },
  { inch: 0.75, thing: "Penny" },
  { inch: 1, thing: "Quarter" },
  { inch: 1.75, thing: "Golf ball" },
  { inch: 2.75, thing: "Baseball" },
  { inch: 4, thing: "Softball" },
] as const;

const CHART: [number, string][] = [
  [4.5, "softball"],
  [4, "grapefruit"],
  [3, "teacup"],
  [2.75, "baseball"],
  [2.5, "tennis ball"],
  [2, "hen egg"],
  [1.75, "golf ball"],
  [1.5, "ping pong ball"],
  [1.25, "half dollar"],
  [1, "quarter"],
  [0.88, "nickel"],
  [0.75, "penny"],
  [0, "pea"],
];

/** The everyday object a hailstone of this many inches matches (NWS hail size chart). */
export const thingFor = (inch: number) =>
  CHART.find(([v]) => inch >= v - 0.001)?.[1] ?? "pea";

/** The color step a size falls in (-1 under the lowest). */
export const levelOf = (inch: number) => {
  let k = -1;
  HAIL_LEVELS.forEach((l, i) => {
    if (inch >= l.inch - 0.001) k = i;
  });
  return k;
};

export function cellsOf(d: HailDay, floor = 0.5): Cell[] {
  const out: Cell[] = [];
  const c = d.cells;
  for (let i = 0; i + 3 < c.length; i += 4) {
    const inch = c[i + 2] / 254;
    if (inch < floor - 0.001) continue;
    out.push({
      lat: d.lat0 - (c[i] + 0.5) * d.step,
      lon: d.lon0 + (c[i + 1] + 0.5) * d.step,
      inch,
      hour: c[i + 3],
    });
  }
  return out;
}

/** [w, s, e, n] around the boxes of at least `inch`, or all of them when none are that big. */
export function boundsOf(
  cells: Cell[],
  inch = 1,
): [number, number, number, number] | null {
  const big = cells.filter((c) => c.inch >= inch);
  const use = big.length ? big : cells;
  if (!use.length) return null;
  let w = 180,
    s = 90,
    e = -180,
    n = -90;
  for (const c of use) {
    w = Math.min(w, c.lon);
    e = Math.max(e, c.lon);
    s = Math.min(s, c.lat);
    n = Math.max(n, c.lat);
  }
  const padX = Math.max(0.6, (e - w) * 0.08);
  const padY = Math.max(0.4, (n - s) * 0.08);
  return [w - padX, s - padY, e + padX, n + padY];
}

/** Where most of the day's bigger hail fell: a few stray cells far away do not pull it wide. */
export function coreOf(cells: Cell[]): [number, number, number, number] {
  const big = cells.filter((c) => c.inch >= 1);
  const use = big.length > 6 ? big : cells;
  const mid = (list: number[]) => {
    const l = [...list].sort((a, b) => a - b);
    const at = (k: number) =>
      l[Math.min(l.length - 1, Math.max(0, Math.round(k * (l.length - 1))))];
    return [at(0.08), at(0.92)];
  };
  const [w, e] = mid(use.map((c) => c.lon));
  const [s, n] = mid(use.map((c) => c.lat));
  const x = Math.max(1, (e - w) * 0.1);
  const y = Math.max(0.7, (n - s) * 0.1);
  return [w - x, s - y, e + x, n + y];
}

/** Square miles under estimates of at least `inch`. */
export function areaMi2(d: HailDay, cells: Cell[], inch = 1) {
  const km = d.step * 111.2;
  let a = 0;
  for (const c of cells)
    if (c.inch >= inch) a += km * km * Math.cos((c.lat * Math.PI) / 180);
  return Math.round(a * 0.3861);
}

export type Town = {
  name: string;
  st: string;
  pop: number;
  inch: number;
  hour: number;
};

/** Towns (15,000 people or more) under an estimate of at least `inch`, biggest town first. */
export function townsHit(
  d: HailDay,
  cities: [number, number, number, string, string][],
  inch = 1,
  max = 6,
): Town[] {
  const at = new Map<number, [number, number]>();
  const c = d.cells;
  const W = 4000;
  for (let i = 0; i + 3 < c.length; i += 4)
    if (c[i + 2] / 254 >= inch - 0.001)
      at.set(c[i] * W + c[i + 1], [c[i + 2] / 254, c[i + 3]]);
  const out: Town[] = [];
  for (const [lat, lon, pop, name, st] of cities) {
    const r = Math.floor((d.lat0 - lat) / d.step);
    const k = Math.floor((lon - d.lon0) / d.step);
    const hit = at.get(r * W + k);
    if (hit) out.push({ name, st, pop, inch: hit[0], hour: hit[1] });
  }
  return out.sort((a, b) => b.pop - a.pop).slice(0, max);
}

/** The local clock time of an hour into the convective day, in a US zone. */
export function clockAt(start: string, hour: number, tz = "America/Chicago") {
  const t = new Date(Date.parse(start) + hour * 3600_000);
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: tz,
  }).format(t);
}
