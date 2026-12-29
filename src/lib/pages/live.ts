import "server-only";
import { unstable_cache } from "next/cache";
import { preload } from "react-dom";
import type { Placed } from "@/app/climate-extremes/ExtremesView";
import type { Ledger } from "@/app/storm-chasing-outlook/ChaseParts";
import { chaseDay, saveChase, type ChaseDay } from "@/lib/chase/engine";
import { getColors, COLORS_TAG } from "@/lib/colors/server";
import { liveExtremes, weekRecords } from "@/lib/extremes/data";
import { activeFires, fireOutlook } from "@/lib/fire/data";
import { eroDays } from "@/lib/flood/data";
import { cpcHazards, droughtNow, droughtTrend } from "@/lib/hazards/data";
import { getMapConfig } from "@/lib/map/settings-server";
import { project } from "@/lib/map/usAlbers";
import {
  patternIndex,
  readCache,
  regionalOutlook,
  type Period,
} from "@/lib/patterns/data";
import type { Season } from "@/lib/patterns/season";
import { riverBoard } from "@/lib/rivers/data";
import { nationalScore, recentSnaps } from "@/lib/sswxcon/live";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { WORLD_BASINS } from "@/lib/tropical/jtwc";
import { getOutlook } from "@/lib/tropical/nhc";
import { worldStorms } from "@/lib/tropical/world";
import { citySnow, nationalWinterAlerts, probSummary } from "@/lib/winter/data";
import type { LiveCopy } from "./copy";

/**
 * The pages whose numbers come from slow national feeds (free limits, 2026-12-22).
 *
 * Vercel's free plan counts a cache write for every 8 KB of a page that is rebuilt, and React
 * writes the pieces of a page in a different order each time, so even a rebuild with the same
 * numbers counts in full (about 50 writes a page). Rebuilding these every 5 to 30 minutes would
 * have used the month's allowance in days once people kept them open. So a page now keeps a copy
 * of its numbers that is remade a few times a day, shown the instant the page opens, and the
 * browser swaps in the newest from /api/live/<page>, which the edge holds with no cache writes.
 */

const winter = async () => {
  const [odds, alerts, cities] = await Promise.all([
    probSummary().catch((): Record<string, number> => ({})),
    nationalWinterAlerts().catch(() => null),
    citySnow().catch(() => null),
  ]);
  return { odds, alerts, cities };
};

const extremes = async () => {
  const [now, records] = await Promise.all([
    liveExtremes().catch(() => null),
    weekRecords().catch(() => []),
  ]);
  if (!now && !records.length) return null;
  // The leaders of each measure, placed on the national map here (the phone draws dots).
  const live = now
    ? (Object.fromEntries(
        Object.entries(now.scopes).map(([scope, m]) => [
          scope,
          Object.fromEntries(
            Object.entries(m).map(([k, list]) => [
              k,
              list.map((st) => {
                const p = project(st.lon, st.lat);
                const on = p.x >= 0 && p.x <= 975 && p.y >= 0 && p.y <= 610;
                return { ...st, x: on ? p.x : null, y: on ? p.y : null };
              }),
            ]),
          ),
        ]),
      ) as Placed)
    : null;
  return {
    live,
    at: now?.at ?? null,
    stations: now?.stations ?? 0,
    records,
  };
};

const rivers = async () => {
  const board = await riverBoard().catch(() => null);
  if (!board) return null;
  // Said in Central time here, so the page and the phone agree on it.
  const at = Date.now();
  const ct = (t: number, o: Intl.DateTimeFormatOptions) =>
    new Date(t).toLocaleString("en-US", { timeZone: "America/Chicago", ...o });
  return {
    ...board,
    asOf: new Date(at).toISOString(),
    stamp: `${ct(at, { hour: "numeric", minute: "2-digit" })} CT`,
    days: [1, 2, 3, 4, 5].map((d) =>
      ct(at + d * 86400_000, { weekday: "short" }),
    ),
  };
};

const tropical = async () => {
  const colors = await getColors();
  const [data, world] = await Promise.all([
    getOutlook(colors).catch(() => null),
    worldStorms().catch(() => null),
  ]);
  if (!data) return null;
  return {
    data,
    world:
      world?.map((w) => ({
        code: w.code,
        title: w.title,
        mph: w.mph,
        kt: w.kt,
        where: WORLD_BASINS[w.basin],
        source: w.source,
        lat: w.lat,
        lon: w.lon,
        gustKt: w.gustKt,
        pressure: w.pressure,
        dir: w.dir,
        speedMph: w.speedMph,
        valid: w.valid,
        peakKt: w.forecast.length
          ? Math.max(...w.forecast.map((f) => f.kt))
          : null,
      })) ?? null,
  };
};

const patterns = async () => {
  const [outlook, index, ero, cpc, stored] = await Promise.all([
    regionalOutlook().catch(() => null),
    patternIndex().catch(() => null),
    eroDays().catch(() => null),
    cpcHazards().catch(() => null),
    readCache().catch(() => ({})) as Promise<Record<string, unknown>>,
  ]);
  const eroTop = ero ? Math.max(0, ...ero.map((d) => d.top)) : null;
  return {
    outlook,
    index,
    eroTop,
    eroDay: ero?.find((d) => d.top === eroTop)?.day ?? null,
    hazards: cpc ? [...new Set(cpc.list.map((h) => h.label))] : null,
    periods: Object.fromEntries(
      ["yesterday", "week", "month", "year"]
        .filter((k) => stored[k])
        .map((k) => [k, stored[k] as Period]),
    ) as Partial<Record<string, Period>>,
    season: (stored.season as Season | undefined) ?? null,
  };
};

