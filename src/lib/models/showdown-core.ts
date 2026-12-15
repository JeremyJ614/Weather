/**
 * Model Showdown (W3-6), the pure part: the models in the ring, the shared grid around a city,
 * the agreement meter and the scorecard summary.
 */
export const FIGHTERS = [
  {
    key: "gfs",
    id: "gfs_seamless",
    label: "GFS",
    org: "NOAA (USA)",
    res: "13 km",
    style: "Physics",
  },
  {
    key: "ecmwf",
    id: "ecmwf_ifs",
    label: "ECMWF",
    org: "ECMWF (Europe)",
    res: "9 km",
    style: "Physics",
  },
  {
    key: "aifs",
    id: "ecmwf_aifs025_single",
    label: "AIFS",
    org: "ECMWF (Europe)",
    res: "28 km",
    style: "Artificial intelligence",
  },
  {
    key: "icon",
    id: "icon_seamless",
    label: "ICON",
    org: "DWD (Germany)",
    res: "13 km",
    style: "Physics",
  },
  {
    key: "gem",
    id: "gem_seamless",
    label: "GEM",
    org: "Environment Canada",
    res: "15 km",
    style: "Physics",
  },
] as const;
export type FighterKey = (typeof FIGHTERS)[number]["key"];
export const fighter = (k: string) => FIGHTERS.find((f) => f.key === k);

/** Rain (inches) and snow (inches) levels shared by every panel, so the maps compare fairly. */
export const SD_LEVELS = {
  rain: [0.01, 0.25, 0.5, 1, 1.5, 2, 3, 4, 6],
  snow: [0.1, 1, 2, 4, 6, 8, 12, 18, 24],
} as const;

/** A 9 by 7 grid of points around the city, 0.6 degrees apart (about the size of a state). */
export function gridAround(
  lat: number,
  lon: number,
  nx = 9,
  ny = 7,
  step = 0.6,
) {
  const pts: [number, number][] = [];
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++)
      pts.push([
        +(lat + (j - (ny - 1) / 2) * step).toFixed(2),
        +(lon + (i - (nx - 1) / 2) * step * 1.25).toFixed(2),
      ]);
  return { pts, nx, ny, step };
}

/** 0 (models far apart) to 100 (models in lockstep): one minus the spread over the mean. */
export function agreement(vals: number[]) {
  const v = vals.filter((x) => Number.isFinite(x));
  if (v.length < 2) return null;
  const mean = v.reduce((a, b) => a + b, 0) / v.length;
  if (mean < 0.05) return 100;
  const sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length);
  return Math.max(0, Math.min(100, Math.round(100 * (1 - sd / mean))));
}

export type Score = {
  model: string;
  hi_err: number | null;
  lo_err: number | null;
  precip_err: number | null;
};
/** Average miss per model: degrees for the high and low, hundredths of an inch for precipitation. */
export function record(rows: Score[]) {
  const by = new Map<
    string,
    { t: number; n: number; p: number; pn: number; days: number }
  >();
  for (const r of rows) {
    const b = by.get(r.model) ?? { t: 0, n: 0, p: 0, pn: 0, days: 0 };
    b.days++;
    for (const e of [r.hi_err, r.lo_err])
      if (e != null) {
        b.t += Math.abs(e);
        b.n++;
      }
    if (r.precip_err != null) {
      b.p += Math.abs(r.precip_err);
      b.pn++;
    }
    by.set(r.model, b);
  }
  return Object.fromEntries(
    [...by].map(([m, b]) => [
      m,
      {
        temp: b.n ? +(b.t / b.n).toFixed(1) : null,
        precip: b.pn ? +(b.p / b.pn).toFixed(2) : null,
        n: b.days,
      },
    ]),
  ) as Record<
    string,
    { temp: number | null; precip: number | null; n: number }
  >;
}
