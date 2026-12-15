import type { Report } from "./reports";

/** Radius in map units: bigger hail, stronger wind and every tornado read at a glance. */
export function markerRadius(r: Pick<Report, "kind" | "mag" | "unit">): number {
  const m = r.mag ?? 0;
  switch (r.kind) {
    case "tornado":
      return 8;
    case "funnel":
      return 5.5;
    case "hail": {
      // Inches: pea 0.25, quarter 1, golf ball 1.75, baseball 2.75, softball 4+.
      return 3.6 + Math.min(4.4, Math.max(0, m) * 1.45);
    }
    case "wind": {
      // Gusts from 50 mph up; a 100 mph report is the biggest dot.
      const mph = r.unit.toUpperCase() === "MPH" ? m : 0;
      return 3.6 + Math.min(4.4, Math.max(0, mph - 45) / 12);
    }
    default:
      return 4.4;
  }
}

/** A report's identity, so a refresh can tell which ones just arrived. */
export const reportKey = (r: Pick<Report, "kind" | "lat" | "lon" | "valid">) =>
  `${r.kind}|${r.lat.toFixed(3)}|${r.lon.toFixed(3)}|${r.valid}`;

/** Delay in ms before the nth marker drops, capped so a busy day still finishes in under a second. */
export const dropDelay = (i: number, total: number) =>
  Math.round((i * Math.min(14, 900 / Math.max(1, total))) % 1000);
