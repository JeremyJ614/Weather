import "server-only";

/**
 * River & Flood Gauges: every NWS river gauge's observed stage and flood category (NOAA's
 * river-gauge map service), its forecast layers, and one gauge's hydrograph, flood impacts and
 * record crests (National Water Prediction Service).
 */
const RIV =
  "https://mapservices.weather.noaa.gov/eventdriven/rest/services/water/riv_gauges/MapServer";
const UA = { "User-Agent": "StormSync Weather (https://weather.sswx.space)" };
export const LEVELS = ["action", "minor", "moderate", "major"] as const;
export type Level = (typeof LEVELS)[number] | "normal";

export type Gauge = {
  id: string;
  name: string;
  river: string;
  state: string;
  level: Level;
  stage: number | null;
  units: string;
  action: number | null;
  flood: number | null;
  moderate: number | null;
  major: number | null;
  observed: string | null;
  lat: number;
  lon: number;
  /** A tide gauge: its high water is the sea's, not a river's. */
  tide?: boolean;
};

/** A gauge with what the National Weather Service expects of it. */
export type Flow = Gauge & {
  /** The highest level expected within 1, 2 … 5 days; null where no forecast says. */
  by?: (Level | null)[];
  /** The highest stage in the whole forecast. */
  crest?: { stage: number; at: string | null; level: Level };
};

const n = (v: unknown) => {
  const x = Number(v);
  return v === "" || v == null || !Number.isFinite(x) ? null : x;
};
const lvl = (s: unknown): Level =>
  LEVELS.includes(s as (typeof LEVELS)[number]) ? (s as Level) : "normal";
const words = (s: unknown) =>
  String(s ?? "")
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");
/** "Cedar Island (in MLLW)": the zero the height is counted from, not part of the name. */
const DATUM = /\s*\(in [A-Z]+\d*\)/i;

export function toGauge(a: Record<string, unknown>): Gauge {
  const place = words(a.location);
  const river = words(a.waterbody).replace(DATUM, "").trim();
  const g: Gauge = {
    id: String(a.gaugelid).toUpperCase(),
    name: place.replace(DATUM, "").trim() || river || String(a.gaugelid),
    river: /^tide station/i.test(river) ? "" : river,
    state: String(a.state ?? ""),
    level: lvl(a.status),
    stage: n(a.observed ?? a.forecast),
    units: String(a.units || "ft"),
    action: n(a.action),
    flood: n(a.flood),
    moderate: n(a.moderate),
    major: n(a.major),
    observed: a.obstime
      ? `${String(a.obstime).replace(" ", "T")}Z`
      : a.fcsttime
        ? `${String(a.fcsttime).replace(" ", "T")}Z`
        : null,
    lat: Math.round(Number(a.latitude) * 1e4) / 1e4,
    lon: Math.round(Number(a.longitude) * 1e4) / 1e4,
  };
  if (/\(in (mllw|mhhw)\)|\btide\b/i.test(`${place} ${words(a.waterbody)}`))
    g.tide = true;
  // Some lake gauges report stages as elevations but thresholds as tiny depths (Devils
  // Lake: 50 ft against a 0.1 ft flood stage). No real gauge runs 5x past major.
  const top = Math.max(
    g.action ?? 0,
    g.flood ?? 0,
    g.moderate ?? 0,
    g.major ?? 0,
  );
  // Its "major flooding" is only the stage against those placeholders, so it goes too.
  if (g.stage != null && top > 0 && g.stage > top * 5) {
    g.action = g.flood = g.moderate = g.major = null;
    g.level = "normal";
  }
  return g;
}

const FIELDS =
  "gaugelid,status,location,waterbody,state,units,action,flood,moderate,major,latitude,longitude,";

async function query(
  layer: number,
  where: string,
  extra = "",
  revalidate = 600,
): Promise<Gauge[]> {
  const r = await fetch(
    `${RIV}/${layer}/query?where=${encodeURIComponent(where)}&outFields=${FIELDS}${layer ? "forecast,fcsttime" : "observed,obstime"}&returnGeometry=false${extra}&f=json`,
    { headers: UA, next: { revalidate }, signal: AbortSignal.timeout(20000) },
  );
  if (!r.ok) throw new Error(`gauges ${r.status}`);
  const j = (await r.json()) as {
    features?: { attributes: Record<string, unknown> }[];
  };
  return (j.features ?? []).map((f) => toGauge(f.attributes));
}

