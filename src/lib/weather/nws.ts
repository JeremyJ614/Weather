import "server-only";
import {
  bundleOf,
  gridOf,
  NO_FORECAST,
  pointsUrl,
  type PeriodsJson,
  type PointJson,
} from "./bundle";
import { snap } from "./geo";
import type { WeatherBundle } from "./types";
import { placeCache } from "@/lib/net/cache";

// NWS asks every app to identify itself.
const HEADERS = {
  "User-Agent": "StormSync Weather (https://weather.sswx.space)",
  Accept: "application/geo+json",
};

export class UpstreamError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function nws<T>(url: string, revalidate: number): Promise<T> {
  const res = await fetch(url, { headers: HEADERS, ...placeCache(revalidate) });
  if (res.status === 404) {
    throw new UpstreamError(NO_FORECAST, 404);
  }
  if (!res.ok)
    throw new UpstreamError(
      `National Weather Service error ${res.status}`,
      502,
    );
  return res.json() as Promise<T>;
}

/** Forecast for a place: daily periods (7 days), the next 48 hours (up to the whole week when asked), and where it is. */
export async function getWeather(
  lat: number,
  lon: number,
  hours = 48,
): Promise<WeatherBundle> {
  const [sLat, sLon] = snap(lat, lon);
  // Grid points move only when NWS redraws its grid; forecasts update about hourly.
  const grid = gridOf(
    await nws<PointJson>(pointsUrl(sLat, sLon), 7 * 86400),
    sLat,
    sLon,
  );
  const [daily, hourly] = await Promise.all([
    nws<PeriodsJson>(grid.daily, 900),
    nws<PeriodsJson>(grid.hourly, 900),
  ]);
  return bundleOf(grid.place, daily, hourly, hours);
}

type ZipJson = {
  places: {
    "place name": string;
    "state abbreviation": string;
    latitude: string;
    longitude: string;
  }[];
};

/** ZIP code to a snapped point and a "City, ST" label. */
export async function lookupZip(zip: string) {
  const res = await fetch(`https://api.zippopotam.us/us/${zip}`, {
    next: { revalidate: 30 * 86400 },
  });
  if (res.status === 404)
    throw new UpstreamError("That ZIP code was not found", 404);
  if (!res.ok) throw new UpstreamError(`ZIP lookup error ${res.status}`, 502);
  const first = ((await res.json()) as ZipJson).places[0];
  if (!first) throw new UpstreamError("That ZIP code was not found", 404);
  const [lat, lon] = snap(Number(first.latitude), Number(first.longitude));
  return {
    lat,
    lon,
    label: `${first["place name"]}, ${first["state abbreviation"]}`,
  };
}
