import { fetchRun, fileFor, type RunFiles } from "@/features/models/runs";
import { inColors } from "@/lib/colors/cv";
import type { Colors } from "@/lib/colors/pick";
import { indexUrl } from "@/lib/models/tpl";
import type { Conditions } from "@/lib/weather/conditions";
import type { WeatherBundle } from "@/lib/weather/types";
import type { Report } from "@/lib/warnings/reports";
import type { Look } from "@/lib/newsroom/looks";
import type { Relief } from "../map/relief";

/**
 * Everything the studio's boards are made from (Newsroom 9.1). All of it is live and from public
 * sources; each answer is kept a few minutes so a show's boards agree with each other.
 */
export type Spot = {
  label: string;
  lat: number;
  lon: number;
};
const kept = new Map<string, { at: number; p: Promise<unknown> }>();
export function hold<T>(key: string, minutes: number, load: () => Promise<T>) {
  const have = kept.get(key);
  if (have && Date.now() - have.at < minutes * 60_000)
    return have.p as Promise<T>;
  const p = load();
  kept.set(key, { at: Date.now(), p });
  p.catch(() => {
    if (kept.get(key)?.p === p) kept.delete(key);
  });
  return p;
}
/** Forgets every answer: the next boards are made from the newest data. */
export const refresh = () => kept.clear();

async function get<T>(url: string, ms = 25_000): Promise<T> {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(`${r.status}`);
  return (await r.json()) as T;
}
const at = (s: Spot) => `lat=${s.lat.toFixed(3)}&lon=${s.lon.toFixed(3)}`;

export const forecast = (s: Spot) =>
  hold(`wx${at(s)}`, 10, () =>
    get<WeatherBundle>(`/api/weather?${at(s)}&hours=168`),
  );
export const current = (s: Spot) =>
  hold(`now${at(s)}`, 5, () => get<Conditions>(`/api/conditions?${at(s)}`));
export type Alert = {
  id: string;
  event: string;
  headline: string;
  severity: string;
  expires: string;
};
export const alertsAt = (s: Spot) =>
  hold(`al${at(s)}`, 3, async () =>
    (
      await get<{ alerts: Alert[] }>(`/api/warnings/point?${at(s)}`)
    ).alerts.filter((a) => !/replaced|cancel/i.test(a.headline)),
  );
type Geo = { type: string; coordinates: unknown };
export type Shape = {
  properties: { event?: string; label?: string; level?: number; fill: string };
  geometry: Geo;
};
const shapes = (k: string, minutes: number) =>
  hold(
    `geo${k}`,
    minutes,
    async () =>
      (
        await get<{ features: Shape[] }>(
          inColors(`/api/maps/geo?k=${k}`),
          40_000,
        )
      ).features,
  );
export const alertShapes = () => shapes("alerts", 4);
export const outlook = (day: number) => shapes(`spc${day}`, 15);
const CODES = ["TSTM", "MRGL", "SLGT", "ENH", "MDT", "HIGH"];
export type SpcDay = { day: number; step: number; cat: string | null };
export const spcAt = (s: Spot) =>
  hold(`spc${at(s)}`, 15, async () =>
    (await get<{ days: SpcDay[] }>(`/api/spc/point?${at(s)}`)).days.map(
      // The step counts "none" as 0 and plain thunderstorms as 1.
      (d) => ({ ...d, cat: CODES[d.step - 1] ?? null }),
    ),
  );
export const reports = (hours: number) =>
  hold(
    `lsr${hours}`,
    5,
    async () =>
      (await get<{ reports: Report[] }>(`/api/reports?hours=${hours}`)).reports,
  );

export type Ob = {
  station: string;
  name: string;
  lat: number;
  lon: number;
  temp: number;
  dew: number | null;
  wind: number | null;
  gust: number | null;
  dir: number | null;
  high: number | null;
  low: number | null;
  at: number;
};
/** What the airports of a state measured last (Iowa State's archive of the NWS network). */
const measured = (st: string) =>
  hold(`ob${st}`, 5, async () => {
    const d = await get<{ data: Record<string, number | string | null>[] }>(
      `https://mesonet.agron.iastate.edu/api/1/currents.json?networkclass=ASOS&state=${st}`,
    );
    const n = (v: unknown) => (typeof v === "number" ? v : null);
    const mph = (v: unknown) =>
      typeof v === "number" ? Math.round(v * 1.15078) : null;
    return d.data.flatMap((x): Ob[] => {
      const t = Date.parse(String(x.utc_valid));
      if (
        n(x.tmpf) === null ||
        typeof x.lat !== "number" ||
        typeof x.lon !== "number" ||
        !(Date.now() - t < 2.2 * 3600_000)
      )
        return [];
      return [
        {
          station: String(x.station),
          name: String(x.name ?? ""),
          lat: x.lat,
          lon: x.lon,
          temp: x.tmpf as number,
          dew: n(x.dwpf),
          wind: mph(x.sknt),
          gust: mph(x.gust),
          dir: n(x.drct),
          high: n(x.max_tmpf),
          low: n(x.min_tmpf),
          at: t,
        },
      ];
    });
  });
