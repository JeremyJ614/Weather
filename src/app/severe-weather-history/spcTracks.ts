import { useEffect, useState } from "react";
import { project } from "@/lib/map/usAlbers";
import type { Track } from "@/lib/history/data";

/**
 * W3: tornado tracks as far back as records go. The NWS damage survey (DAT) holds few tracks
 * before about 2015, so SPC's Tornado Database (every tornado since 1950, start and end point,
 * `scripts/build-spc-tracks.py`, static files on the CDN) fills in every tornado the survey
 * lacks, and a short list of famous tornadoes before 1950 goes back further still.
 */
export const SPC_FIRST = 1950;
/** The newest year in the static files (SPC adds a finished year each spring). */
export const SPC_LAST = 2025;
/** DAT is only asked for years it can hold. */
export const DAT_FIRST_YEAR = 2000;

type Row = [
  string,
  string,
  number,
  string,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

const seg = (lat0: number, lon0: number, lat1: number, lon1: number) => {
  const a = project(lon0, lat0);
  const b = project(lon1, lat1);
  // A point (a tornado with no end point) still draws as a short dash.
  const bx = Math.hypot(b.x - a.x, b.y - a.y) < 0.3 ? a.x + 0.35 : b.x;
  const f = (n: number) => Math.round(n * 100) / 100;
  return `M${f(a.x)} ${f(a.y)}L${f(bx)} ${f(b.y)}`;
};

const rowTrack = (y: number, r: Row): Track => ({
  d: seg(r[4], r[5], r[6], r[7]),
  ef: r[2] >= 0 && r[2] <= 5 ? `EF${r[2]}` : "EFU",
  date: `${y}-${r[0].slice(0, 2)}-${r[0].slice(2)}`,
  st: r[3],
  miles: r[8],
  yards: r[9],
  deaths: r[10],
  hurt: r[11],
  wfo: y < 2007 ? "SPC database (F scale)" : "SPC database",
});

const memo = new Map<number, Promise<Track[]>>();
function yearTracks(y: number) {
  if (y < SPC_FIRST || y > SPC_LAST) return Promise.resolve([] as Track[]);
  let p = memo.get(y);
  if (!p) {
    p = fetch(`/extras/spc-tracks/${y}.json`)
      .then((r) => (r.ok ? (r.json() as Promise<Row[]>) : []))
      .then((rows) => rows.map((r) => rowTrack(y, r)))
      .catch(() => {
        memo.delete(y);
        return [];
      });
    memo.set(y, p);
  }
  return p;
}

/** Famous tornadoes before the database (paths approximate, from the historical record). */
const FAMOUS: (Omit<Track, "d" | "wfo"> & {
  p: [number, number, number, number];
})[] = [
  {
    date: "1840-05-07",
    ef: "EF5",
    st: "MS",
    miles: 20,
    yards: 1000,
    deaths: 317,
    hurt: 109,
    p: [31.3, -91.5, 31.56, -91.38],
  },
  {
    date: "1896-05-27",
    ef: "EF4",
    st: "MO",
    miles: 10,
    yards: 1600,
    deaths: 255,
    hurt: 1000,
    p: [38.6, -90.33, 38.63, -90.13],
  },
  {
    date: "1899-06-12",
    ef: "EF5",
    st: "WI",
    miles: 15,
    yards: 800,
    deaths: 117,
    hurt: 125,
    p: [45.08, -92.68, 45.14, -92.5],
  },
  {
    date: "1902-05-18",
    ef: "EF4",
    st: "TX",
    miles: 10,
    yards: 1000,
    deaths: 114,
    hurt: 250,
    p: [28.62, -97.45, 28.7, -97.35],
  },
  {
    date: "1908-04-24",
    ef: "EF4",
    st: "LA",
    miles: 150,
    yards: 1000,
    deaths: 143,
    hurt: 770,
    p: [30.95, -90.62, 31.33, -89.0],
  },
  {
    date: "1913-03-23",
    ef: "EF4",
    st: "NE",
    miles: 15,
    yards: 400,
    deaths: 103,
    hurt: 350,
    p: [41.22, -96.1, 41.31, -95.86],
  },
  {
    date: "1925-03-18",
    ef: "EF5",
    st: "MO",
    miles: 219,
    yards: 1300,
    deaths: 695,
    hurt: 2027,
    p: [37.24, -90.97, 38.35, -87.56],
  },
  {
    date: "1936-04-05",
    ef: "EF5",
    st: "MS",
    miles: 15,
    yards: 1000,
    deaths: 216,
    hurt: 700,
    p: [34.21, -88.82, 34.3, -88.6],
  },
  {
    date: "1936-04-06",
    ef: "EF4",
    st: "GA",
    miles: 8,
    yards: 400,
    deaths: 203,
    hurt: 1600,
    p: [34.26, -83.87, 34.33, -83.78],
  },
  {
    date: "1947-04-09",
    ef: "EF5",
    st: "TX",
    miles: 220,
    yards: 3000,
    deaths: 181,
    hurt: 970,
    p: [35.44, -101.17, 36.6, -99.2],
  },
];
export const famousTracks = (): Track[] =>
  FAMOUS.map(({ p, ...t }) => ({
    ...t,
    d: seg(p[0], p[1], p[2], p[3]),
    wfo: "Historic record (approximate path)",
  }));

const start = (d: string) => {
  const m = /^M(-?[\d.]+) (-?[\d.]+)/.exec(d);
  return m ? [+m[1], +m[2]] : null;
};
const day = (s: string) => Date.parse(`${s}T00:00:00Z`) / 86400000;

/** DAT's tracks with every SPC tornado DAT lacks (same day, starting within ~20 km). */
export function mergeTracks(dat: Track[], spc: Track[]): Track[] {
  const byDay = new Map<number, number[][]>();
  for (const t of dat) {
    const s = start(t.d);
    if (!s) continue;
    const k = day(t.date);
    byDay.set(k, [...(byDay.get(k) ?? []), s]);
  }
  const extra = spc.filter((t) => {
    const s = start(t.d)!;
    const k = day(t.date);
    for (const dd of [k - 1, k, k + 1])
      for (const p of byDay.get(dd) ?? [])
        if (Math.hypot(p[0] - s[0], p[1] - s[1]) < 4.5) return false;
    return true;
  });
  return [...dat, ...extra].sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** The years and date range a period covers ("year=2011", "days=90", "from=…&to=…"). */
export function periodRange(period: string, now = new Date()) {
  const q = new URLSearchParams(period);
  if (q.get("year")) {
    const y = Number(q.get("year"));
    return { from: `${y}-01-01`, to: `${y}-12-31` };
  }
  if (q.get("days")) {
    const n = Number(q.get("days"));
    return {
      from: new Date(now.getTime() - n * 86400000).toISOString().slice(0, 10),
      to: now.toISOString().slice(0, 10),
    };
  }
  return { from: q.get("from") ?? "", to: q.get("to") ?? "" };
}

/** SPC database tracks for a period (empty for "famous" and for years past the files). */
export function useSpcTracks(period: string): Track[] | null {
  const [res, setRes] = useState<{ p: string; t: Track[] } | null>(null);
  useEffect(() => {
    let live = true;
    if (period === "famous") {
      queueMicrotask(() => live && setRes({ p: period, t: famousTracks() }));
      return () => {
        live = false;
      };
    }
    const { from, to } = periodRange(period);
    const y0 = Number(from.slice(0, 4));
    const y1 = Number(to.slice(0, 4));
    const ys: number[] = [];
    for (let y = Math.max(y0, SPC_FIRST); y <= Math.min(y1, SPC_LAST); y++)
      ys.push(y);
    Promise.all(ys.map(yearTracks)).then(
      (all) =>
        live &&
        // The same period again (a tab reopened) keeps the tracks it has.
        setRes((r) =>
          r?.p === period
            ? r
            : {
                p: period,
                t: all.flat().filter((t) => t.date >= from && t.date <= to),
              },
        ),
    );
    return () => {
      live = false;
    };
  }, [period]);
  return res?.p === period ? res.t : null;
}