const fire = async () => {
  const colors = await getColors();
  const [fires, d1, d2] = await Promise.all([
    activeFires().catch(() => null),
    fireOutlook(1, colors).catch(() => null),
    fireOutlook(2, colors).catch(() => null),
  ]);
  if (!fires && !d1 && !d2) return null;
  return {
    fires,
    outlooks: [
      { day: 1, valid: d1?.valid ?? null, areas: d1?.areas ?? null },
      { day: 2, valid: d2?.valid ?? null, areas: d2?.areas ?? null },
    ],
  };
};

const flooding = async () => {
  const days = await eroDays().catch(() => []);
  return days.length ? { days } : null;
};

const hazards = async () => {
  const colors = await getColors();
  const [haz, now, trend] = await Promise.all([
    cpcHazards(colors).catch(() => null),
    droughtNow(colors).catch(() => null),
    droughtTrend().catch(() => []),
  ]);
  if (!haz && !now) return null;
  return {
    hazards: haz?.list ?? null,
    national: now ? { week: now.week, pct: now.national } : null,
    trend,
  };
};

const con = async () => {
  const [national, snaps] = await Promise.all([
    nationalScore().catch(() => null),
    // A build without the database (CI) has an empty trend; the feed fills it.
    recentSnaps().catch(() => []),
  ]);
  return national ? { national, snaps } : null;
};

const chaseRows = async (today: string) => {
  const db = supabaseAdmin();
  const [{ data: row }, { data: year }] = await Promise.all([
    db.from("chase_days").select("data").eq("day", today).maybeSingle(),
    db
      .from("chase_days")
      .select("day, top_score, spc_cat, tornado_pct, place, generated_at")
      .gte("day", `${today.slice(0, 4)}-01-01`)
      .order("day"),
  ]);
  return [row, year] as const;
};

/**
 * Today's targets and the year so far. The daily scan runs after SPC's midday outlook; before it
 * has, the first visit of the day runs it.
 */
const chase = async () => {
  const today = chaseDay();
  const [row, year] = await chaseRows(today).catch(() => [null, null]);
  let day = (row?.data as ChaseDay | undefined) ?? null;
  let ledger = (year ?? []) as Ledger[number][];
  if (!day) {
    // If it can't be saved (no service key, database busy), the fresh scan still shows.
    day = await saveChase(true).catch(() => null);
    if (day && !ledger.some((l) => l.day === day!.day))
      ledger = [
        ...ledger,
        {
          day: day.day,
          top_score: day.targets[0]?.score ?? 0,
          spc_cat: null,
          tornado_pct: day.targets[0]?.spc.torn ?? 0,
          place: day.targets[0]?.place ?? null,
        },
      ];
  }
  if (!day) return null;
  // Where the targets have been is for admins only (Admin → Outlook accuracy), so it isn't sent here.
  const open: ChaseDay = { ...day };
  delete open.scans;
  delete open.earlier;
  delete open.moved;
  return { day: open, ledger };
};

/**
 * `off`: the page's switch in admin → Modules. `ttl`: seconds the edge holds the feed. `day`: set
 * when an answer is only right for its own day, so yesterday's isn't held past midnight.
 */
export const LIVE = {
  "winter-center": { off: "winter", ttl: 600, load: winter },
  "climate-extremes": { off: "extremes", ttl: 600, load: extremes },
  "river-flood-gauges": { off: "rivers", ttl: 600, load: rivers },
  "tropical-outlook": { off: "tropical", ttl: 600, load: tropical },
  "weather-patterns": { off: "patterns", ttl: 1800, load: patterns },
  "fire-weather": { off: "fire", ttl: 900, load: fire },
  "flooding-outlook": { off: "flooding", ttl: 1800, load: flooding },
  "hazards-droughts": { off: "hazards", ttl: 3600, load: hazards },
  sswxcon: { off: "sswxcon", ttl: 120, load: con },
  "storm-chasing-outlook": {
    off: "chase",
    ttl: 300,
    load: chase,
    day: chaseDay,
  },
} as const;
export type LivePage = keyof typeof LIVE;
export type LiveData<K extends LivePage> = NonNullable<
  Awaited<ReturnType<(typeof LIVE)[K]["load"]>>
>;

/** The copy inside a page is remade this often at most: four times a day. */
const COPY_S = 6 * 3600;

/** The feed alone, for a page whose numbers are only right today: nothing older is ever shown. */
export async function pageFeed<K extends LivePage>(
  page: K,
): Promise<LiveCopy<LiveData<K>>> {
  const url = `/api/live/${page}`;
  preload(url, { as: "fetch", crossOrigin: "anonymous" });
  return { url, ttl: LIVE[page].ttl, at: 0, data: null };
}

/** A page's own copy of its numbers, with the address of the newest (which starts loading with the page). */
export async function pageCopy<K extends LivePage>(
  page: K,
): Promise<LiveCopy<LiveData<K>>> {
  const { ttl, load } = LIVE[page];
  const [{ cv }, copy] = await Promise.all([
    getMapConfig(),
    unstable_cache(
      async () => {
        const data = await load();
        if (!data) throw new Error("nothing to show yet");
        return { at: Date.now(), data: data as LiveData<K> };
      },
      ["page-copy", page],
      // Colors are drawn into some of them.
      { revalidate: COPY_S, tags: [COLORS_TAG] },
    )().catch(() => null),
  ]);
  const url = `/api/live/${page}${cv ? `?cv=${cv}` : ""}`;
  preload(url, { as: "fetch", crossOrigin: "anonymous" });
  return { url, ttl, at: copy?.at ?? 0, data: copy?.data ?? null };
}
