import { useMemo } from "react";
import { hourAt } from "@/lib/sky/hours";
import { nextSunEvent, nightWindow, sunPosition } from "@/lib/sky/astro";
import { skyScore, type SkyInputs } from "@/lib/sky/score";
import { glowFactors, glowScore } from "@/lib/engines/outdoor";
import { useFeed } from "../../core";

/**
 * What the sky videos (Z2 17 and 18) read: a place's hourly clouds, humidity, rain and visibility
 * (the same feed as the Star Gazing page), the hour-by-hour sky score and tonight's window, and
 * the colors of a sunset from the same glow factors the Extras sunset engine uses.
 */
export type SkyHourly = {
  time: string[];
  cloud_cover: number[];
  cloud_cover_low: number[];
  cloud_cover_mid: number[];
  cloud_cover_high: number[];
  relative_humidity_2m: number[];
  precipitation: number[];
  visibility: (number | null)[];
};

export function useSky(lat: number, lon: number) {
  const sky = useFeed<{ hourly: SkyHourly }>(
    `/api/sky/here?lat=${lat}&lon=${lon}`,
    1_800_000,
  );
  const zone = useFeed<{ place?: { timeZone?: string } }>(
    `/api/weather?lat=${lat}&lon=${lon}&hours=24`,
    1_800_000,
  );
  const tz = zone.data?.place?.timeZone;
  return {
    hourly: sky.data?.hourly ?? null,
    tz:
      tz ??
      (typeof Intl !== "undefined"
        ? Intl.DateTimeFormat().resolvedOptions().timeZone
        : "UTC"),
    failed: sky.failed,
    ready: !!sky.data,
  };
}

const num = (v: number | null | undefined, d = 0) =>
  typeof v === "number" && Number.isFinite(v) ? v : d;

/** The sky inputs for hour `i` of the feed. */
export function inputsAt(
  h: SkyHourly,
  i: number,
  lat: number,
  lon: number,
): SkyInputs {
  return {
    at: hourAt(h.time[i]),
    lat,
    lon,
    cloud: num(h.cloud_cover[i]),
    low: num(h.cloud_cover_low[i]),
    mid: num(h.cloud_cover_mid[i]),
    high: num(h.cloud_cover_high[i]),
    rh: num(h.relative_humidity_2m[i], 60),
    precip: num(h.precipitation[i]),
    vis: h.visibility[i] ?? null,
  };
}

/** Tonight's hours with their star gazing score, and the window the night spans. */
export function tonight(h: SkyHourly, lat: number, lon: number, now: Date) {
  const win = nightWindow(lat, lon, now);
  const hours: { at: Date; i: number; score: number }[] = [];
  h.time.forEach((t, i) => {
    const at = hourAt(t);
    // An hour belongs to the night when it starts inside it (or the one before it ends).
    if (at.getTime() + 3_600_000 <= win.start.getTime() || at >= win.end)
      return;
    hours.push({ at, i, score: skyScore(inputsAt(h, i, lat, lon)).score });
  });
  return { win, hours };
}

/** The clouds and air at one moment, blended between the two hours around it. */
export function blendAt(h: SkyHourly, when: Date, lat: number, lon: number) {
  const t = when.getTime();
  let i = 0;
  while (i < h.time.length - 2 && hourAt(h.time[i + 1]).getTime() <= t) i++;
  const a = inputsAt(h, i, lat, lon);
  const b = inputsAt(h, Math.min(h.time.length - 1, i + 1), lat, lon);
  const k = Math.min(
    1,
    Math.max(
      0,
      (t - a.at.getTime()) / Math.max(1, b.at.getTime() - a.at.getTime()),
    ),
  );
  const m = (x: number, y: number) => x + (y - x) * k;
  // Rain in the two hours before counts for the clean air that follows.
  const rained = [i - 1, i, i + 1].some(
    (j) => j >= 0 && j < h.time.length && num(h.precipitation[j]) > 0.1,
  );
  return {
    low: m(a.low ?? 0, b.low ?? 0),
    mid: m(a.mid ?? 0, b.mid ?? 0),
    high: m(a.high ?? 0, b.high ?? 0),
    cloud: m(a.cloud, b.cloud),
    rh: m(a.rh, b.rh),
    rained,
  };
}

/**
 * The next sunset and how colorful it is likely to be: the Extras sunset engine's factors at
 * the place, from the clouds and air at that hour. (The clear horizon toward the sun is read
 * from the low and mid cloud overhead; the model's own look along that line is not on hand.)
 */
export function sunsetGlow(h: SkyHourly, lat: number, lon: number, now: Date) {
  const when = nextSunEvent("sunset", lat, lon, now);
  if (!when) return null;
  const x = blendAt(h, when, lat, lon);
  const factors = glowFactors({
    low: x.low,
    mid: x.mid,
    high: x.high,
    path: [Math.min(100, 0.7 * x.low + 0.3 * x.mid)],
    aot: 0,
    rh: x.rh,
    rained: x.rained,
  });
  return { when, x, factors, score: glowScore(factors) };
}

export function useTonight(h: SkyHourly | null, lat: number, lon: number) {
  return useMemo(
    () => (h && h.time.length > 24 ? tonight(h, lat, lon, new Date()) : null),
    [h, lat, lon],
  );
}

/** The moment the sun is 6 degrees up in the hours before `sunset`: golden hour begins. */
export function goldenStart(sunset: Date, lat: number, lon: number) {
  for (let m = 20; m <= 240; m += 5) {
    const at = new Date(sunset.getTime() - m * 60_000);
    if (sunPosition(at, lat, lon).altitude >= 6) return at;
  }
  return null;
}

/** A clock time in a place's own zone, like 4:57 PM. */
export const clock = (d: Date, tz: string) =>
  new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour: "numeric",
    minute: "2-digit",
  }).format(d);

/** Just the hour in a place's own zone, like 9 PM. */
export const hourOf = (d: Date, tz: string) =>
  new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric" }).format(d);
