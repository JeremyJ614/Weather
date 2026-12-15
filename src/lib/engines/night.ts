/**
 * Night Tornado Danger (W2-19), the pure part. Tornadoes after dark kill about twice as many
 * people per tornado as daytime ones (Ashley 2007, 2008), and mobile homes account for a large
 * share of tornado deaths though they hold a small share of homes. Impact = tornado ingredients
 * × a night factor × the county's vulnerability.
 */
import { sunPosition } from "@/lib/sky/astro";

/** 1 in daylight, 1.5 after dark, 2.2 in sleeping hours (11 PM to 6 AM local solar time). */
export function nightFactor(when: Date, lat: number, lon: number) {
  const alt = sunPosition(when, lat, lon).altitude;
  if (alt > -6) return 1; // twilight still light enough to see
  const solar =
    (when.getUTCHours() + when.getUTCMinutes() / 60 + lon / 15 + 24) % 24;
  return solar >= 23 || solar < 6 ? 2.2 : 1.5;
}

/** 0.4 to about 4: mobile home share (percent) and people per square mile. */
export function vulnerability(mobilePct: number, pop: number, sqmi: number) {
  const dens = pop / Math.max(1, sqmi);
  const people = Math.min(
    2,
    Math.max(0.4, 0.5 + 0.5 * Math.log10(Math.max(1, dens))),
  );
  return (1 + mobilePct / 15) * people;
}

/** Tornado ingredients (STP) capped at 4, scaled to about 0 to 1, times night and vulnerability. */
export const impactOf = (stp: number, night: number, vuln: number) =>
  Math.min(1, stp / 4) * night * vuln;

export const NIGHT_LEVELS = [
  "Lower Impact",
  "Elevated Impact",
  "High Impact",
  "Extreme Impact",
];
