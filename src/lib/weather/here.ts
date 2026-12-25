import {
  bundleOf,
  gridOf,
  NO_FORECAST,
  pointsUrl,
  type Grid,
  type PeriodsJson,
  type PointJson,
} from "./bundle";
import { snap } from "./geo";
import type { PlaceInfo, WeatherBundle } from "./types";

/**
 * A place's forecast, asked from the browser (free limits, 2026-12-22). NWS lets browsers ask it
 * directly, and this was the busiest thing the server did: two big answers read, trimmed and sent
 * on for every place, on every page that shows the weather. If NWS is blocked, slow or having a
 * moment, /api/weather answers instead.
 */
const KEY = "sswx-nws-grid";
/** Grid points move only when NWS redraws its grid. */
const KEEP_MS = 7 * 86400_000;
const PLACES = 12;
const WAIT_MS = 9000;

type Saved = Record<string, Grid & { at: number }>;
const saved = (): Saved => {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return s && typeof s === "object" ? (s as Saved) : {};
  } catch {
    return {};
  }
};

const forget = (k: string) => {
  try {
    const { [k]: gone, ...rest } = saved();
    if (gone) localStorage.setItem(KEY, JSON.stringify(rest));
  } catch {
    /* nothing kept */
  }
};

/** NWS doesn't cover this point (outside the U.S.): asking our server won't change that. */
class Nowhere extends Error {}

const nws = async <T>(url: string, signal?: AbortSignal): Promise<T> => {
  const wait = AbortSignal.timeout(WAIT_MS);
  const r = await fetch(url, {
    headers: { Accept: "application/geo+json" },
    signal: signal ? AbortSignal.any([signal, wait]) : wait,
  });
  if (r.status === 404 && url.includes("/points/"))
    throw new Nowhere(NO_FORECAST);
  if (!r.ok) throw new Error(`National Weather Service error ${r.status}`);
  return r.json() as Promise<T>;
};

const asking = new Map<string, Promise<Grid>>();

/** The place's grid point: remembered on the phone for a week, and asked once however many ask. */
function gridAt(lat: number, lon: number): Promise<Grid> {
  const k = `${lat},${lon}`;
  const hit = saved()[k];
  if (hit && Date.now() - hit.at < KEEP_MS) return Promise.resolve(hit);
  let p = asking.get(k);
  if (!p) {
    p = nws<PointJson>(pointsUrl(lat, lon)).then((j) => {
      const g = gridOf(j, lat, lon);
      try {
        const all = { ...saved(), [k]: { ...g, at: Date.now() } };
        const newest = Object.entries(all)
          .sort((a, b) => b[1].at - a[1].at)
          .slice(0, PLACES);
        localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(newest)));
      } catch {
        /* Private mode or full: asked again next time. */
      }
      return g;
    });
    asking.set(k, p);
    p.finally(() => asking.delete(k)).catch(() => {});
  }
  return p;
}

const ours = async (
  lat: number,
  lon: number,
  signal?: AbortSignal,
): Promise<WeatherBundle> => {
  const r = await fetch(`/api/weather?lat=${lat}&lon=${lon}`, { signal });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.error ?? "Weather data is unavailable");
  return body as WeatherBundle;
};

async function direct<T>(
  lat: number,
  lon: number,
  signal: AbortSignal | undefined,
  read: (g: Grid) => Promise<T> | T,
  fallback: (w: WeatherBundle) => T,
): Promise<T> {
  const [sLat, sLon] = snap(lat, lon);
  try {
    return await read(await gridAt(sLat, sLon));
  } catch (e) {
    if (e instanceof Nowhere || signal?.aborted) throw e;
    // NWS may have redrawn its grid since this phone saved it: looked up again next time.
    forget(`${sLat},${sLon}`);
    return fallback(await ours(sLat, sLon, signal));
  }
}

/** Seven days, the next 48 hours, every hour of the week, and where it is. */
export const weatherAt = (lat: number, lon: number, signal?: AbortSignal) =>
  direct<WeatherBundle>(
    lat,
    lon,
    signal,
    async (g) => {
      const [daily, hourly] = await Promise.all([
        nws<PeriodsJson>(g.daily, signal),
        nws<PeriodsJson>(g.hourly, signal),
      ]);
      return bundleOf(g.place, daily, hourly, 48, true);
    },
    (w) => w,
  );

/** Only what the place is called and which NWS office covers it. */
export const placeAt = (lat: number, lon: number, signal?: AbortSignal) =>
  direct<PlaceInfo>(
    lat,
    lon,
    signal,
    (g) => g.place,
    (w) => w.place,
  );
