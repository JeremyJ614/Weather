import { askWeather } from "@/features/weather/useWeather";
import { kindFor, type Kind } from "@/features/weather/kinds";

/**
 * What the sky over a place is doing for the next few hours. Kept for this visit, so walking from
 * page to page asks the Weather Service nothing: once an hour at most, from the phone itself.
 */
export type SkyHour = { at: number; kind: Kind; wind: number };
const KEY = "sswx-sky";
const KEEP = 60 * 60_000;
type Kept = { k: string; got: number; hours: SkyHour[] };

/** "5 to 10 mph" is 10. */
const mph = (s: string) => Math.max(0, ...(s.match(/\d+/g) ?? []).map(Number));

export async function skyHours(lat: number, lon: number): Promise<SkyHour[]> {
  const k = `${lat},${lon}`;
  try {
    const old = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Kept;
    if (old?.k === k && Date.now() - old.got < KEEP) return old.hours;
  } catch {}
  const w = await askWeather(lat, lon);
  const hours = w.hourly.slice(0, 26).map((h) => ({
    at: Date.parse(h.start),
    kind: kindFor(h.short, h.isDay),
    wind: mph(h.wind),
  }));
  try {
    const kept: Kept = { k, got: Date.now(), hours };
    sessionStorage.setItem(KEY, JSON.stringify(kept));
  } catch {}
  return hours;
}

/** The hour a moment falls in, or the nearest one there is. */
export const hourAt = (hours: SkyHour[], at: number) =>
  hours.findLast((h) => h.at <= at) ?? hours[0];
