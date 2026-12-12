import { sunPosition } from "@/lib/sky/astro";
import { bestPair, type SkyHour } from "@/lib/sky/score";
import type { Box } from "./kit";
import { rng } from "./skyart";

/** A star on a disc of radius 1 (`mw` for the faint ones that make up the Milky Way band). */
export type Star = {
  x: number;
  y: number;
  mag: number;
  ph: number;
  mw: boolean;
};

/**
 * A steady field of stars: a few bright, many faint (the real spread of brightness), and a
 * crowd of tiny ones along a band for the Milky Way. The same field for the same seed.
 */
export function starField(seed = 3, n = 3000, band = 1100): Star[] {
  const r = rng(seed);
  const out: Star[] = [];
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r());
    out.push({
      x: Math.cos(a) * d,
      y: Math.sin(a) * d,
      mag: 6.5 - 5.9 * Math.pow(r(), 4.5),
      ph: r(),
      mw: false,
    });
  }
  const tilt = -0.5;
  const gauss = () => (r() + r() + r() + r() - 2) * 0.5;
  for (let i = 0; i < band; i++) {
    const t = (r() * 2 - 1) * 0.98;
    const off = gauss() * 0.2;
    const x = t * Math.cos(tilt) - off * Math.sin(tilt);
    const y = t * Math.sin(tilt) + off * Math.cos(tilt);
    if (x * x + y * y > 1) continue;
    out.push({ x, y, mag: 5.0 + 1.7 * r(), ph: r(), mw: true });
  }
  return out;
}

/**
 * The faintest star the eye can pick out, from how dark the sky is, how clean the air is, how
 * much the moon washes it and how much cloud there is (each 0 to 1, cloud as a share).
 */
export function limitMag(
  dark: number,
  air: number,
  moon: number,
  cloud: number,
) {
  const k = (v: number) => Math.min(1, Math.max(0, v));
  return (
    1.2 +
    5.4 * k(dark) * Math.pow(k(air), 0.7) * k(moon) * (1 - 0.85 * k(cloud))
  );
}

/** Where a compass bearing and height land in a window that faces south (east at left, west at right, 40 to 320 degrees). */
export function skyXY(az: number, alt: number, w: Box, horizonY: number) {
  return {
    x: w.x + w.w * ((az - 40) / 280),
    y: horizonY - (alt / 75) * (horizonY - w.y),
    inView: az >= 40 && az <= 320 && alt > 0.3,
  };
}

/**
 * The best moment of the night: the best two dark hours in a row (their average score), or the
 * best single hour when no two dark hours follow each other.
 */
export function bestMoment(hours: SkyHour[], lat: number, lon: number) {
  const dark = (at: Date) =>
    sunPosition(new Date(at.getTime() + 1_800_000), lat, lon).altitude <= -12;
  const pair = bestPair(hours, dark);
  if (pair) {
    const t = pair.start.getTime();
    return {
      score: pair.score,
      start: pair.start,
      end: new Date(t + 7_200_000),
      mid: new Date(t + 3_600_000),
    };
  }
  let peak: SkyHour | null = null;
  for (const h of hours) if (!peak || h.score > peak.score) peak = h;
  if (!peak) return null;
  const t = peak.at.getTime();
  return {
    score: peak.score,
    start: peak.at,
    end: new Date(t + 3_600_000),
    mid: new Date(t + 1_800_000),
  };
}

/** The last time the sun went down at a place before `at` (that moment itself when the sun is already down at `at`'s sunset). */
export function lastSunset(at: Date, lat: number, lon: number) {
  const t = at.getTime();
  // Walk back to the last moment the sun was up, then to the edge of it.
  for (let m = 0; m <= 18 * 60; m += 10) {
    if (sunPosition(new Date(t - m * 60_000), lat, lon).altitude > 0) {
      let lo = t - m * 60_000;
      let hi = lo + 10 * 60_000;
      for (let i = 0; i < 10; i++) {
        const mid = (lo + hi) / 2;
        if (sunPosition(new Date(mid), lat, lon).altitude > 0) lo = mid;
        else hi = mid;
      }
      return Math.min(t, hi);
    }
  }
  return t;
}
