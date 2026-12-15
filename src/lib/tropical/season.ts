/**
 * A season's storms from NHC's best tracks (ATCF b-decks): each numbered system's track,
 * peak, lowest pressure, dates and accumulated cyclone energy, and the season's totals.
 */
import { validFix } from "./geo";
import { coord } from "./atcf";

export type BestPoint = {
  dtg: string;
  lat: number;
  lon: number;
  kt: number;
  mb: number | null;
  type: string;
};
export type SeasonStorm = {
  id: string;
  num: number;
  name: string;
  peakKt: number;
  minMb: number | null;
  /** Peak classification: depression, storm, hurricane or major hurricane. */
  peak: "TD" | "TS" | "HU" | "MH";
  /** First and last tropical (or subtropical) fix, YYYYMMDDHH. */
  first: string;
  last: string;
  ace: number;
  /** The same energy before rounding, so a season's total adds up exactly (optional in old data). */
  aceExact?: number;
  /** [lat, lon, kt] every best-track fix, oldest first. */
  track: [number, number, number][];
};
export type SeasonTotals = {
  storms: number;
  named: number;
  hurricanes: number;
  majors: number;
  ace: number;
};

/** Seasons with best tracks to read: 2004 on (NHC's ATCF archive). */
export const FIRST_SEASON = 2004;
/** Tropical and subtropical cyclone types in a b-deck. */
const TROPICAL = new Set(["TD", "TS", "HU", "TY", "ST", "TC", "SD", "SS"]);
/**
 * Types that count toward ACE: tropical storms, hurricanes and typhoons, and subtropical storms
 * (NHC counts them too). "ST" in a deck is a super typhoon, which this app's decks (Atlantic and
 * eastern Pacific) never carry, so it is not listed.
 */
export const ACE_TYPES = new Set(["TS", "HU", "TY", "SS"]);

/** The 2004 decks carry no names; these are NHC's (HURDAT2) for that season's numbered systems. */
const NAMES_2004: Record<string, string> = {
  al012004: "Alex",
  al022004: "Bonnie",
  al032004: "Charley",
  al042004: "Danielle",
  al052004: "Earl",
  al062004: "Frances",
  al072004: "Gaston",
  al082004: "Hermine",
  al092004: "Ivan",
  al112004: "Jeanne",
  al122004: "Karl",
  al132004: "Lisa",
  al142004: "Matthew",
  al152004: "Nicole",
  al162004: "Otto",
  ep012004: "Agatha",
  ep032004: "Blas",
  ep042004: "Celia",
  ep052004: "Darby",
  ep072004: "Estelle",
  ep082004: "Frank",
  ep102004: "Georgette",
  ep112004: "Howard",
  ep122004: "Isis",
  ep132004: "Javier",
  ep142004: "Kay",
  ep152004: "Lester",
};
/** A deck's "name" that is only a placeholder or a number word (a storm that never got a name). */
const PLACEHOLDER =
  /^(NO-?NAME|UNNAMED|(TWENTY|THIRTY|FORTY)?-?(ONE|TWO|THREE|FOUR|FIVE|SIX|SEVEN|EIGHT|NINE|TEN|ELEVEN|TWELVE|THIRTEEN|FOURTEEN|FIFTEEN|SIXTEEN|SEVENTEEN|EIGHTEEN|NINETEEN)|TWENTY|THIRTY|FORTY)$/;

/** A storm's name for display: its NHC name, or "Unnamed AL10" for a numbered system that never got one. */
export function stormName(id: string, deckName: string): string {
  const key = id.toLowerCase();
  if (NAMES_2004[key]) return NAMES_2004[key];
  const n = deckName.trim();
  if (n && !PLACEHOLDER.test(n)) return n[0] + n.slice(1).toLowerCase();
  return `Unnamed ${key.slice(0, 4).toUpperCase()}`;
}

