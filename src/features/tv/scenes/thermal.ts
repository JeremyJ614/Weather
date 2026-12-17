"use client";

import { useEffect, useState } from "react";
import { dataFetch, latest } from "@/lib/data/branch";

export type Grid = {
  lat0: number;
  dlat: number;
  lon0: number;
  dlon: number;
  ny: number;
  nx: number;
};
export type Thermal = {
  run: string;
  built: string;
  plunge: Grid & {
    days: {
      valid: string;
      t: number[];
      u: number[];
      v: number[];
      z: number[];
    }[];
  };
  dome: Grid & { days: { valid: string; z: number[]; t: number[] }[] };
  cities: {
    name: string;
    lat: number;
    lon: number;
    days: { hi: number; t850: number }[];
  }[];
};
export const THERMAL_CITIES = [
  "Seattle",
  "Portland",
  "Boise",
  "Billings",
  "San Francisco",
  "Los Angeles",
  "Las Vegas",
  "Phoenix",
  "Salt Lake City",
  "Denver",
  "Albuquerque",
  "Fargo",
  "Minneapolis",
  "Omaha",
  "Kansas City",
  "Oklahoma City",
  "Dallas",
  "Houston",
  "San Antonio",
  "Chicago",
  "Detroit",
  "St. Louis",
  "Nashville",
  "New Orleans",
  "Atlanta",
  "Miami",
  "Charlotte",
  "Washington",
  "New York",
  "Boston",
  "Buffalo",
  "Duluth",
  "Bismarck",
];

let memo: Promise<Thermal | null> | null = null;
/** The GFS fields for the Polar Plunge and Heat Dome (scripts/thermal.py, on the data branch). */
export function useThermal() {
  const [d, setD] = useState<Thermal | null | undefined>(undefined);
  useEffect(() => {
    memo ??= latest()
      .then((l) =>
        l?.thermal
          ? dataFetch(l, "thermal/thermal.json").then(
              (r) => r.json() as Promise<Thermal>,
            )
          : null,
      )
      .catch(() => null);
    let on = true;
    memo.then((x) => on && setD(x));
    return () => {
      on = false;
    };
  }, []);
  return d;
}

/** Bilinear value of a field at a place (NaN off the grid). Longitudes wrap on a whole globe. */
export function sample(
  g: Grid,
  a: ArrayLike<number>,
  lat: number,
  lon: number,
  wrap = false,
) {
  const fy = (lat - g.lat0) / g.dlat;
  let fx = (lon - g.lon0) / g.dlon;
  if (wrap) fx = ((fx % g.nx) + g.nx) % g.nx;
  if (fy < 0 || fy > g.ny - 1 || fx < 0 || (!wrap && fx > g.nx - 1)) return NaN;
  const y0 = Math.min(g.ny - 2, Math.floor(fy));
  const x0 = Math.floor(fx);
  const x1 = wrap ? (x0 + 1) % g.nx : Math.min(g.nx - 1, x0 + 1);
  const ty = fy - y0;
  const tx = fx - x0;
  const v = (y: number, x: number) => a[y * g.nx + x];
  return (
    (v(y0, x0) * (1 - tx) + v(y0, x1) * tx) * (1 - ty) +
    (v(y0 + 1, x0) * (1 - tx) + v(y0 + 1, x1) * tx) * ty
  );
}

export const rgb = (h: string) =>
  [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export const dayName = (iso: string) =>
  new Date(Date.parse(iso) - 6 * 3600_000).toLocaleDateString("en-US", {
    weekday: "long",
    timeZone: "UTC",
  });

/**
 * Catmull-Rom upsampling of a row-major ny × nx field by `f`, so a coarse model grid can be
 * drawn and contoured smoothly in the browser. Returns the new field and its size.
 */
export function upsample(
  a: ArrayLike<number>,
  nx: number,
  ny: number,
  f: number,
  wrap = false,
) {
  const w = wrap ? nx * f : (nx - 1) * f + 1;
  const h = (ny - 1) * f + 1;
  const out = new Float32Array(w * h);
  const at = (y: number, x: number) =>
    a[
      Math.max(0, Math.min(ny - 1, y)) * nx +
        (wrap ? (x + nx) % nx : Math.max(0, Math.min(nx - 1, x)))
    ];
  const cr = (p0: number, p1: number, p2: number, p3: number, t: number) =>
    p1 +
    0.5 *
      t *
      (p2 -
        p0 +
        t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
  for (let Y = 0; Y < h; Y++) {
    const y = Math.min(ny - 2, Math.floor(Y / f));
    const ty = Y / f - y;
    for (let X = 0; X < w; X++) {
      const x = wrap ? Math.floor(X / f) : Math.min(nx - 2, Math.floor(X / f));
      const tx = X / f - x;
      const row = (yy: number) =>
        cr(at(yy, x - 1), at(yy, x), at(yy, x + 1), at(yy, x + 2), tx);
      out[Y * w + X] = cr(row(y - 1), row(y), row(y + 1), row(y + 2), ty);
    }
  }
  return { v: out, w, h };
}
