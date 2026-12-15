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
  a: number[],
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