/** One storm's best track (one fix per time; wind-radii repeats dropped) and its last name. */
export function parseBest(text: string): { name: string; points: BestPoint[] } {
  const seen = new Set<string>();
  const points: BestPoint[] = [];
  let name = "";
  for (const line of text.split("\n")) {
    const c = line.split(",").map((x) => x.trim());
    if (c.length < 11 || c[4] !== "BEST") continue;
    const n = c[27] ?? "";
    if (n && !/^(INVEST|GENESIS\d*)$/.test(n)) name = n;
    if (seen.has(c[2])) continue;
    const lat = coord(c[6]);
    const lon = coord(c[7]);
    if (lat == null || lon == null || !validFix(lat, lon)) continue;
    seen.add(c[2]);
    const mb = Number(c[9]);
    points.push({
      dtg: c[2],
      lat,
      lon,
      kt: Number(c[8]) || 0,
      mb: mb > 800 && mb < 1100 ? mb : null,
      type: c[10],
    });
  }
  points.sort((a, b) => a.dtg.localeCompare(b.dtg));
  return { name, points };
}

/**
 * A storm's season entry, or null when it was never a tropical or subtropical cyclone (a
 * potential tropical cyclone that didn't develop keeps its number but isn't in a season's
 * count).
 */
export function summariseStorm(
  id: string,
  text: string,
  area?: "ep" | "cp",
): SeasonStorm | null {
  const { name, points } = parseBest(text);
  // NHC counts the eastern Pacific east of 140W and the central Pacific from there to the date
  // line by where a storm is, not by the series its number came from: a storm numbered EP that
  // crosses 140W counts in both (its energy and strength split at the line).
  const inArea = (p: BestPoint) =>
    !area || (area === "ep" ? p.lon <= 0 && p.lon > -140 : p.lon <= -140);
  const here = points.filter(inArea);
  const life = here.filter((p) => TROPICAL.has(p.type));
  if (!life.length) return null;
  const peakKt = Math.max(...life.map((p) => p.kt));
  // In an area, a storm that was only a depression there (its strength came in the other area)
  // is not that area's storm.
  if (
    area &&
    peakKt < 34 &&
    points.some((p) => TROPICAL.has(p.type) && p.kt >= 34)
  )
    return null;
  const mbs = life.map((p) => p.mb).filter((m): m is number => m != null);
  const ace =
    here
      .filter(
        (p) =>
          ACE_TYPES.has(p.type) && p.kt >= 35 && /(00|06|12|18)$/.test(p.dtg),
      )
      .reduce((a, p) => a + p.kt * p.kt, 0) / 1e4;
  return {
    id,
    num: Number(id.slice(2, 4)),
    name: stormName(id, name),
    peakKt,
    minMb: mbs.length ? Math.min(...mbs) : null,
    peak:
      peakKt >= 96 ? "MH" : peakKt >= 64 ? "HU" : peakKt >= 34 ? "TS" : "TD",
    first: life[0].dtg,
    last: life[life.length - 1].dtg,
    ace: Math.round(ace * 10) / 10,
    aceExact: ace,
    track: points.map((p) => [p.lat, p.lon, p.kt]),
  };
}

export function seasonTotals(storms: SeasonStorm[]): SeasonTotals {
  return {
    storms: storms.length,
    named: storms.filter((s) => s.peakKt >= 34).length,
    hurricanes: storms.filter((s) => s.peakKt >= 64).length,
    majors: storms.filter((s) => s.peakKt >= 96).length,
    ace:
      Math.round(storms.reduce((a, s) => a + (s.aceExact ?? s.ace), 0) * 10) /
      10,
  };
}

/** The b-deck ids (e.g. "al052026") in an ATCF directory listing; invests and tests left out. */
export function deckIds(listing: string, basin: string, year: number) {
  const re = new RegExp(`b(${basin})(\\d{2})(${year})\\.dat(?:\\.gz)?`, "g");
  const ids = new Set<string>();
  for (const m of listing.matchAll(re))
    if (Number(m[2]) >= 1 && Number(m[2]) <= 49)
      ids.add(`${m[1]}${m[2]}${m[3]}`);
  return [...ids].sort();
}
