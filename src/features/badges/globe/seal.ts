import { moonIllumination, moonPosition, sunPosition } from "@/lib/sky/astro";
import { tidy, type Sealed } from "./sealed";

/**
 * The real weather of the minute a badge was earned, asked by the member's own device from
 * Open-Meteo (free, no key), one request a day of awards. The database then keeps it with the
 * award for good (`seal_badge`).
 */
export type SealPlace = { label: string; lat: number; lon: number };

/** "Dayton, OH" from a profile as a place, or null when there is no such city. */
export async function findPlace(
  text: string,
  signal?: AbortSignal,
): Promise<SealPlace | null> {
  const r = await fetch(`/api/geo/search?q=${encodeURIComponent(text)}`, {
    signal,
  });
  if (!r.ok) return null;
  const { places } = (await r.json()) as {
    places?: { name: string; st: string; lat: number; lon: number }[];
  };
  const p = places?.[0];
  return p ? { label: `${p.name}, ${p.st}`, lat: p.lat, lon: p.lon } : null;
}

const HOURLY = [
  "weather_code",
  "temperature_2m",
  "cloud_cover",
  "precipitation",
  "snowfall",
  "wind_speed_10m",
  "wind_gusts_10m",
  "wind_direction_10m",
] as const;
type Hours = { time: string[] } & Record<
  (typeof HOURLY)[number],
  (number | null)[]
>;

/** Days older than a week come from the archive, newer ones from the forecast's own memory. */
export const inArchive = (day: string, now = Date.now()) =>
  now - Date.parse(`${day}T00:00:00Z`) > 8 * 86400_000;
export function weatherUrl(day: string, p: SealPlace, old = inArchive(day)) {
  return `https://${old ? "archive-api" : "api"}.open-meteo.com/v1/${old ? "archive" : "forecast"}?latitude=${p.lat.toFixed(2)}&longitude=${p.lon.toFixed(2)}&hourly=${HOURLY.join(",")}&start_date=${day}&end_date=${day}&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=GMT`;
}

/** One award's hour out of a day of weather. Null when the hour isn't there yet. */
export function sealFrom(h: Hours, at: string, p: SealPlace): Sealed | null {
  const when = new Date(at);
  const i = h.time.indexOf(`${when.toISOString().slice(0, 13)}:00`);
  const v = (k: (typeof HOURLY)[number]) => h[k]?.[i] ?? null;
  const temp = v("temperature_2m");
  const code = v("weather_code");
  if (i < 0 || temp == null || code == null) return null;
  const moon = moonPosition(when, p.lat, p.lon);
  const wind = v("wind_speed_10m") ?? 0;
  return tidy({
    at,
    place: p.label,
    sun: sunPosition(when, p.lat, p.lon).altitude,
    moon: [
      moon.altitude,
      ((moon.azimuth % 360) + 360) % 360,
      moonIllumination(when).phase,
    ],
    code,
    temp,
    cloud: v("cloud_cover") ?? 0,
    rain: v("precipitation") ?? 0,
    snow: v("snowfall") ?? 0,
    wind,
    gust: v("wind_gusts_10m") ?? wind,
    dir: v("wind_direction_10m") ?? 0,
  });
}

/** Seals a list of awards: badge id → its weather. Days that can't be read are left for next time. */
export async function sealAll(
  awards: { id: string; at: string }[],
  place: SealPlace,
  signal?: AbortSignal,
): Promise<Map<string, Sealed>> {
  const days = new Map<string, { id: string; at: string }[]>();
  for (const a of awards) {
    const d = new Date(a.at).toISOString().slice(0, 10);
    days.set(d, [...(days.get(d) ?? []), a]);
  }
  const out = new Map<string, Sealed>();
  // Never more than two weeks of days on one visit: the rest wait for the next.
  for (const [day, list] of [...days].slice(0, 14)) {
    // The other service has the same hours for most days: asked when the first doesn't answer.
    for (const old of [inArchive(day), !inArchive(day)]) {
      try {
        const r = await fetch(weatherUrl(day, place, old), {
          signal: AbortSignal.any([
            AbortSignal.timeout(9000),
            ...(signal ? [signal] : []),
          ]),
        });
        if (!r.ok) continue;
        const { hourly } = (await r.json()) as { hourly?: Hours };
        if (!hourly?.time) continue;
        let got = 0;
        for (const a of list) {
          const s = sealFrom(hourly, a.at, place);
          if (s) {
            out.set(a.id, s);
            got++;
          }
        }
        if (got) break;
      } catch (e) {
        if (signal?.aborted) throw e;
      }
    }
  }
  return out;
}
