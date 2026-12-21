import "server-only";
import type { Level, Sounding } from "./thermo";
import { MODELS, type ModelId } from "./models";

/**
 * Soundings: weather balloons (the latest 00Z/12Z launches, Iowa Environmental Mesonet's
 * RAOB archive) and model soundings, every forecast hour of the newest run: HRRR, RRFS, RAP
 * and GFS at the BUFKIT site nearest a point, ECMWF and the Canadian model at the point itself
 * (Open-Meteo pressure levels).
 */
const IEM = "https://mesonet.agron.iastate.edu";
const UA = { "User-Agent": "StormSync Weather (https://weather.sswx.space)" };

export { MODELS, type ModelId };

const r1 = (v: number | null | undefined) =>
  v == null || !Number.isFinite(v) ? null : Math.round(v * 10) / 10;

export type Station = { id: string; name: string; lat: number; lon: number };

/** Latest synoptic time (00/12Z) that has most launches in, as YYYYMMDDHH00. */
function synoptic(now: number, back: number) {
  const d = new Date(now - 90 * 60000); // launches post about 1.5 h after the hour
  d.setUTCHours(d.getUTCHours() >= 12 ? 12 : 0, 0, 0, 0);
  d.setTime(d.getTime() - back * 12 * 3600000);
  return d.toISOString().slice(0, 13).replace(/[-T]/g, "") + "00";
}

type Raw = {
  station: string;
  valid: string;
  profile: Record<string, number | null>[];
};

async function launches(ts: string): Promise<Raw[]> {
  const r = await fetch(`${IEM}/json/raob.py?ts=${ts}`, {
    headers: UA,
    next: { revalidate: 900 },
    signal: AbortSignal.timeout(30000),
  });
  if (!r.ok) throw new Error(`raob ${r.status}`);
  return ((await r.json()) as { profiles?: Raw[] }).profiles ?? [];
}

