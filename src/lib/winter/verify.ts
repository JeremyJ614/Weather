/**
 * Snow totals that verify (W5-6). Once a day the jobs runner keeps WPC's day 1
 * odds of 4" and 8" of snow as a small JSON snapshot; the morning after, it
 * pulls the NWS Local Storm Reports of snow for the same 12Z to 12Z window and
 * grades how much of the snow that fell landed where the odds were drawn.
 * Only days with a snow forecast are kept (about 20 to 60 KB each).
 */
import { readJson, writeJson } from "@/lib/ops/store";
import type { Geometry } from "@/lib/nws/area";
import { gradeDay, type Grade, type Obs, type ZoneFeature } from "./grade";
import { probMap } from "./data";
import { OBS_BANDS } from "./style";

export { gradeDay, type Grade, type Obs, type ZoneFeature };

const DIR = "winter-verify";
const KEEP = 40;

export type SnowDay = {
  date: string;
  made: string;
  fc4: ZoneFeature[];
  fc8: ZoneFeature[];
  verified?: string;
  obs?: Obs[];
  grade?: Grade | null;
};
export type SnowIndexRow = {
  date: string;
  letter: string | null;
  reports: number;
  top: number;
  topAt: string;
};

const day = (t: Date) => t.toISOString().slice(0, 10);
const at12 = (date: string) => Date.parse(`${date}T12:00:00Z`);
const stamp = (t: number) =>
  new Date(t).toISOString().slice(0, 16).replace(/[-:T]/g, "");

const zones = async (kind: "snow4" | "snow8"): Promise<ZoneFeature[]> =>
  (await probMap(1, kind)).features.flatMap((f) =>
    f.geometry &&
    (f.geometry.type === "Polygon" || f.geometry.type === "MultiPolygon")
      ? [{ dn: Number(f.properties?.dn) || 1, g: f.geometry as Geometry }]
      : [],
  );

async function snowReports(date: string): Promise<Obs[]> {
  const from = at12(date);
  const r = await fetch(
    `https://mesonet.agron.iastate.edu/geojson/lsr.php?sts=${stamp(from)}&ets=${stamp(from + 864e5)}&fmt=geojson`,
    { cache: "no-store", signal: AbortSignal.timeout(20000) },
  );
  if (!r.ok) throw new Error(`IEM ${r.status}`);
  const d = (await r.json()) as {
    features?: {
      properties?: {
        typetext?: string;
        magnitude?: string;
        city?: string;
        state?: string;
      };
      geometry?: { coordinates?: [number, number] };
    }[];
  };
  const best = new Map<string, Obs>();
  for (const f of d.features ?? []) {
    const p = f.properties ?? {};
    if (!/SNOW/i.test(p.typetext ?? "") || /BLOWING/i.test(p.typetext ?? ""))
      continue;
    const inches = Number(p.magnitude);
    const [lon, lat] = f.geometry?.coordinates ?? [NaN, NaN];
    if (!(inches > 0) || !Number.isFinite(lat)) continue;
    const place = [p.city, p.state].filter(Boolean).join(", ");
    const key = `${lon.toFixed(2)},${lat.toFixed(2)}`;
    const o: Obs = [
      +lon.toFixed(3),
      +lat.toFixed(3),
      +inches.toFixed(1),
      place,
    ];
    if (!best.has(key) || best.get(key)![2] < inches) best.set(key, o);
  }
  return [...best.values()].sort((a, b) => b[2] - a[2]).slice(0, 600);
}

