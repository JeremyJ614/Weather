/**
 * The last forecast and alerts for the saved place, kept on the device for the offline page (W5-34).
 *
 * An outage is exactly when storms are about, so the offline page should say something useful:
 * what the forecast was, what was in effect, and how old that is. Only a short summary is kept
 * (a few hundred bytes), in localStorage, which the offline page's own inline script can read with
 * no network and no app code. It is replaced, never grown, and cleared on sign out of the device by
 * clearing site data. Alerts are shown there with their age and never as current.
 */
import type { WeatherBundle } from "@/lib/weather/types";

export const SNAP_KEY = "sswx-offline-snapshot";
/** The forecast changes slowly: refresh it after this long; alerts are asked for each run. */
export const WEATHER_STALE_MS = 15 * 60_000;

export type SnapHour = {
  t: string;
  temp: number;
  pop: number | null;
  short: string;
};
export type SnapDay = {
  name: string;
  temp: number;
  pop: number | null;
  short: string;
};
export type SnapAlert = {
  event: string;
  headline: string;
  severity: string;
  expires: string | null;
};
export type Snapshot = {
  v: 1;
  place: { label: string; lat: number; lon: number; tz: string };
  weather?: { at: number; hours: SnapHour[]; days: SnapDay[] };
  alerts?: { at: number; list: SnapAlert[] };
};

export function readSnapshot(): Snapshot | null {
  try {
    const v = JSON.parse(localStorage.getItem(SNAP_KEY) ?? "") as Snapshot;
    return v && v.v === 1 && v.place ? v : null;
  } catch {
    return null;
  }
}

function write(s: Snapshot) {
  try {
    localStorage.setItem(SNAP_KEY, JSON.stringify(s));
  } catch {
    /* private mode or full: the offline page then says nothing was saved */
  }
}

/** A forecast bundle cut down to what the offline page shows: the next eight hours and four periods. */
export function summarize(w: WeatherBundle): NonNullable<Snapshot["weather"]> {
  const now = Date.now() - 3600_000;
  return {
    at: Date.now(),
    hours: w.hourly
      .filter((h) => Date.parse(h.start) >= now)
      .slice(0, 8)
      .map((h) => ({ t: h.start, temp: h.temp, pop: h.pop, short: h.short })),
    days: w.daily
      .slice(0, 4)
      .map((p) => ({ name: p.name, temp: p.temp, pop: p.pop, short: p.short })),
  };
}

/** Refresh the saved copy for a place; each part that cannot be fetched keeps its last copy. */
export async function keepSnapshot(place: {
  label: string;
  lat: number;
  lon: number;
}) {
  const prior = readSnapshot();
  const same =
    prior && prior.place.lat === place.lat && prior.place.lon === place.lon;
  const next: Snapshot = {
    v: 1,
    place: {
      label: place.label,
      lat: place.lat,
      lon: place.lon,
      tz: same ? prior.place.tz : "",
    },
    weather: same ? prior.weather : undefined,
    alerts: same ? prior.alerts : undefined,
  };
  const stale =
    !next.weather || Date.now() - next.weather.at > WEATHER_STALE_MS;
  const q = `lat=${place.lat}&lon=${place.lon}`;
  const [w, a] = await Promise.all([
    stale
      ? fetch(`/api/weather?${q}`)
          .then((r) => (r.ok ? (r.json() as Promise<WeatherBundle>) : null))
          .catch(() => null)
      : Promise.resolve(null),
    fetch(`/api/warnings/point?${q}`)
      .then((r) =>
        r.ok ? (r.json() as Promise<{ alerts: SnapAlert[] }>) : null,
      )
      .catch(() => null),
  ]);
  if (w) {
    next.weather = summarize(w);
    next.place.tz = w.place.timeZone;
  }
  if (a) next.alerts = { at: Date.now(), list: a.alerts };
  write(next);
}
