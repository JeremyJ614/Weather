import { cToF } from "./geo";
import type { Hour, Period, PlaceInfo, WeatherBundle } from "./types";

/**
 * NWS's forecast answers in the site's own shape. Shared by the server (/api/weather) and the
 * browser (./here), which asks NWS itself so that a forecast costs the site no server time.
 */
export const pointsUrl = (lat: number, lon: number) =>
  `https://api.weather.gov/points/${lat},${lon}`;

/** What `/points` says about a place. */
export type PointJson = {
  properties: {
    gridId: string;
    forecast: string;
    forecastHourly: string;
    timeZone: string;
    radarStation: string;
    relativeLocation: { properties: { city: string; state: string } };
  };
};

type RawPeriod = {
  name: string;
  startTime: string;
  isDaytime: boolean;
  temperature: number;
  probabilityOfPrecipitation?: { value: number | null };
  windSpeed: string;
  windDirection: string;
  shortForecast: string;
  detailedForecast: string;
  dewpoint?: { value: number | null };
  relativeHumidity?: { value: number | null };
};
export type PeriodsJson = {
  properties: { periods: RawPeriod[]; updateTime?: string };
};

/** A place outside NWS's area. */
export const NO_FORECAST =
  "The National Weather Service has no forecast for this place";

/** Where a point is, and the two addresses its forecast is read from. */
export type Grid = { place: PlaceInfo; daily: string; hourly: string };

export function gridOf(point: PointJson, lat: number, lon: number): Grid {
  const p = point.properties;
  const rel = p.relativeLocation?.properties;
  // Open water: NWS knows the point but keeps no land forecast for it.
  if (!p.forecast || !p.forecastHourly || !rel) throw new Error(NO_FORECAST);
  return {
    place: {
      label: `${rel.city}, ${rel.state}`,
      lat,
      lon,
      office: p.gridId,
      timeZone: p.timeZone,
      radar: p.radarStation,
    },
    daily: p.forecast,
    hourly: p.forecastHourly,
  };
}

const wind = (p: RawPeriod) => `${p.windDirection} ${p.windSpeed}`.trim();

const hourOf = (r: RawPeriod): Hour => ({
  start: r.startTime,
  isDay: r.isDaytime,
  temp: r.temperature,
  pop: r.probabilityOfPrecipitation?.value ?? null,
  wind: wind(r),
  short: r.shortForecast,
  dewF: r.dewpoint?.value == null ? null : cToF(r.dewpoint.value),
  rh: r.relativeHumidity?.value ?? null,
});

export const bundleOf = (
  place: PlaceInfo,
  daily: PeriodsJson,
  hourly: PeriodsJson,
  hours = 48,
  week = false,
): WeatherBundle => ({
  place,
  daily: daily.properties.periods.map((r): Period => ({
    name: r.name,
    start: r.startTime,
    isDay: r.isDaytime,
    temp: r.temperature,
    pop: r.probabilityOfPrecipitation?.value ?? null,
    wind: wind(r),
    short: r.shortForecast,
    detail: r.detailedForecast,
  })),
  hourly: hourly.properties.periods.slice(0, hours).map(hourOf),
  ...(week && { week: hourly.properties.periods.map(hourOf) }),
  updated: daily.properties.updateTime ?? new Date().toISOString(),
});