/** Hourly from the jobs runner: snapshot today's odds once, verify yesterday's once. */
export async function snowVerifyTick(now = new Date()) {
  const index = await readJson<SnowIndexRow[]>(`${DIR}/index.json`, []);
  const out: Record<string, unknown> = {};
  const today = day(now);
  const h = now.getUTCHours();

  if (h >= 10 && h < 18) {
    const have = await readJson<SnowDay | null>(`${DIR}/${today}.json`, null);
    if (!have) {
      const [fc4, fc8] = await Promise.all([zones("snow4"), zones("snow8")]);
      if (fc4.length) {
        await writeJson(`${DIR}/${today}.json`, {
          date: today,
          made: now.toISOString(),
          fc4,
          fc8,
        } satisfies SnowDay);
        out.snapshot = today;
      }
    }
  }

  const yday = day(new Date(now.getTime() - 864e5));
  if (h >= 15 && !index.some((r) => r.date === yday)) {
    const snap = await readJson<SnowDay | null>(`${DIR}/${yday}.json`, null);
    if (snap && !snap.verified) out.verified = await verifySnap(snap, now);
  }
  return out;
}

/**
 * Grades one day's odds against that day's snow reports, saves it and adds it to the index.
 * Also used to fill past days from WPC's own archive of its day 1 odds (scripts/jobs/run.ts
 * snowfill), so the tab starts with the season so far.
 */
export async function verifySnap(snap: SnowDay, now = new Date()) {
  const obs = await snowReports(snap.date);
  // Storm totals are often posted the morning after the snow ended, so a report also counts
  // when it lands in the previous day's odds; WPC's odds cover the lower 48 only.
  const prev = await readJson<SnowDay | null>(
    `${DIR}/${day(new Date(at12(snap.date) - 864e5))}.json`,
    null,
  );
  const lower48 = obs.filter(
    (o) => o[0] > -125.5 && o[0] < -66 && o[1] > 24 && o[1] < 50,
  );
  const grade = gradeDay(
    [...snap.fc4, ...(prev?.fc4 ?? [])],
    [...snap.fc8, ...(prev?.fc8 ?? [])],
    lower48,
  );
  await writeJson(`${DIR}/${snap.date}.json`, {
    ...snap,
    verified: now.toISOString(),
    obs,
    grade,
  } satisfies SnowDay);
  const top = obs[0];
  const row: SnowIndexRow = {
    date: snap.date,
    letter: grade?.letter ?? null,
    reports: obs.length,
    top: top?.[2] ?? 0,
    topAt: top?.[3] ?? "",
  };
  const index = await readJson<SnowIndexRow[]>(`${DIR}/index.json`, []);
  await writeJson(
    `${DIR}/index.json`,
    [row, ...index.filter((r) => r.date !== snap.date)]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, KEEP),
  );
  return row;
}

export const snowIndex = () =>
  readJson<SnowIndexRow[]>(`${DIR}/index.json`, []);

/** One verified day as two colored GeoJSON layers for the side by side maps. */
export async function snowDayLayers(
  date: string,
  colors: Record<string, string> = {},
) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const d = await readJson<SnowDay | null>(`${DIR}/${date}.json`, null);
  if (!d) return null;
  const { pick } = await import("@/lib/colors/pick");
  const { PROB } = await import("./style");
  const forecast = {
    type: "FeatureCollection" as const,
    features: d.fc4.map((f) => ({
      type: "Feature" as const,
      geometry: f.g,
      properties: {
        dn: f.dn,
        label: PROB[f.dn - 1]?.label ?? "",
        color: pick(
          colors,
          `winter:prob:${f.dn}`,
          PROB[f.dn - 1]?.color ?? "#888888",
        ),
      },
    })),
  };
  const observed = {
    type: "FeatureCollection" as const,
    features: (d.obs ?? [])
      .slice()
      .reverse()
      .map((o) => {
        const b = OBS_BANDS.findLastIndex((x) => o[2] >= x.min);
        const band = OBS_BANDS[Math.max(0, b)]!;
        return {
          type: "Feature" as const,
          geometry: { type: "Point" as const, coordinates: [o[0], o[1]] },
          properties: {
            label: `${o[2]}″ ${o[3]}`,
            r: 3 + Math.max(0, b) * 1.6,
            color: pick(colors, `winter:obs:${Math.max(0, b)}`, band.color),
          },
        };
      }),
  };
  return {
    date: d.date,
    grade: d.grade ?? null,
    verified: d.verified ?? null,
    forecast,
    observed,
  };
}
