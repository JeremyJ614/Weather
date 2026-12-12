import { linePath } from "@/lib/map/geo";
import type { Surveyed, Track } from "./data";

/**
 * SPC's own tornado list, the one every published count comes from (upgrade list, 2026-12-12).
 *
 * The NWS damage survey holds only the tornadoes an office went out and surveyed. Illinois
 * surveys nearly all of them; Oklahoma, Texas and Colorado miss one in five or more, so a count
 * or a "led the nation" built from the survey alone ranked Illinois first in 2024 and 2025 when
 * SPC's list has Oklahoma (151) and Texas (125) ahead. So:
 *
 *  - A finished year starts from SPC's database (1950 on, one row per tornado, with its state,
 *    rating, deaths, injuries, length and width) and borrows the real path from the damage survey
 *    where an office drew one; a tornado nobody surveyed is a straight line from start to end.
 *  - The year in progress is not in that database yet. It starts from the damage survey and adds
 *    every SPC preliminary report no surveyed track already covers, so a tornado that was
 *    reported and not yet surveyed still counts. Those counts are marked preliminary.
 */

export type SpcRow = {
  /** Calendar date (US Central time, the way SPC's database dates it). */
  date: string;
  st: string;
  /** EF number, or -9 when unknown. */
  mag: number;
  deaths: number;
  hurt: number;
  slat: number;
  slon: number;
  elat: number;
  elon: number;
  miles: number;
  yards: number;
};

const num = (v: string | undefined) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/** The rows of one year in SPC's `1950-YYYY_actual_tornadoes.csv`. */
export function parseWcm(text: string, year: number): SpcRow[] {
  const lines = text.split("\n");
  const head = lines[0].trim().split(",");
  const at = (k: string) => head.indexOf(k);
  const [iy, id, is, im, ii, ifa, i0a, i0o, i1a, i1o, il, iw] = [
    "yr",
    "date",
    "st",
    "mag",
    "inj",
    "fat",
    "slat",
    "slon",
    "elat",
    "elon",
    "len",
    "wid",
  ].map(at);
  if ([iy, id, is, im, ii, ifa, i0a, i0o, i1a, i1o, il, iw].some((i) => i < 0))
    return [];
  const out: SpcRow[] = [];
  for (let n = 1; n < lines.length; n++) {
    const c = lines[n].split(",");
    if (c.length < head.length - 2 || c[iy] !== String(year)) continue;
    // A multi-state tornado is one row under the state it began in; its second and later
    // state records (segment 2 and up) are not tornadoes of their own.
    const sg = c[head.indexOf("sg")];
    if (sg !== undefined && sg !== "1" && sg !== "-9") continue;
    out.push({
      date: c[id],
      st: c[is],
      mag: Math.round(num(c[im])),
      deaths: Math.max(0, num(c[ifa])),
      hurt: Math.max(0, num(c[ii])),
      slat: num(c[i0a]),
      slon: num(c[i0o]),
      elat: num(c[i1a]),
      elon: num(c[i1o]),
      miles: Math.max(0, Math.round(num(c[il]) * 10) / 10),
      yards: Math.max(0, Math.round(num(c[iw]))),
    });
  }
  return out;
}

const DAY = 86_400_000;
const addDays = (date: string, n: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY)
    .toISOString()
    .slice(0, 10);

/**
 * One day's file of SPC's filtered preliminary tornado reports (`YYMMDD_rpts_filtered_torn.csv`).
 * A file covers 12Z that day to 12Z the next. Each row's rating is read from the report's own
 * text ("an EF1 tornado"); deaths, injuries and length are not in these files.
 */
export function parsePrelim(text: string, day: string): SpcRow[] {
  const out: SpcRow[] = [];
  for (const line of text.split("\n").slice(1)) {
    const c = line.split(",");
    if (c.length < 7) continue;
    const t = Number(c[0]);
    const lat = Number(c[5]);
    const lon = Number(c[6]);
    if (!Number.isFinite(t) || !(Math.abs(lat) <= 90 && Math.abs(lon) <= 180))
      continue;
    if (!c[4] || !/^[A-Z]{2}$/.test(c[4].trim())) continue;
    // The calendar date in Central time (UTC minus six hours), as SPC's database dates it.
    const date = t >= 1200 || t < 600 ? day : addDays(day, 1);
    const m = /\bEF[\s-]?(\d)\b/i.exec(c.slice(7).join(","));
    out.push({
      date,
      st: c[4].trim(),
      mag: m ? Number(m[1]) : -9,
      deaths: 0,
      hurt: 0,
      slat: lat,
      slon: lon,
      elat: 0,
      elon: 0,
      miles: 0,
      yards: 0,
    });
  }
  return out;
}

