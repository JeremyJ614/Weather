/**
 * The sun's path across your sky as a dome (W6-18, Daylight Tracker). Pure geometry: sample the sun
 * every ten minutes through a day, keep what is above the horizon and project each altitude and
 * azimuth onto a tilted dome, north at the back, south at the front. Tested.
 */
import { sunPosition, type SkyPosition } from "./astro";

export type DomePoint = { x: number; y: number; alt: number; az: number };

/** The dome's shape: how high it stands against how deep its floor looks. */
export const RISE = 0.78;
export const DEPTH = 0.27;

/** A sky position as a point in a dome of radius `r` centred on the middle of its floor at (0, 0). */
export function project(
  alt: number,
  az: number,
  r: number,
): { x: number; y: number } {
  const a = (alt * Math.PI) / 180;
  const z = (az * Math.PI) / 180;
  return {
    x: r * Math.cos(a) * Math.sin(z),
    y: -r * RISE * Math.sin(a) - r * DEPTH * Math.cos(a) * Math.cos(z),
  };
}

/**
 * Local solar midnight of a date (YYYY-MM-DD) at a longitude, in ms. Longitude alone is enough:
 * the sampled day only has to contain one whole sunrise to sunset.
 */
export function solarMidnight(ymd: string, lon: number): number {
  return Date.parse(`${ymd}T12:00:00Z`) - 12 * 3600_000 - (lon / 15) * 3600_000;
}

/** The sun through one day, every `step` minutes, with its position on the dome. */
export function dayTrack(
  ymd: string,
  lat: number,
  lon: number,
  r: number,
  step = 10,
): (DomePoint & { t: number })[] {
  const t0 = solarMidnight(ymd, lon);
  const out: (DomePoint & { t: number })[] = [];
  for (let m = 0; m <= 1440; m += step) {
    const t = t0 + m * 60_000;
    const p: SkyPosition = sunPosition(new Date(t), lat, lon);
    out.push({
      t,
      alt: p.altitude,
      az: p.azimuth,
      ...project(p.altitude, p.azimuth, r),
    });
  }
  return out;
}

/** The part of a track above the horizon (the arc). */
export const above = <T extends { alt: number }>(track: T[]) =>
  track.filter((p) => p.alt >= 0);

/** An SVG path through points. */
export function pathOf(
  pts: { x: number; y: number }[],
  cx = 0,
  cy = 0,
): string {
  return pts
    .map(
      (p, i) =>
        `${i ? "L" : "M"}${(cx + p.x).toFixed(1)},${(cy + p.y).toFixed(1)}`,
    )
    .join("");
}

/** The two solstice dates of a year as (high sun, low sun) for the hemisphere of `lat`. */
export function solstices(
  year: number,
  lat: number,
): { high: string; low: string } {
  const jun = `${year}-06-21`;
  const dec = `${year}-12-21`;
  return lat >= 0 ? { high: jun, low: dec } : { high: dec, low: jun };
}

/** The sun's highest altitude of a day (degrees). */
export function peakAltitude(track: { alt: number }[]) {
  return Math.max(...track.map((p) => p.alt));
}

/** Compass point (16 wind) for an azimuth. */
export function compass(az: number) {
  const names = [
    "N",
    "NNE",
    "NE",
    "ENE",
    "E",
    "ESE",
    "SE",
    "SSE",
    "S",
    "SSW",
    "SW",
    "WSW",
    "W",
    "WNW",
    "NW",
    "NNW",
  ];
  return names[Math.round((((az % 360) + 360) % 360) / 22.5) % 16];
}
