import "server-only";
import { meteoFetch } from "@/lib/meteo/fetch";
import { anonSelect } from "@/lib/supabase/anon";
import { MODEL_CITIES } from "./cities";
import {
  FIGHTERS,
  agreement,
  fighter,
  gridAround,
  record,
  type Score,
} from "./showdown-core";

export type Corner = {
  key: string;
  label: string;
  org: string;
  res: string;
  style: string;
  city: number;
  /** The city's amount on each day, so the video can play the fight round by round. */
  daily: number[];
  grid: (number | null)[];
  max: number;
  record: { temp: number | null; precip: number | null; n: number } | null;
};
export type Showdown = {
  city: string;
  lat: number;
  lon: number;
  kind: "rain" | "snow";
  days: number;
  nx: number;
  ny: number;
  pts: [number, number][];
  /** Local dates of each day (YYYY-MM-DD). */
  dates: string[];
  corners: Corner[];
  agree: number | null;
  leader: string | null;
};

/** Each model's rain or snow total over the next days on a grid around a city, plus its record. */
export async function showdown(
  cityName: string,
  kind: "rain" | "snow",
  days: number,
  keys: string[],
): Promise<Showdown> {
  const c =
    MODEL_CITIES.find((x) => x[0] === cityName) ??
    MODEL_CITIES.find((x) => x[0] === "Denver")!;
  const [city, lat, lon] = c;
  const { pts, nx, ny } = gridAround(lat, lon);
  const all = [[lat, lon] as [number, number], ...pts];
  const fs = keys
    .map(fighter)
    .filter((f): f is (typeof FIGHTERS)[number] => !!f);
  const v = kind === "snow" ? "snowfall_sum" : "precipitation_sum";
  const r = await meteoFetch(
    `https://api.open-meteo.com/v1/forecast?latitude=${all.map((p) => p[0]).join(",")}&longitude=${all.map((p) => p[1]).join(",")}&daily=${v}&models=${fs.map((f) => f.id).join(",")}&precipitation_unit=inch&timezone=auto&forecast_days=${days}`,
    { next: { revalidate: 10800 }, signal: AbortSignal.timeout(20000) },
  );
  if (!r.ok) throw new Error(String(r.status));
  const list = (await r.json()) as {
    daily: Record<string, (number | null)[]>;
  }[];
  const sum = (a?: (number | null)[]) =>
    a?.some((x) => x != null)
      ? +a.reduce<number>((s, x) => s + (x ?? 0), 0).toFixed(2)
      : null;
  const since = new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10);
  const rows =
    (await anonSelect<Score[]>(
      "model_scores",
      `select=model,hi_err,lo_err,precip_err&scored=eq.true&day=gte.${since}`,
      { revalidate: 3600 },
    )) ?? [];
  const rec = record(rows);
  const corners: Corner[] = fs
    .map((f) => {
      const vals = list.map((p) => sum(p.daily[`${v}_${f.id}`]));
      const grid = vals.slice(1);
      return {
        key: f.key,
        label: f.label,
        org: f.org,
        res: f.res,
        style: f.style,
        city: vals[0] ?? NaN,
        daily: (list[0]?.daily[`${v}_${f.id}`] ?? []).map(
          (x) => +(x ?? 0).toFixed(2),
        ),
        grid,
        max: Math.max(0, ...grid.map((x) => x ?? 0)),
        record: rec[f.key] ?? null,
      };
    })
    .filter((x) => Number.isFinite(x.city));
  const ranked = Object.entries(rec)
    .filter(([, x]) => x.temp != null && x.n >= 20)
    .sort((a, b) => a[1].temp! - b[1].temp!);
  return {
    city,
    lat,
    lon,
    kind,
    days,
    nx,
    ny,
    pts,
    dates: (list[0]?.daily.time ?? []) as unknown as string[],
    corners,
    agree: agreement(corners.map((x) => x.city)),
    leader: ranked[0]?.[0] ?? null,
  };
}