/** Kilometres from a point to the nearest part of a track (flat-earth is plenty at this scale). */
export function kmToTrack(
  lat: number,
  lon: number,
  pts: [number, number][],
): number {
  const kx = Math.cos((lat * Math.PI) / 180) * 111.2;
  const px = lon * kx;
  const py = lat * 111.2;
  let best = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const bx = pts[i][0] * kx;
    const by = pts[i][1] * 111.2;
    best = Math.min(best, Math.hypot(bx - px, by - py));
    if (!i) continue;
    const ax = pts[i - 1][0] * kx;
    const ay = pts[i - 1][1] * 111.2;
    const dx = bx - ax;
    const dy = by - ay;
    const L = dx * dx + dy * dy;
    const t = L
      ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L))
      : 0;
    best = Math.min(best, Math.hypot(px - (ax + t * dx), py - (ay + t * dy)));
  }
  return best;
}

/** How close an SPC record's start must be to a surveyed path to be that tornado (km). */
export const MATCH_KM = 5;
/** A preliminary report is placed by its town or a spotter's call, so it gets more room (km). */
export const REPORT_KM = 8;

const near = (a: string, b: string) =>
  Math.abs(Date.parse(a) - Date.parse(b)) <= DAY;

/**
 * Pairs each SPC row with the nearest surveyed track within MATCH_KM on the same or the next
 * or previous date. Unless `share` is set, a surveyed track pairs with one row only, so two
 * tornadoes on a path never share a survey. Returns, for each row, the index of its track or -1.
 */
export function pairUp(
  rows: SpcRow[],
  survey: Surveyed[],
  share = false,
  within = MATCH_KM,
): number[] {
  const byDate = new Map<string, number[]>();
  survey.forEach((s, i) => {
    const l = byDate.get(s.track.date);
    if (l) l.push(i);
    else byDate.set(s.track.date, [i]);
  });
  const found: { r: number; s: number; km: number }[] = [];
  rows.forEach((r, ri) => {
    for (const off of [-1, 0, 1]) {
      for (const si of byDate.get(addDays(r.date, off)) ?? []) {
        const km = kmToTrack(r.slat, r.slon, survey[si].pts);
        if (km <= within) found.push({ r: ri, s: si, km });
      }
    }
  });
  found.sort((a, b) => a.km - b.km);
  const out = rows.map(() => -1);
  const taken = new Set<number>();
  for (const f of found) {
    if (out[f.r] !== -1 || (!share && taken.has(f.s))) continue;
    out[f.r] = f.s;
    taken.add(f.s);
  }
  return out;
}

const efOf = (mag: number) => (mag >= 0 && mag <= 5 ? `EF${mag}` : "EFU");

/** A straight line (or a point) from where a tornado began to where it ended, in map units. */
function lineOf(r: SpcRow): string {
  const ends =
    r.elat !== 0 && r.elon !== 0 ? [r.elon, r.elat] : [r.slon, r.slat];
  return linePath(
    {
      type: "LineString",
      coordinates: [[r.slon, r.slat], ends],
    } as never,
    0,
    2,
  );
}

const trackOf = (r: SpcRow, d: string, wfo = ""): Track => ({
  d,
  ef: efOf(r.mag),
  date: r.date,
  st: r.st,
  miles: r.miles,
  yards: r.yards,
  deaths: r.deaths,
  hurt: r.hurt,
  wfo,
});

/**
 * A finished year: every SPC tornado, with the surveyed path where an office drew one. The
 * survey's own state, rating and toll are not used (the survey may rate a tornado from a
 * different office's viewpoint), SPC's are.
 */
export function mergeFinal(rows: SpcRow[], survey: Surveyed[]): Track[] {
  const pair = pairUp(rows, survey);
  return rows.map((r, i) => {
    const s = pair[i] >= 0 ? survey[pair[i]] : null;
    return trackOf(r, s?.track.d || lineOf(r), s?.track.wfo ?? "");
  });
}

/**
 * The year in progress: the surveyed tracks, plus every preliminary report no surveyed
 * track covers (rated from its own text, no length or toll until an office surveys it).
 */
export function mergePrelim(survey: Surveyed[], reports: SpcRow[]): Track[] {
  // Several reports along one long track are one tornado: they may all share its survey.
  const pair = pairUp(reports, survey, true, REPORT_KM);
  const extra = reports
    .filter((_, i) => pair[i] === -1)
    .map((r) => trackOf(r, lineOf(r)));
  return [...survey.map((s) => s.track), ...extra].sort((a, b) =>
    a.date < b.date ? -1 : a.date > b.date ? 1 : 0,
  );
}
