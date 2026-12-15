/**
 * Which time zone a place is in, from a small offline table (W5-32).
 *
 * Storm products are local to somewhere: a warning for Amarillo ends at a Central time, a
 * discussion for the Four Corners is written in Mountain. The state decides almost everywhere;
 * the handful of states a zone line cuts through are settled by longitude (and latitude where
 * the line bends). The table covers the 50 states, DC and Puerto Rico, which is where NWS and SPC
 * products are valid. Places outside fall back to a longitude band.
 */

const EASTERN = "America/New_York";
const CENTRAL = "America/Chicago";
const MOUNTAIN = "America/Denver";
const PHOENIX = "America/Phoenix";
const PACIFIC = "America/Los_Angeles";

/** The one zone a whole state is in. */
const WHOLE: Record<string, string> = {
  CT: EASTERN,
  DE: EASTERN,
  DC: EASTERN,
  GA: EASTERN,
  ME: EASTERN,
  MD: EASTERN,
  MA: EASTERN,
  NH: EASTERN,
  NJ: EASTERN,
  NY: EASTERN,
  NC: EASTERN,
  OH: EASTERN,
  PA: EASTERN,
  RI: EASTERN,
  SC: EASTERN,
  VT: EASTERN,
  VA: EASTERN,
  WV: EASTERN,
  AL: CENTRAL,
  AR: CENTRAL,
  IL: CENTRAL,
  IA: CENTRAL,
  LA: CENTRAL,
  MN: CENTRAL,
  MS: CENTRAL,
  MO: CENTRAL,
  OK: CENTRAL,
  WI: CENTRAL,
  CO: MOUNTAIN,
  MT: MOUNTAIN,
  NM: MOUNTAIN,
  UT: MOUNTAIN,
  WY: MOUNTAIN,
  AZ: PHOENIX,
  CA: PACIFIC,
  NV: PACIFIC,
  WA: PACIFIC,
  AK: "America/Anchorage",
  HI: "Pacific/Honolulu",
  PR: "America/Puerto_Rico",
  VI: "America/Puerto_Rico",
};

/** States a zone line crosses, decided by where in the state the point is. */
function split(st: string, lat: number, lon: number): string | null {
  switch (st) {
    case "FL":
      // The panhandle west of the Apalachicola river is Central.
      return lon < -85.0 ? CENTRAL : EASTERN;
    case "MI":
      // Four Upper Peninsula counties on the Wisconsin border are Central.
      return lat > 45.6 && lon < -87.6 ? CENTRAL : EASTERN;
    case "IN":
      // The Chicago and Evansville corners are Central.
      return (lat > 41.2 && lon < -86.8) || (lat < 38.6 && lon < -86.9)
        ? CENTRAL
        : EASTERN;
    case "KY":
      return lon < -85.4 ? CENTRAL : EASTERN;
    case "TN":
      return lon > -85.5 ? EASTERN : CENTRAL;
    case "TX":
      // El Paso and Hudspeth counties.
      return lon < -104.8 ? MOUNTAIN : CENTRAL;
    case "KS":
      return lon < -101.7 ? MOUNTAIN : CENTRAL;
    case "NE":
      return lon < -101.0 ? MOUNTAIN : CENTRAL;
    case "SD":
      return lon < -100.4 ? MOUNTAIN : CENTRAL;
    case "ND":
      return lon < -101.3 ? MOUNTAIN : CENTRAL;
    case "ID":
      // North of the Salmon river the panhandle is Pacific.
      return lat > 45.8 ? PACIFIC : MOUNTAIN;
    case "OR":
      // Most of Malheur County is Mountain.
      return lon > -117.9 && lat < 44.3 ? MOUNTAIN : PACIFIC;
    default:
      return null;
  }
}

/** A longitude band, for a point with no state: the contiguous US as the zone lines run. */
function band(lon: number): string {
  if (lon > -85) return EASTERN;
  if (lon > -102) return CENTRAL;
  if (lon > -114.5) return MOUNTAIN;
  return PACIFIC;
}

/** The IANA zone for a state (two letters) and/or a point. */
export function zoneAt(lat?: number | null, lon?: number | null, st?: string) {
  const state = st?.toUpperCase();
  const have = lat != null && lon != null && Number.isFinite(lat + lon);
  if (state) {
    if (have) {
      const cut = split(state, lat, lon);
      if (cut) return cut;
    }
    const whole = WHOLE[state];
    if (whole) return whole;
    // A split state with no point: its larger part.
    const main: Record<string, string> = {
      FL: EASTERN,
      MI: EASTERN,
      IN: EASTERN,
      KY: CENTRAL,
      TN: CENTRAL,
      TX: CENTRAL,
      KS: CENTRAL,
      NE: CENTRAL,
      SD: CENTRAL,
      ND: CENTRAL,
      ID: MOUNTAIN,
      OR: PACIFIC,
    };
    if (main[state]) return main[state];
  }
  return have ? band(lon) : CENTRAL;
}

/** The middle of a polygon's outer ring, [lon, lat]. */
export function centroid(g: {
  type: string;
  coordinates?: unknown;
}): [number, number] | null {
  const c = g.coordinates as number[][][] | number[][][][] | undefined;
  const ring =
    g.type === "Polygon"
      ? (c as number[][][])?.[0]
      : g.type === "MultiPolygon"
        ? (c as number[][][][])?.[0]?.[0]
        : null;
  if (!ring?.length) return null;
  const lon = ring.reduce((a, p) => a + p[0], 0) / ring.length;
  const lat = ring.reduce((a, p) => a + p[1], 0) / ring.length;
  return [lon, lat];
}

/** One instant in a zone, as a person reads it: the time, the zone's short name, and the offset in minutes. */
export function inZone(
  iso: string,
  zone: string,
  opts: { weekday?: boolean } = {},
) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    ...(opts.weekday ? { weekday: "short" } : {}),
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).formatToParts(d);
  const abbr = parts.find((p) => p.type === "timeZoneName")?.value ?? "";
  const text = parts
    .filter((p) => p.type !== "timeZoneName")
    .map((p) => p.value)
    .join("")
    // Newer ICU writes a narrow no-break space before AM and PM.
    .replace(/[\u202f\u00a0]/g, " ")
    .trim();
  return { text, abbr };
}

/**
 * The viewer's own time, when it differs from the place's (otherwise "", so nothing repeats).
 * Compared by the wall clock each shows, which also catches Arizona against Denver in summer.
 */
export function yourTime(
  iso: string,
  zone: string,
  viewerZone: string,
  opts: { weekday?: boolean } = {},
) {
  if (!viewerZone || viewerZone === zone) return "";
  const here = inZone(iso, zone, opts);
  const there = inZone(iso, viewerZone, opts);
  if (!here || !there || here.text === there.text) return "";
  return `${there.text} ${there.abbr}`;
}
