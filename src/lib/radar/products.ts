import { feedBad, watchFeeds } from "./health";

/** Radar, MRMS and satellite tile products for Radar & Model Runs (ported from VIP). */
export type Swatch = { color: string; label: string };
const REFL: Swatch[] = [
  { color: "#04e9e7", label: "Light" },
  { color: "#02fd02", label: "Moderate" },
  { color: "#fdf802", label: "Heavy" },
  { color: "#fd0000", label: "Intense" },
  { color: "#d400f9", label: "Hail / extreme" },
];
const LIQUID: Swatch[] = [
  { color: "#f3efc0", label: "A trace" },
  { color: "#8fd0b8", label: "Under ½ inch" },
  { color: "#3b9fc4", label: "About an inch" },
  { color: "#2a56b8", label: "Two inches" },
  { color: "#1b1566", label: "Flooding rain" },
];
const RATE: Swatch[] = [
  { color: "#35a7a3", label: "Drizzle" },
  { color: "#10c8ff", label: "Light, 1 to 5 mm/hr" },
  { color: "#2323ff", label: "Moderate, 5 to 25" },
  { color: "#f000d0", label: "Heavy, 25 to 100" },
  { color: "#8a0000", label: "Extreme, 100+" },
];
const HAIL: Swatch[] = [
  { color: "#10e0ff", label: "1 to 5 mm" },
  { color: "#3b4cff", label: "5 to 10 mm" },
  { color: "#b020f0", label: "10 to 50 mm" },
  { color: "#ff0050", label: "50 mm and up" },
];
const SPIN: Swatch[] = [
  { color: "#d8d800", label: "Some rotation" },
  { color: "#b00000", label: "Strong" },
  { color: "#9ff4ff", label: "Intense (20+)" },
];
const PTYPE: Swatch[] = [
  { color: "#00f090", label: "Cool rain" },
  { color: "#80ff00", label: "Warm rain" },
  { color: "#0a84ff", label: "Convection" },
  { color: "#00f0ff", label: "Snow" },
  { color: "#ff00ff", label: "Hail" },
];
const IR: Swatch[] = [
  { color: "#1e293b", label: "Warm / low cloud" },
  { color: "#f97316", label: "Cold tops" },
  { color: "#ffffff", label: "Coldest (severe)" },
];

export type Product = {
  id: string;
  label: string;
  group: "Radar" | "MRMS" | "Satellite";
  /** IEM codes support a 50-minute loop; RealEarth products show the latest image; "wms" is NOAA's own server (the backup; it loops like IEM); "noaa" maps and one radar's own ("site") are drawn on the device (noaa.ts, site.ts). */
  source: "iem" | "realearth" | "wms" | "noaa" | "site";
  code: string;
  desc: string;
  legend: Swatch[];
};

export const PRODUCTS: Product[] = [
  {
    id: "n0q",
    label: "Base Reflectivity",
    group: "Radar",
    source: "iem",
    code: "nexrad-n0q-900913",
    desc: "Where it is raining and how hard: the national NEXRAD mosaic. Loops the last 50 minutes.",
    legend: REFL,
  },
  {
    id: "nexrdhr",
    label: "Hybrid-Scan",
    group: "Radar",
    source: "realearth",
    code: "MERGEDREF",
    desc: "Every radar merged at its lowest usable beam: closest to what reaches the ground.",
    legend: REFL,
  },
  {
    id: "mrmsrot",
    label: "Rotation Tracks",
    group: "Radar",
    source: "realearth",
    code: "NOAA-MRMS-RotationTrack60min",
    desc: "Where storms spun near the ground in the last hour. The streaks mark the paths of possible tornadoes.",
    legend: SPIN,
  },
  {
    id: "mrmsrate",
    label: "Rain Rate",
    group: "Radar",
    source: "realearth",
    code: "NOAA-MRMS-PrecipRate",
    desc: "How hard it is raining right now, in millimeters per hour.",
    legend: RATE,
  },
  {
    id: "nexrcomp",
    label: "MRMS Composite",
    group: "MRMS",
    source: "realearth",
    code: "NOAA-MRMS-MergedReflectivityQCComposite",
    desc: "Every radar merged into one seamless national mosaic.",
    legend: REFL,
  },
  {
    id: "mrmsmesh",
    label: "Hail Size (MESH)",
    group: "MRMS",
    source: "realearth",
    code: "NOAA-MRMS-MESH",
    desc: "The largest hail the radar thinks is falling, in millimeters.",
    legend: HAIL,
  },
  {
    id: "nexr1hpcp",
    label: "1-Hour Rain",
    group: "MRMS",
    source: "realearth",
    code: "NOAA-MRMS-RadarOnly-QPE-01H",
    desc: "Radar-estimated rain over the past hour.",
    legend: LIQUID,
  },
  {
    id: "nexrphase",
    label: "Precip Type",
    group: "MRMS",
    source: "realearth",
    code: "NOAA-MRMS-PrecipFlag",
    desc: "Cool or warm rain, convection, snow or hail across the country.",
    legend: PTYPE,
  },
  {
    id: "band13",
    label: "Infrared",
    group: "Satellite",
    source: "realearth",
    code: "G19-ABI-CONUS-BAND13",
    desc: "Cloud-top temperature day and night; the coldest tops are the strongest storms.",
    legend: IR,
  },
  {
    id: "truecolor",
    label: "True Color",
    group: "Satellite",
    source: "realearth",
    code: "G19-ABI-CONUS-true-color",
    desc: "GOES-East natural color. Daytime only.",
    legend: [],
  },
  {
    id: "wv",
    label: "Water Vapor",
    group: "Satellite",
    source: "realearth",
    code: "G19-ABI-CONUS-BAND09-VAPR",
    desc: "Mid-level moisture: dry slots and moisture plumes that steer storms.",
    legend: [],
  },
];