export async function observed(states: string[]) {
  const all = await Promise.allSettled(states.slice(0, 9).map(measured));
  return all.flatMap((a) => (a.status === "fulfilled" ? a.value : []));
}

export const satTimes = () =>
  hold(
    "sat",
    6,
    async () =>
      (
        await get<{ times: string[] }>(
          "/api/sat/times?l=GOES-East_ABI_GeoColor",
        )
      ).times,
  );

/* ---------- NOAA's model files, read on this device */

export type Run = RunFiles & { cycles: string[] };
export const hrrr = () =>
  hold(
    "hrrr",
    15,
    async () => (await fetchRun<Run & never>("hrrr")).run as Run,
  );
/** When a run started, from its name ("2026122418"). */
export const started = (cycle: string) =>
  Date.UTC(
    +cycle.slice(0, 4),
    +cycle.slice(4, 6) - 1,
    +cycle.slice(6, 8),
    +cycle.slice(8, 10),
  );
export const hrrrFile = (r: Run, cycle: string, fh: number) =>
  fileFor(r, cycle, {}, fh).url;

const NBM = "https://noaa-nbm-grib2-pds.s3.amazonaws.com";
const two = (n: number) => String(n).padStart(2, "0");
export const nbmFile = (start: number, fh: number, part: "core" | "qmd") => {
  const d = new Date(start);
  const day = `${d.getUTCFullYear()}${two(d.getUTCMonth() + 1)}${two(d.getUTCDate())}`;
  const h = two(d.getUTCHours());
  return `${NBM}/blend.${day}/${h}/${part}/blend.t${h}z.${part}.f${String(fh).padStart(3, "0")}.co.grib2`;
};
const HOUR = 3600_000;
/** Whether a file is up. The Blend's bucket only answers browsers that ask for the file itself. */
const isUp = async (url: string) => {
  const r = await fetch(url, { signal: AbortSignal.timeout(12_000) }).catch(
    () => null,
  );
  void r?.body?.cancel().catch(() => {});
  return !!r?.ok;
};
/**
 * The National Blend's file for a moment, from the newest run that has it: every hour for hourly
 * things, midnight and noon UTC for highs, lows and totals.
 */
export const blendAt = (
  target: number,
  part: "core" | "qmd" = "core",
  every: 1 | 12 = 12,
) =>
  hold(`nbm${part}${every}${target}`, 20, async () => {
    const step = every * HOUR;
    let run = Math.floor((Date.now() - 65 * 60_000) / step) * step;
    for (let i = 0; i < 4; i++, run -= step) {
      const fh = Math.round((target - run) / HOUR);
      if (fh < 1) continue;
      const url = nbmFile(run, fh, part);
      if (await isUp(indexUrl(url))) return { run, fh, url };
    }
    throw new Error("NOAA's National Blend isn't answering.");
  });
/** The newest midnight or noon run whose totals out to `hours` are up. */
export const blendRun = (part: "core" | "qmd", hours: number) =>
  hold(`nbmrun${part}${hours}`, 20, async () => {
    const step = 12 * HOUR;
    let run = Math.floor((Date.now() - 65 * 60_000) / step) * step;
    for (let i = 0; i < 3; i++, run -= step) {
      if (await isUp(indexUrl(nbmFile(run, hours, part)))) return run;
    }
    throw new Error("NOAA's National Blend isn't answering.");
  });

/* ---------- the record books */