/**
 * How bad a gauge is: its flood category first, then how far it sits past the stage that
 * starts that category, as a share of the gap to the next one.
 */
export function severity(g: Gauge): number {
  const rank = LEVELS.indexOf(g.level as (typeof LEVELS)[number]) + 1; // 0 normal … 4 major
  const steps = [g.action, g.flood, g.moderate, g.major];
  const from = rank ? steps[rank - 1] : null;
  const to = rank < 4 ? steps[rank] : null;
  const past =
    g.stage != null && from != null
      ? (g.stage - from) / Math.max(0.5, (to ?? from + 5) - from)
      : 0;
  return rank * 10 + Math.max(0, Math.min(9.9, past * 10));
}

const ELEVATED = "status in ('action','minor','moderate','major')";

/**
 * A reading far past anything the gauge has ever seen is a broken sensor, not a flood: Cedar
 * Island, NC dropped out and came back stuck at 20.7 ft against an all-time record of 4.2 ft, and
 * led the country's worst rivers (bug 468). Only readings well past major flooding are looked up,
 * and one is left out only when it beats the record by more than twice the climb from action
 * stage to major: no real flood on record has.
 */
export async function broken(
  g: Gauge,
  info: (id: string) => Promise<GaugeInfo> = gaugeInfo,
): Promise<boolean> {
  const from = g.action ?? g.flood ?? g.moderate;
  if (g.stage == null || g.major == null || from == null) return false;
  const climb = Math.max(1, g.major - from);
  if (g.stage < g.major + Math.max(4, climb)) return false;
  const record = (await info(g.id).catch(() => null))?.records[0]?.stage;
  return record != null && g.stage > record + Math.max(6, climb * 2);
}

const rank = (l: Level) => LEVELS.indexOf(l as (typeof LEVELS)[number]) + 1;

async function readings(): Promise<{ ok: Gauge[]; odd: Gauge[] }> {
  const list = (await query(0, ELEVATED)).filter((g) => g.level !== "normal");
  const bad = await Promise.all(list.map((g) => broken(g)));
  return {
    ok: list
      .filter((_, i) => !bad[i])
      .sort((a, b) => severity(b) - severity(a)),
    odd: list.filter((_, i) => bad[i]),
  };
}

/** Gauges at action stage or worse, worst first. */
export const elevated = async (): Promise<Gauge[]> => (await readings()).ok;

/**
 * The whole country's rivers: every gauge at action stage or worse now or forecast to flood, with
 * the highest level expected within each of the next five days and the crest. `forecasts` is false
 * when the forecast service isn't answering. `odd` lists readings left out as broken sensors.
 */
export async function riverBoard(): Promise<{
  gauges: Flow[];
  odd: Gauge[];
  forecasts: boolean;
}> {
  const none = () => null;
  const [now, full, ...days] = await Promise.all([
    readings(),
    query(15, ELEVATED).catch(none),
    ...[1, 2, 3, 4, 5].map((l) => query(l, ELEVATED).catch(none)),
  ]);
  const odd = new Set(now.odd.map((g) => g.id));
  const all = new Map<string, Flow>(now.ok.map((g) => [g.id, { ...g }]));
  const coming = (full ?? []).filter(
    (g) => rank(g.level) >= 2 && !all.has(g.id) && !odd.has(g.id),
  );
  // The forecast layers don't say where the river stands today.
  const today = new Map<string, Gauge>();
  for (let i = 0; i < coming.length; i += 120)
    (
      await query(
        0,
        `gaugelid in (${coming
          .slice(i, i + 120)
          .map((g) => `'${g.id}'`)
          .join(",")})`,
      ).catch(() => [])
    ).forEach((g) => today.set(g.id, g));
  for (const f of coming) {
    const t = today.get(f.id);
    all.set(f.id, {
      ...f,
      level: "normal",
      stage: t?.stage != null && t.stage > -900 ? t.stage : null,
      observed: t?.observed ?? null,
    });
  }
  for (const f of full ?? []) {
    const g = all.get(f.id);
    if (g && f.stage != null)
      g.crest = { stage: f.stage, at: f.observed, level: f.level };
  }
  // Each layer is the highest within its days; a gauge whose forecast ends sooner keeps its last.
  days.forEach((list, d) =>
    list?.forEach((f) => {
      const g = all.get(f.id);
      if (g) (g.by ??= [null, null, null, null, null])[d] = f.level;
    }),
  );
  for (const g of all.values())
    g.by?.forEach((l, d, by) => {
      const had = d ? by[d - 1] : null;
      if (had && (!l || rank(l) < rank(had))) by[d] = had;
    });
  return {
    gauges: [...all.values()].sort(
      (a, b) =>
        severity(b) - severity(a) ||
        rank(b.crest?.level ?? "normal") - rank(a.crest?.level ?? "normal"),
    ),
    odd: now.odd,
    forecasts: !!full,
  };
}