/**
 * NOAA's own national reflectivity mosaic (NWS GeoServer): stands in, loop and all, whenever IEM
 * or RealEarth's radar is down. Allows browsers (CORS *). Never in the picker.
 */
export const NOAA_BREF: Product = {
  id: "noaa-bref",
  label: "Base Reflectivity (NOAA)",
  group: "Radar",
  source: "wms",
  code: "conus_bref_qcd",
  desc: "Where it is raining and how hard, from NOAA's own radar mosaic. Loops the last 50 minutes.",
  legend: REFL,
};

/**
 * The product to actually draw for the one the viewer picked, given which feeds are down:
 * IEM's mosaic falls back to NOAA's own mosaic, the same product with the same loop; RealEarth's radar products fall back to IEM's mosaic and then NOAA's. Satellite has no
 * second source, so it stays and the page says so.
 */
export function pickProduct(p: Product): Product {
  if (p.source === "iem" && feedBad("iem")) {
    return NOAA_BREF;
  }
  if (
    p.source === "realearth" &&
    p.group !== "Satellite" &&
    feedBad("realearth")
  )
    return !feedBad("iem") ? PRODUCTS[0] : NOAA_BREF;
  return p;
}

/**
 * `tileUrl` for pages that show the IEM mosaic as one layer or their own loop (homepage
 * Panorama, Weather Center TV): starts the feed watch, and while IEM is down draws NOAA's image.
 */
export function resilientTileUrl(p: Product, bust: number, frame = "") {
  watchFeeds();
  return tileUrl(
    p.source === "iem" && feedBad("iem") ? NOAA_BREF : p,
    bust,
    frame,
  );
}

/** IEM's 50-minute reflectivity loop, oldest first ("" is now). */
export const LOOP = [
  "-m50m",
  "-m45m",
  "-m40m",
  "-m35m",
  "-m30m",
  "-m25m",
  "-m20m",
  "-m15m",
  "-m10m",
  "-m05m",
  "",
];

/** Tile URL for one frame: an IEM loop suffix, or a RealEarth time ("YYYYMMDD.HHMMSS"). */
export function tileUrl(p: Product, bust: number, frame = ""): string {
  if (p.source === "wms") {
    // NOAA keeps two hours of frames and answers with the nearest one to `time` (W3).
    const back = Number(/^-m(\d+)m$/.exec(frame)?.[1] ?? 0);
    const time = back
      ? `&time=${new Date(Math.floor((Date.now() - back * 60_000) / 60_000) * 60_000).toISOString()}`
      : "";
    return `https://opengeo.ncep.noaa.gov/geoserver/conus/${p.code}/ows?service=WMS&version=1.3.0&request=GetMap&layers=${p.code}&styles=&format=image/png&transparent=true&crs=EPSG:3857&width=256&height=256&bbox={bbox-epsg-3857}${time}&_=${bust}`;
  }
  if (p.source === "iem")
    return `https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/${p.code}${frame}/{z}/{x}/{y}.png?_=${bust}`;
  return frame
    ? `https://realearth.ssec.wisc.edu/tiles/${p.code}/${frame.replace(".", "/")}/{z}/{x}/{y}.png`
    : `https://realearth.ssec.wisc.edu/tiles/${p.code}/{z}/{x}/{y}.png?_=${bust}`;
}

/** A RealEarth time ("YYYYMMDD.HHMMSS", UTC) in milliseconds. */
export const pictureTime = (t: string) =>
  Date.UTC(
    +t.slice(0, 4),
    +t.slice(4, 6) - 1,
    +t.slice(6, 8),
    +t.slice(9, 11),
    +t.slice(11, 13),
  );
/** Minutes between a RealEarth time and `now`. */
export const reAge = (t: string, now: number) =>
  Math.max(0, Math.round((now - pictureTime(t)) / 60000));

/** How many frames each RealEarth loop holds. */
export const RE_FRAMES = 10;

export { COMPARE } from "./compare";