type Acis = {
  meta?: { name?: string; valid_daterange?: [string, string][] };
  data?: string[][];
  smry?: [string, string][];
};
const acis = async <T>(path: string, body: unknown) => {
  const r = await fetch(`https://data.rcc-acis.org/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  if (!r.ok) throw new Error(`${r.status}`);
  return (await r.json()) as T;
};
export type Books = {
  station: string;
  /** First year on record. */
  since: string;
  normal: { hi: number | null; lo: number | null };
  record: { hi: [number, string] | null; lo: [number, string] | null };
  yesterday: { hi: number | null; lo: number | null; rain: string };
  month: { rain: number | null; normal: number | null };
};
/** Records and normals for a day at the nearest long-running station (Regional Climate Centers). */
export const recordBooks = (s: Spot, ymd: string) =>
  hold(`acis${at(s)}${ymd}`, 180, async (): Promise<Books> => {
    const near = await acis<{
      meta: {
        name: string;
        sids: string[];
        ll: [number, number];
        valid_daterange: [string, string][];
      }[];
    }>("StnMeta", {
      bbox: [s.lon - 0.9, s.lat - 0.75, s.lon + 0.9, s.lat + 0.75].join(),
      elems: "maxt",
      meta: "name,sids,ll,valid_daterange",
    });
    const recent = new Date(Date.parse(ymd) - 20 * 86400_000)
      .toISOString()
      .slice(0, 10);
    const air = near.meta
      .filter(
        (m) =>
          m.sids.some((x) => x.endsWith(" 3")) &&
          (m.valid_daterange[0]?.[1] ?? "") > recent &&
          (m.valid_daterange[0]?.[0] ?? "9") < "1996",
      )
      .sort(
        (a, b) =>
          Math.hypot(a.ll[0] - s.lon, a.ll[1] - s.lat) -
          Math.hypot(b.ll[0] - s.lon, b.ll[1] - s.lat),
      )
      .slice(0, 3)
      .map((m) => m.sids.find((x) => x.endsWith(" 3"))!);
    // A city's joined-up record goes back much further than its airport alone.
    const ids = air.flatMap((id) => [`${id.slice(0, -2)}thr 9`, id]);
    const day = ymd.slice(5);
    const before = new Date(Date.parse(ymd) - 86400_000)
      .toISOString()
      .slice(0, 10);
    const best = (name: string, reduce: string) => ({
      name,
      interval: [1, 0, 0],
      duration: 1,
      smry: { reduce, add: "date" },
      smry_only: 1,
    });
    const normal = (name: string) => ({
      name,
      interval: "dly",
      duration: "dly",
      normal: "1",
    });
    for (const sid of ids) {
      const [a, b] = await Promise.all([
        acis<Acis>("StnData", {
          sid,
          sdate: `1870-${day}`,
          edate: ymd,
          elems: [best("maxt", "max"), best("mint", "min")],
          meta: "name,valid_daterange",
        }),
        acis<Acis>("StnData", {
          sid,
          sdate: before,
          edate: ymd,
          elems: [
            normal("maxt"),
            normal("mint"),
            { name: "maxt" },
            { name: "mint" },
            { name: "pcpn" },
            { name: "pcpn", duration: "mtd", reduce: "sum" },
            { name: "pcpn", duration: "mtd", reduce: "sum", normal: "1" },
          ],
          meta: "name",
        }),
      ]).catch(() => [null, null]);
      if (!a?.smry || !b?.data?.length) continue;
      const n = (v: string | undefined) =>
        v !== undefined && Number.isFinite(parseFloat(v))
          ? parseFloat(v)
          : null;
      const rec = (v: [string, string] | undefined) =>
        v && n(v[0]) !== null
          ? ([n(v[0])!, v[1].slice(0, 4)] as [number, string])
          : null;
      const last = b.data.at(-1)!;
      const prev = b.data[0];
      return {
        station: (a.meta?.name ?? "").replace(/ AP$| AIRPORT$/i, ""),
        since: a.meta?.valid_daterange?.[0]?.[0]?.slice(0, 4) ?? "",
        normal: { hi: n(last[1]), lo: n(last[2]) },
        record: { hi: rec(a.smry[0]), lo: rec(a.smry[1]) },
        yesterday: { hi: n(prev[3]), lo: n(prev[4]), rain: prev[5] ?? "" },
        month: { rain: n(last[6]) ?? n(prev[6]), normal: n(last[7]) },
      };
    }
    throw new Error("No long-running weather station is close by.");
  });

/** What a board is made with. */
export type Ctx = {
  place: Spot;
  /** The place's own clock. */
  tz: string;
  colors?: Colors;
  now: number;
  /** The picture's size in broadcast pixels. */
  w: number;
  h: number;
  tall: boolean;
  relief: Relief;
  look: Look;
  /** Who is presenting, the show's name, and where to send people. */
  who: string;
  show: string;
  site: string;
  role: string;
};