/** The gauges nearest a place (within about 75 miles), nearest first. */
export async function nearby(
  lat: number,
  lon: number,
): Promise<(Gauge & { miles: number })[]> {
  const env = `&geometry=${lon - 1.2},${lat - 1},${lon + 1.2},${lat + 1}&geometryType=esriGeometryEnvelope&inSR=4326&spatialRel=esriSpatialRelIntersects`;
  const list = await query(
    0,
    "status not in ('out_of_service','obs_not_current')",
    env,
    900,
  );
  const r = Math.PI / 180;
  return list
    .map((g) => {
      const h =
        Math.sin(((g.lat - lat) * r) / 2) ** 2 +
        Math.cos(lat * r) *
          Math.cos(g.lat * r) *
          Math.sin(((g.lon - lon) * r) / 2) ** 2;
      return { ...g, miles: Math.round(2 * 3958.8 * Math.asin(Math.sqrt(h))) };
    })
    .filter((g) => g.miles <= 75)
    .sort((a, b) => a.miles - b.miles)
    .slice(0, 6);
}

export type Hydro = { t: string; v: number }[];

/** What the National Weather Service knows about a gauge besides its readings. */
export type GaugeInfo = {
  county: string | null;
  /** What floods at each height, lowest first. */
  impacts: { stage: number; text: string }[];
  /** The highest crests on record, highest first, and how many are kept. */
  records: { stage: number; date: string }[];
  kept: number;
};

/** One gauge's flood impacts and record crests (they change rarely, so they're held 6 hours). */
export async function gaugeInfo(id: string): Promise<GaugeInfo> {
  const r = await fetch(`https://api.water.noaa.gov/nwps/v1/gauges/${id}`, {
    headers: UA,
    next: { revalidate: 21600 },
    signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) throw new Error(`gauge ${r.status}`);
  return toInfo(await r.json());
}

export function toInfo(j: {
  county?: string;
  flood?: {
    impacts?: { stage: number; statement: string }[];
    crests?: { historic?: { stage: number; occurredTime: string }[] };
  };
}): GaugeInfo {
  const crests = (j.flood?.crests?.historic ?? [])
    .filter((c) => c.stage > -900 && c.stage !== 0)
    .sort((a, b) => b.stage - a.stage);
  return {
    county: j.county || null,
    impacts: (j.flood?.impacts ?? [])
      .filter((i) => i.stage > -900 && i.statement)
      .map((i) => ({ stage: i.stage, text: words(i.statement).trim() }))
      .sort((a, b) => a.stage - b.stage),
    records: crests.slice(0, 10).map((c) => ({
      stage: c.stage,
      date: c.occurredTime.slice(0, 10),
    })),
    kept: crests.length,
  };
}

/** One gauge's last 3 days observed and its official forecast (NWPS). */
export async function hydrograph(
  id: string,
): Promise<{ observed: Hydro; forecast: Hydro; units: string }> {
  const r = await fetch(
    `https://api.water.noaa.gov/nwps/v1/gauges/${id}/stageflow`,
    {
      headers: UA,
      next: { revalidate: 900 },
      signal: AbortSignal.timeout(20000),
    },
  );
  if (!r.ok) throw new Error(`stageflow ${r.status}`);
  type Series = {
    data?: { validTime: string; primary: number }[];
    primaryUnits?: string;
  };
  const j = (await r.json()) as { observed?: Series; forecast?: Series };
  const since = Date.now() - 72 * 3600000;
  const pts = (s?: Series) =>
    (s?.data ?? [])
      .filter((d) => d.primary > -999)
      .map((d) => ({ t: d.validTime, v: Math.round(d.primary * 100) / 100 }));
  return {
    observed: pts(j.observed).filter((p) => Date.parse(p.t) >= since),
    forecast: pts(j.forecast),
    units: j.observed?.primaryUnits ?? "ft",
  };
}
