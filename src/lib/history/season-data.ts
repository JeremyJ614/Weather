import "server-only";
import { surveyedTracks, type Track } from "./data";
import {
  mergeFinal,
  mergePrelim,
  parsePrelim,
  parseWcm,
  type SpcRow,
} from "./spc";

const UA = { "User-Agent": "StormSync Weather (https://weather.sswx.space)" };
const WCM = (through: number) =>
  `https://www.spc.noaa.gov/wcm/data/1950-${through}_actual_tornadoes.csv`;
const DAILY = (day: string) =>
  `https://www.spc.noaa.gov/climo/reports/${day.slice(2, 4)}${day.slice(5, 7)}${day.slice(8, 10)}_rpts_filtered_torn.csv`;
const DAY = 86_400_000;

export type SeasonData = {
  year: number;
  /** "spc": SPC's finished database. "prelim": the year in progress (reports not yet final). */
  source: "spc" | "prelim";
  /** The last date the list covers. */
  through: string;
  tracks: Track[];
};

/* SPC's file is about 9 MB (every tornado since 1950), too big for Next's fetch cache, so one
 * copy is kept in memory for a few hours. */
let wcm: { text: string; through: number; at: number } | null = null;

/** SPC's database text and the last year it holds, or null when SPC does not answer. */
async function database(now: Date) {
  if (wcm && Date.now() - wcm.at < 6 * 3_600_000) return wcm;
  for (const y of [now.getUTCFullYear(), now.getUTCFullYear() - 1]) {
    const r = await fetch(WCM(y), {
      headers: UA,
      cache: "no-store",
      signal: AbortSignal.timeout(40_000),
    }).catch(() => null);
    if (!r?.ok) continue;
    const text = await r.text();
    if (!text.startsWith("om,yr")) continue;
    wcm = { text, through: y, at: Date.now() };
    return wcm;
  }
  return wcm;
}

/** Every preliminary report of a year so far, one small file a day. */
async function preliminary(year: number, now: Date): Promise<SpcRow[]> {
  const t0 = Date.UTC(year, 0, 1);
  const days = Math.min(366, Math.floor((now.getTime() - t0) / DAY) + 1);
  const list = Array.from({ length: days }, (_, i) =>
    new Date(t0 + i * DAY).toISOString().slice(0, 10),
  );
  const out: SpcRow[][] = [];
  // A few at a time, so SPC's server is not hit with hundreds of requests at once.
  for (let i = 0; i < list.length; i += 12) {
    out.push(
      ...(await Promise.all(
        list.slice(i, i + 12).map(async (day) => {
          const recent =
            now.getTime() - Date.parse(`${day}T00:00:00Z`) < 3 * DAY;
          const r = await fetch(DAILY(day), {
            headers: UA,
            next: { revalidate: recent ? 1800 : 7 * 86400 },
            signal: AbortSignal.timeout(15_000),
          }).catch(() => null);
          return r?.ok ? parsePrelim(await r.text(), day) : [];
        }),
      )),
    );
  }
  return out.flat();
}

/** The damage survey (NWS Damage Assessment Toolkit) holds tornadoes from the 2007 season on. */
const SURVEY_FROM = 2007;

const nextDay = (day: string) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + DAY).toISOString().slice(0, 10);

/**
 * The year's tornadoes the way SPC counts them (see spc.ts). A finished year is SPC's database;
 * the year in progress (or any year the database does not hold yet) is the damage survey plus
 * SPC's preliminary reports. With `win` (two dates of a finished year) only those days, for the
 * outbreak videos: real paths where the survey has them, a straight line from start to end for
 * the older record.
 */
export async function seasonData(
  year: number,
  now = new Date(),
  win?: { from: string; to: string },
): Promise<SeasonData> {
  const thisYear = now.getUTCFullYear();
  const start = win?.from ?? `${year}-01-01`;
  const end = win ? nextDay(win.to) : `${year + 1}-01-01`;
  const finished = year < thisYear;
  const survey =
    year >= SURVEY_FROM
      ? await surveyedTracks(start, end, finished ? 7 * 86400 : 3600)
      : [];
  const db = await database(now);
  const all = db && year <= db.through ? parseWcm(db.text, year) : [];
  const rows = win ? all.filter((r) => r.date >= start && r.date < end) : all;
  // The database lists a year only when it is final enough to publish.
  if (win ? rows.length > 0 : rows.length > 500)
    return {
      year,
      source: "spc",
      through: rows.reduce((a, r) => (r.date > a ? r.date : a), start),
      tracks: mergeFinal(rows, survey),
    };
  if (win) throw new Error("SPC's database has no tornadoes for those days");
  const reports = await preliminary(year, now);
  return {
    year,
    source: "prelim",
    through: [now.toISOString().slice(0, 10), `${year}-12-31`].sort()[0],
    tracks: mergePrelim(survey, reports),
  };
}