async function sites(): Promise<Map<string, Station>> {
  const r = await fetch(`${IEM}/geojson/network/RAOB.geojson`, {
    headers: UA,
    next: { revalidate: 86400 },
    signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) throw new Error(`raob sites ${r.status}`);
  const j = (await r.json()) as {
    features: {
      id: string;
      properties: { sname: string; state?: string };
      geometry: { coordinates: [number, number] };
    }[];
  };
  return new Map(
    j.features.map((f) => [
      f.id,
      {
        id: f.id,
        name: `${f.properties.sname.split(" -- ")[0]}${f.properties.state ? `, ${f.properties.state}` : ""}`,
        lon: f.geometry.coordinates[0],
        lat: f.geometry.coordinates[1],
      },
    ]),
  );
}

/** The newest launch time with at least 20 stations in, and those stations. */
export async function balloons(now = Date.now()) {
  const where = await sites();
  for (let back = 0; back < 3; back++) {
    const ts = synoptic(now, back);
    const list = await launches(ts).catch(() => []);
    if (list.length < 20) continue;
    return {
      ts,
      valid: list[0].valid,
      stations: list
        .map((p) => where.get(p.station))
        .filter((s): s is Station => !!s && s.lat > 10),
    };
  }
  return null;
}

/** One balloon sounding at a launch time. */
export async function balloon(id: string, ts: string) {
  const [list, where] = await Promise.all([launches(ts), sites()]);
  const p = list.find((x) => x.station === id);
  if (!p) return null;
  const levels: Level[] = p.profile
    .filter((l) => l.pres != null && l.hght != null && l.tmpc != null)
    .map((l) => [
      r1(l.pres)!,
      Math.round(l.hght!),
      r1(l.tmpc)!,
      r1(l.dwpc),
      l.drct == null ? null : Math.round(l.drct),
      r1(l.sknt),
    ]);
  return { station: where.get(id) ?? null, valid: p.valid, levels };
}

/** Every forecast hour of the newest run: at the point (Open-Meteo) or its BUFKIT site. */
export async function modelSoundings(model: ModelId, lat: number, lon: number) {
  const def = MODELS.find((m) => m.id === model);
  if (def?.from === "om") return omSoundings(def, lat, lon);
  try {
    return await bufkitSoundings(model, lat, lon);
  } catch (e) {
    // IEM's BUFKIT feed unreachable: the same model family from Open-Meteo, labelled as such.
    const sub = FALLBACK[model];
    if (!sub) throw e;
    const s = await omSoundings(sub, lat, lon);
    return s && { ...s, model, via: sub.via };
  }
}

/** Open-Meteo stand-ins while IEM is down (Open-Meteo serves HRRR and GFS, not RAP or RRFS). */
const HRRR_OM = {
  id: "HRRR",
  label: "HRRR",
  from: "om",
  om: "gfs_hrrr",
  hours: 48,
  step: 1,
  desc: "",
  via: "IEM is unreachable, so this is the HRRR from Open-Meteo at your point.",
} as const;
const FALLBACK: Partial<Record<ModelId, OmDef & { via: string }>> = {
  HRRR: HRRR_OM,
  RAP: {
    ...HRRR_OM,
    via: "IEM is unreachable, so the RAP is unavailable; this is the HRRR from Open-Meteo instead.",
  },
  RRFS: {
    ...HRRR_OM,
    via: "IEM is unreachable, so the RRFS is unavailable; this is the HRRR from Open-Meteo instead.",
  },
  GFS: {
    ...HRRR_OM,
    id: "GFS",
    label: "GFS",
    om: "gfs_global",
    hours: 180,
    step: 3,
    via: "IEM is unreachable, so this is the GFS from Open-Meteo at your point.",
  },
} as unknown as Partial<Record<ModelId, OmDef & { via: string }>>;

async function bufkitSoundings(model: ModelId, lat: number, lon: number) {
  const r = await fetch(
    `${IEM}/api/1/nws/bufkit.json?model=${model}&lat=${lat}&lon=${lon}&fall=1`,
    {
      headers: UA,
      next: { revalidate: 900 },
      signal: AbortSignal.timeout(12000),
    },
  );
  if (r.status === 404 || r.status === 422) return null;
  if (!r.ok) throw new Error(`bufkit ${r.status}`);
  const j = (await r.json()) as {
    lat: number;
    lon: number;
    source: { station: string; run_time: string };
    profiles: {
      forecast_hour: number;
      time: string;
      levels: Record<string, number | null>[];
    }[];
  };
  const hours: Sounding[] = j.profiles.map((p) => ({
    fh: p.forecast_hour,
    valid: p.time,
    levels: p.levels
      .filter(
        (l) =>
          l.PRES != null && l.PRES >= 100 && l.TMPC != null && l.HGHT != null,
      )
      .map((l) => [
        r1(l.PRES)!,
        Math.round(l.HGHT!),
        r1(l.TMPC)!,
        r1(l.DWPC),
        l.DRCT == null ? null : Math.round(l.DRCT),
        r1(l.SKNT),
      ]),
  }));
  return {
    model,
    station: j.source.station,
    lat: j.lat,
    lon: j.lon,
    run: j.source.run_time,
    hours,
  };
}

/** Pressure levels Open-Meteo serves (models without one return nulls there, skipped). */
const PL = [
  1000, 975, 950, 925, 900, 850, 800, 700, 600, 500, 400, 300, 250, 200, 150,
  100,
];
const PL_VARS = [
  "temperature",
  "dew_point",
  "wind_speed",
  "wind_direction",
  "geopotential_height",
] as const;
const SFC_VARS = [
  "surface_pressure",
  "temperature_2m",
  "dew_point_2m",
  "wind_speed_10m",
  "wind_direction_10m",
] as const;

type OmDef = Extract<(typeof MODELS)[number], { from: "om" }>;

/** The URL for one Open-Meteo model sounding (exported for the tests). */
export function omUrl(def: OmDef, lat: number, lon: number) {
  const hourly = [
    ...SFC_VARS,
    ...PL.flatMap((p) => PL_VARS.map((v) => `${v}_${p}hPa`)),
  ].join(",");
  return `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=${hourly}&models=${def.om}&forecast_hours=${def.hours}&wind_speed_unit=kn&timeformat=unixtime&timezone=GMT${def.step > 1 ? `&temporal_resolution=hourly_${def.step}` : ""}`;
}

type OmRes = {
  latitude: number;
  longitude: number;
  elevation: number;
  hourly: Record<string, (number | null)[]>;
};

/** One sounding per hour from Open-Meteo's columns: the surface, then every level above it. */
export function omProfiles(j: OmRes, runIso: string | null): Sounding[] {
  const h = j.hourly;
  const times = (h.time ?? []) as number[];
  const run = runIso ? Date.parse(runIso) : NaN;
  const out: Sounding[] = [];
  times.forEach((t, i) => {
    const ps = h.surface_pressure?.[i];
    const ts = h.temperature_2m?.[i];
    if (ps == null || ts == null) return;
    const levels: Level[] = [
      [
        r1(ps)!,
        Math.round(j.elevation),
        r1(ts)!,
        r1(h.dew_point_2m?.[i]),
        h.wind_direction_10m?.[i] == null
          ? null
          : Math.round(h.wind_direction_10m[i]!),
        r1(h.wind_speed_10m?.[i]),
      ],
    ];
    for (const p of PL) {
      const z = h[`geopotential_height_${p}hPa`]?.[i];
      const tc = h[`temperature_${p}hPa`]?.[i];
      // Levels under the ground (higher pressure than the surface) aren't real air.
      if (z == null || tc == null || p >= ps - 2 || z <= j.elevation + 10)
        continue;
      const d = h[`wind_direction_${p}hPa`]?.[i];
      levels.push([
        p,
        Math.round(z),
        r1(tc)!,
        r1(h[`dew_point_${p}hPa`]?.[i]),
        d == null ? null : Math.round(d),
        r1(h[`wind_speed_${p}hPa`]?.[i]),
      ]);
    }
    if (levels.length < 8) return;
    out.push({
      fh: Number.isFinite(run) ? Math.round((t * 1000 - run) / 3600000) : i,
      valid: new Date(t * 1000).toISOString().replace(".000Z", "Z"),
      levels,
    });
  });
  return out;
}

/** When the newest run started (Open-Meteo's metadata), or null. */
async function omRun(def: OmDef) {
  // Open-Meteo files the Canadian regional run under its 10 km grid name.
  const meta = def.om === "gem_regional" ? "cmc_gem_rdps_10km" : def.om;
  const r = await fetch(
    `https://api.open-meteo.com/data/${meta}/static/meta.json`,
    {
      headers: UA,
      next: { revalidate: 900 },
      signal: AbortSignal.timeout(8000),
    },
  ).catch(() => null);
  if (!r?.ok) return null;
  const m = (await r.json().catch(() => null)) as {
    last_run_initialisation_time?: number;
  } | null;
  const t = (m?.last_run_initialisation_time ?? 0) * 1000;
  // A run more than two days old is a stale metadata file, not the run being served.
  return t > Date.now() - 2 * 864e5
    ? new Date(t).toISOString().replace(".000Z", "Z")
    : null;
}

async function omSoundings(def: OmDef, lat: number, lon: number) {
  const [r, run] = await Promise.all([
    fetch(omUrl(def, lat, lon), {
      headers: UA,
      next: { revalidate: 900 },
      signal: AbortSignal.timeout(20000),
    }),
    omRun(def),
  ]);
  if (r.status === 400) return null;
  if (!r.ok) throw new Error(`open-meteo ${r.status}`);
  const j = (await r.json()) as OmRes;
  const hours = omProfiles(j, run);
  if (!hours.length) return null;
  return {
    model: def.id,
    station: "your point",
    lat: Math.round(j.latitude * 100) / 100,
    lon: Math.round(j.longitude * 100) / 100,
    run: run ?? hours[0].valid,
    hours,
  };
}
