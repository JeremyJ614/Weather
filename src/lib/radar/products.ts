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
const HEIGHT: Swatch[] = [
  { color: "#1d4ed8", label: "Low" },
  { color: "#22c55e", label: "Moderate" },
  { color: "#facc15", label: "Tall" },
  { color: "#ef4444", label: "Towering" },
];
const CLASS: Swatch[] = [
  { color: "#22c55e", label: "Rain" },
  { color: "#38bdf8", label: "Snow / ice" },
  { color: "#f97316", label: "Mixed" },
  { color: "#ef4444", label: "Hail" },
];
const LIQUID: Swatch[] = [
  { color: "#7ec8e3", label: "A trace" },
  { color: "#2ecc71", label: "Under ½ inch" },
  { color: "#f1c40f", label: "An inch or so" },
  { color: "#e67e22", label: "Two to four" },
  { color: "#c0392b", label: "Flooding rain" },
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
  /** IEM codes support a 50-minute loop; RealEarth products show the latest image; "wms" is NOAA's own server (the backup, latest image only). */
  source: "iem" | "realearth" | "wms";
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
    code: "nexrdhr",
    desc: "The lowest usable radar beam everywhere: closest to what reaches the ground.",
    legend: REFL,
  },
  {
    id: "nexreet",
    label: "Echo Tops",
    group: "Radar",
    source: "realearth",
    code: "nexreet",
    desc: "How tall storms are. Fast-rising tops mark strengthening updrafts.",
    legend: HEIGHT,
  },
  {
    id: "nexrhhc",
    label: "Hydrometeor Class",
    group: "Radar",
    source: "realearth",
    code: "nexrhhc",
    desc: "Dual-pol call on what the radar sees: rain, snow, mixed or hail.",
    legend: CLASS,
  },
  {
    id: "nexrcomp",
    label: "MRMS Composite",
    group: "MRMS",
    source: "realearth",
    code: "nexrcomp",
    desc: "Every radar merged into one seamless national mosaic.",
    legend: REFL,
  },
  {
    id: "nexrdvl",
    label: "VIL (hail)",
    group: "MRMS",
    source: "realearth",
    code: "nexrdvl",
    desc: "Water held aloft in storms. High VIL flags hail.",
    legend: LIQUID,
  },
  {
    id: "nexr1hpcp",
    label: "1-Hour Rain",
    group: "MRMS",
    source: "realearth",
    code: "nexr1hpcp",
    desc: "Radar-estimated rain over the past hour.",
    legend: LIQUID,
  },
  {
    id: "nexrphase",
    label: "Precip Type",
    group: "MRMS",
    source: "realearth",
    code: "nexrphase",
    desc: "Rain, freezing rain, sleet or snow across the country.",
    legend: CLASS,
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
 * NOAA's own national reflectivity mosaic (NWS GeoServer): the last-resort radar when both IEM
 * and RealEarth are down. Latest image only; allows browsers (CORS *). Never in the picker.
 */
export const NOAA_BREF: Product = {
  id: "noaa-bref",
  label: "Base Reflectivity (NOAA)",
  group: "Radar",
  source: "wms",
  code: "conus_bref_qcd",
  desc: "Where it is raining and how hard, from NOAA's own radar mosaic. Latest image only.",
  legend: REFL,
};

const PRODUCT_BY_ID = new Map(PRODUCTS.map((p) => [p.id, p]));

/**
 * The product to actually draw for the one the viewer picked, given which feeds are down:
 * IEM's mosaic falls back to RealEarth's MRMS composite (which loops) and then NOAA's own
 * image; RealEarth's radar products fall back to IEM's mosaic and then NOAA's. Satellite has no
 * second source, so it stays and the page says so.
 */
export function pickProduct(p: Product): Product {
  if (p.source === "iem" && feedBad("iem")) {
    const re = PRODUCT_BY_ID.get("nexrcomp");
    return re && !feedBad("realearth") ? re : NOAA_BREF;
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
  if (p.source === "wms")
    return `https://opengeo.ncep.noaa.gov/geoserver/conus/${p.code}/ows?service=WMS&version=1.3.0&request=GetMap&layers=${p.code}&styles=&format=image/png&transparent=true&crs=EPSG:3857&width=256&height=256&bbox={bbox-epsg-3857}&_=${bust}`;
  if (p.source === "iem")
    return `https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/${p.code}${frame}/{z}/{x}/{y}.png?_=${bust}`;
  return frame
    ? `https://realearth.ssec.wisc.edu/tiles/${p.code}/${frame.replace(".", "/")}/{z}/{x}/{y}.png`
    : `https://realearth.ssec.wisc.edu/tiles/${p.code}/{z}/{x}/{y}.png?_=${bust}`;
}

/** Minutes between a RealEarth time ("YYYYMMDD.HHMMSS", UTC) and `now`. */
export function reAge(t: string, now: number) {
  const ms = Date.UTC(
    +t.slice(0, 4),
    +t.slice(4, 6) - 1,
    +t.slice(6, 8),
    +t.slice(9, 11),
    +t.slice(11, 13),
  );
  return Math.max(0, Math.round((now - ms) / 60000));
}

/** How many frames each RealEarth loop holds. */
export const RE_FRAMES = 10;

export { COMPARE } from "./compare";
