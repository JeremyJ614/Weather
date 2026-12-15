/**
 * True color from space for any day (Satellite Studio, W5-11).
 *
 * NASA GIBS serves each day's corrected reflectance from five polar orbiting
 * satellites as ordinary web map tiles. One pass covers a swath, so a "day" is
 * a mosaic of that day's passes; the picture is as sharp as the satellite
 * allows (about 250 m a pixel at the closest zoom) and clouds are real clouds.
 * All dates here are UTC days written YYYY-MM-DD.
 */

export type TrueColorSat = {
  id: "noaa21" | "noaa20" | "snpp" | "aqua" | "terra";
  label: string;
  /** Short line for the picker. */
  note: string;
  layer: string;
  /** First and last day the archive holds; `last` null means it is still being filled. */
  first: string;
  last: string | null;
};

/** Sharpest first: the newer VIIRS sensors, then MODIS back to the year 2000. */
export const TRUE_COLOR_SATS: TrueColorSat[] = [
  {
    id: "noaa21",
    label: "NOAA-21",
    note: "VIIRS, since 2023",
    layer: "VIIRS_NOAA21_CorrectedReflectance_TrueColor",
    first: "2023-02-10",
    last: null,
  },
  {
    id: "noaa20",
    label: "NOAA-20",
    note: "VIIRS, since 2018",
    layer: "VIIRS_NOAA20_CorrectedReflectance_TrueColor",
    first: "2018-01-05",
    last: null,
  },
  {
    id: "snpp",
    label: "Suomi NPP",
    note: "VIIRS, 2015 to 2026",
    layer: "VIIRS_SNPP_CorrectedReflectance_TrueColor",
    first: "2015-11-24",
    last: "2026-11-02",
  },
  {
    id: "aqua",
    label: "Aqua",
    note: "MODIS, since 2002",
    layer: "MODIS_Aqua_CorrectedReflectance_TrueColor",
    first: "2002-07-04",
    last: null,
  },
  {
    id: "terra",
    label: "Terra",
    note: "MODIS, since 2000",
    layer: "MODIS_Terra_CorrectedReflectance_TrueColor",
    first: "2000-02-24",
    last: "2026-12-02",
  },
];

/** The closest zoom the tiles go to; the map overzooms past it. */
export const TRUE_COLOR_MAX_ZOOM = 9;

export const todayUtc = (now = new Date()): string =>
  now.toISOString().slice(0, 10);

/** `n` days from a day (negative goes back). */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** The year back from a day, keeping the date (29 February becomes the 28th). */
export function yearsBack(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const out = new Date(Date.UTC(y - n, m - 1, d));
  if (out.getUTCMonth() !== m - 1) out.setUTCDate(0);
  return out.toISOString().slice(0, 10);
}

export function isDay(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  // A date the calendar does not have (30 February) rolls over; the round trip catches it.
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v;
}

/** Whether a satellite's archive covers a day. */
export function covers(
  sat: TrueColorSat,
  day: string,
  today = todayUtc(),
): boolean {
  return day >= sat.first && day <= (sat.last ?? today);
}

/** The sharpest satellite that has the day, or the nearest in time when none does. */
export function bestFor(day: string, today = todayUtc()): TrueColorSat {
  const hit = TRUE_COLOR_SATS.find((s) => covers(s, day, today));
  if (hit) return hit;
  return day < "2000-02-24"
    ? TRUE_COLOR_SATS[TRUE_COLOR_SATS.length - 1]!
    : TRUE_COLOR_SATS[0]!;
}

export const trueColorTiles = (sat: TrueColorSat, day: string): string =>
  `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${sat.layer}/default/${day}/GoogleMapsCompatible_Level${TRUE_COLOR_MAX_ZOOM}/{z}/{y}/{x}.jpg`;

/** The earliest day anything has: Terra's first. */
export const EARLIEST_DAY = "2000-02-24";

export type TruePreset = {
  id: string;
  label: string;
  /** What to look for, in a sentence. */
  what: string;
  center: [number, number];
  zoom: number;
  before: string;
  after: string;
};

/** Famous days worth a look, each with a day before and the day it was seen. */
export const TRUE_PRESETS: TruePreset[] = [
  {
    id: "ian",
    label: "Hurricane Ian",
    what: "The storm over Florida the day after it made landfall near Fort Myers.",
    center: [-81.6, 27.2],
    zoom: 6,
    before: "2022-09-25",
    after: "2022-09-29",
  },
  {
    id: "texas-snow",
    label: "Texas under snow",
    what: "February 2021: snow across a state that rarely sees it.",
    center: [-98.2, 31.4],
    zoom: 5.2,
    before: "2021-02-10",
    after: "2021-02-17",
  },
  {
    id: "maui",
    label: "Maui wildfire smoke",
    what: "The smoke plume from the Lahaina fire drifting off the island.",
    center: [-156.4, 20.85],
    zoom: 8,
    before: "2023-08-06",
    after: "2023-08-09",
  },
  {
    id: "tonga",
    label: "Hunga Tonga eruption",
    what: "The ash plume of the January 2022 eruption spreading over the South Pacific.",
    center: [-175.4, -20.5],
    zoom: 6.5,
    before: "2022-01-13",
    after: "2022-01-15",
  },
  {
    id: "pakistan",
    label: "Pakistan floods",
    what: "The Indus valley in July, then under water at the end of August 2022.",
    center: [68.2, 27.0],
    zoom: 6,
    before: "2022-07-15",
    after: "2022-08-30",
  },
];
