/**
 * Storm Systems Tracker (W1-4), the job: every 6 hours (riding the hourly jobs runner) it
 * reads WPC's coded surface bulletin and GFS and ECMWF sea level pressure on a 3.5 degree
 * grid from Open-Meteo, tracks every low for 7 days, keeps each system's SSWX name from run
 * to run, and writes one small JSON (`systems/latest.json`, about 60 KB) to the ops store.
 */
import { readJson, writeJson } from "@/lib/ops/store";
import { CITIES } from "@/lib/geo/cities";
import {
  bombMeter,
  distanceKm,
  parseBulletin,
  trackLows,
  type Bulletin,
  type Grid,
  type Pressure,
  type Track,
} from "./core";

const STEP = 6;
const LATS = Array.from({ length: 14 }, (_, i) => 18 + i * 3.5);
const LONS = Array.from({ length: 30 }, (_, j) => -150 + j * 3.5);
const FILE = "systems/latest.json";

/** SSWX's own names, never NHC's: two letters of the alphabet each, used in order. */
const NAMES = [
  "Arlo",
  "Brixton",
  "Calder",
  "Dune",
  "Ember",
  "Fenwick",
  "Gale",
  "Harlan",
  "Ivo",
  "Juniper",
  "Kestrel",
  "Lumen",
  "Marrow",
  "Nyx",
  "Orrin",
  "Pike",
  "Quill",
  "Rook",
  "Slate",
  "Talon",
  "Umber",
  "Vesper",
  "Wren",
  "Xyla",
  "Yarrow",
  "Zephyrine",
  "Aspen",
  "Boone",
  "Cinder",
  "Drake",
  "Echo",
  "Flint",
  "Granite",
  "Hollis",
  "Iris",
  "Jett",
  "Knox",
  "Lark",
  "Maverick",
  "Nova",
  "Onyx",
  "Piper",
  "Quinn",
  "Ridge",
  "Storm",
  "Thorne",
  "Ursa",
  "Vale",
  "Wilder",
  "Xander",
  "Yuki",
  "Zane",
];

export type SysPt = [t: number, lat: number, lon: number, mb: number];
export type StormSystem = {
  id: string;
  name: string;
  gfs: SysPt[];
  ec: SysPt[] | null;
  low: number;
  bomb: { drop: number; ratio: number; at: number };
  story: string;
};
export type SystemsData = {
  made: string;
  valid: string | null;
  times: string[];
  fronts: Bulletin["fronts"];
  centers: Bulletin["centers"];
  /** Sea level pressure right now (GFS), behind the forecast discussion's header. */
  pressure?: Pressure | null;
  systems: StormSystem[];
  /** Name registry: where each named system was last seen. */
  registry: { name: string; lat: number; lon: number; at: string }[];
  next: number;
};

/**
 * The pressure grid from NOAA's own GFS run on AWS (no rate limit), the same files the Model
 * Runs page reads: sea-level pressure every 6 hours for 7 days, sampled on the tracker's grid.
 */
async function noaaGrid(): Promise<Grid | null> {
  const { fieldFor, latestCycle, paramOf, sampleAt } =
    await import("@/lib/models/render");
  const p = paramOf("gfs", "mslp");
  const cycle = await latestCycle("gfs");
  if (!p || !cycle) return null;
  const t0 = Date.UTC(
    +cycle.slice(0, 4),
    +cycle.slice(4, 6) - 1,
    +cycle.slice(6, 8),
    +cycle.slice(8, 10),
  );
  const hours = Array.from({ length: 29 }, (_, i) => i * 6);
  const times: string[] = [];
  const out: number[][][] = [];
  for (let k = 0; k < hours.length; k += 4) {
    const got = await Promise.all(
      hours
        .slice(k, k + 4)
        .map((fh) => fieldFor("gfs", cycle, fh, p).catch(() => null)),
    );
    got.forEach((f, j) => {
      if (!f) return;
      times.push(
        new Date(t0 + hours[k + j] * 3600_000).toISOString().slice(0, 19) + "Z",
      );
      out.push(
        LATS.map((la) => LONS.map((lo) => sampleAt(f, la, lo) ?? Number.NaN)),
      );
    });
  }
  return times.length >= 8 ? { lats: LATS, lons: LONS, times, p: out } : null;
}

/** The same field at the hour nearest to now, a little finer, for drawing its lines. */
export async function pressureNow(now = new Date()): Promise<Pressure | null> {
  const { fieldFor, latestCycle, paramOf, sampleAt } =
    await import("@/lib/models/render");
  const p = paramOf("gfs", "mslp");
  const cycle = await latestCycle("gfs");
  if (!p || !cycle) return null;
  const t0 = Date.UTC(
    +cycle.slice(0, 4),
    +cycle.slice(4, 6) - 1,
    +cycle.slice(6, 8),
    +cycle.slice(8, 10),
  );
  // It is read for the next six hours or so: the middle of them.
  const fh = Math.max(
    0,
    Math.round((now.getTime() - t0) / 3600_000 / 3 + 0.8) * 3,
  );
  const f = await fieldFor("gfs", cycle, fh, p);
  if (!f) return null;
  const [s, w, d, nx, ny] = [16, -140, 2, 43, 24];
  const mb = Array.from({ length: nx * ny }, (_, i) => {
    const v = sampleAt(f, s + ((i / nx) | 0) * d, w + (i % nx) * d);
    return v == null || !Number.isFinite(v) ? 1013 : Math.round(v * 10) / 10;
  });
  return {
    at: new Date(t0 + fh * 3600_000).toISOString(),
    s,
    w,
    d,
    nx,
    ny,
    mb,
  };
}

async function grid(model: string): Promise<Grid | null> {
  const pts = LATS.flatMap((la) => LONS.map((lo) => [la, lo] as const));
  const r = await fetch(
    `https://api.open-meteo.com/v1/forecast?latitude=${pts.map((p) => p[0]).join(",")}&longitude=${pts.map((p) => p[1]).join(",")}&hourly=pressure_msl&forecast_days=7&temporal_resolution=hourly_6&timezone=GMT&models=${model}`,
    { cache: "no-store", signal: AbortSignal.timeout(60000) },
  );
  if (!r.ok) return null;
  const list = (await r.json()) as {
    hourly: { time: string[]; pressure_msl: (number | null)[] };
  }[];
  const times = list[0]?.hourly.time ?? [];
  const p = times.map((_, t) =>
    LATS.map((_, i) =>
      LONS.map(
        (_, j) =>
          list[i * LONS.length + j]?.hourly.pressure_msl[t] ?? Number.NaN,
      ),
    ),
  );
  return { lats: LATS, lons: LONS, times: times.map((x) => `${x}:00Z`), p };
}

const DIR = [
  "north",
  "northeast",
  "east",
  "southeast",
  "south",
  "southwest",
  "west",
  "northwest",
];
function heading(
  a: { lat: number; lon: number },
  b: { lat: number; lon: number },
) {
  const r = Math.PI / 180;
  const y = Math.sin((b.lon - a.lon) * r) * Math.cos(b.lat * r);
  const x =
    Math.cos(a.lat * r) * Math.sin(b.lat * r) -
    Math.sin(a.lat * r) * Math.cos(b.lat * r) * Math.cos((b.lon - a.lon) * r);
  return DIR[Math.round(((Math.atan2(y, x) / r + 360) % 360) / 45) % 8]!;
}
function where(lat: number, lon: number) {
  let best = CITIES[0]!;
  let d = Infinity;
  for (const c of CITIES) {
    const k = distanceKm({ lat, lon }, c);
    if (k < d) {
      d = k;
      best = c;
    }
  }
  return d < 160
    ? `near ${best.name}, ${best.st}`
    : d < 600
      ? `${Math.round(d / 1.609 / 10) * 10} miles from ${best.name}, ${best.st}`
      : lat > 45 && lon < -125
        ? "over the Gulf of Alaska"
        : lon < -120
          ? "over the eastern Pacific"
          : lon > -70
            ? "over the western Atlantic"
            : "over open water";
}

function story(tr: Track, times: string[], bomb: StormSystem["bomb"]) {
  const a = tr.pts[0]!;
  const z = tr.pts[tr.pts.length - 1]!;
  const low = tr.pts.reduce((m, p) => (p.mb < m.mb ? p : m), a);
  const day = (t: number) =>
    new Date(times[t]!).toLocaleDateString("en-US", {
      weekday: "long",
      timeZone: "America/New_York",
    });
  const parts = [
    `Starts ${where(a.lat, a.lon)} at ${Math.round(a.mb)} mb`,
    `moves ${heading(a, z)}`,
    low.mb < a.mb - 2
      ? `deepens to ${Math.round(low.mb)} mb by ${day(low.t)} ${where(low.lat, low.lon)}`
      : `holds near ${Math.round(low.mb)} mb`,
  ];
  let s = `${parts.join(", ")}.`;
  if (bomb.ratio >= 1) s += ` Bomb cyclone: falls ${bomb.drop} mb in 24 hours.`;
  else if (bomb.ratio >= 0.7)
    s += ` Close to a bomb: ${bomb.drop} mb in 24 hours.`;
  return s;
}

/** WPC's surface analysis: the high resolution bulletin (a tenth of a degree), or the plain one. */
async function bulletinNow(): Promise<Bulletin> {
  for (const file of ["codsus_hr", "codsus"])
    try {
      const r = await fetch(
        `https://www.wpc.ncep.noaa.gov/discussions/${file}`,
        { cache: "no-store", signal: AbortSignal.timeout(20000) },
      );
      const b = parseBulletin(r.ok ? await r.text() : "");
      if (b.fronts.length || b.centers.length) return b;
    } catch {
      /* the next file */
    }
  return { valid: null, centers: [], fronts: [] };
}

/** Hourly from the jobs runner: rebuilds when the stored copy is over 6 hours old. */
export async function systemsTick(now = new Date()) {
  const old = await readJson<SystemsData | null>(FILE, null);
  if (old && now.getTime() - Date.parse(old.made) < 5.5 * 3600_000)
    return { fresh: true };
  const [bulletin, gfs, ec, pressure] = await Promise.all([
    bulletinNow(),
    noaaGrid()
      .catch(() => null)
      .then((g) => g ?? grid("gfs_seamless").catch(() => null)),
    grid("ecmwf_ifs025").catch(() => null),
    pressureNow(now).catch(() => null),
  ]);
  if (!gfs?.times.length)
    throw new Error("GFS pressure unavailable (NOAA and Open-Meteo)");
  const gTracks = trackLows(gfs, STEP);
  const eTracks = ec?.times.length ? trackLows(ec, STEP) : [];
  const registry = [...(old?.registry ?? [])].filter(
    (r) => now.getTime() - Date.parse(r.at) < 10 * 864e5,
  );
  let next = old?.next ?? 0;
  const t0 = gfs.times[0]!;
  const systems: StormSystem[] = gTracks
    .filter(
      (tr) => tr.pts[0]!.t <= 8 && Math.min(...tr.pts.map((p) => p.mb)) < 1006,
    )
    .map((tr) => {
      const first = tr.pts[0]!;
      // The same system as last run: a name seen within 900 km of where this one starts.
      let reg = registry
        .map((r) => ({ r, d: distanceKm(r, first) }))
        .filter((x) => x.d < 900)
        .sort((a, b) => a.d - b.d)[0]?.r;
      if (!reg) {
        reg = {
          name: NAMES[next % NAMES.length]!,
          lat: first.lat,
          lon: first.lon,
          at: t0,
        };
        next += 1;
        registry.push(reg);
      }
      const now0 = tr.pts.find((p) => p.t >= 2) ?? first;
      reg.lat = now0.lat;
      reg.lon = now0.lon;
      reg.at = gfs.times[now0.t] ?? t0;
      const twin = eTracks
        .map((e) => ({
          e,
          d:
            distanceKm(e.pts[0]!, first) +
            Math.abs(e.pts[0]!.t - first.t) * 200,
        }))
        .filter((x) => x.d < 700)
        .sort((a, b) => a.d - b.d)[0]?.e;
      const bomb = bombMeter(tr, STEP);
      const r1 = (x: number) => Math.round(x * 10) / 10;
      return {
        id: `${reg.name.toLowerCase()}-${t0.slice(0, 10)}`,
        name: reg.name,
        gfs: tr.pts.map((p): SysPt => [
          p.t,
          r1(p.lat),
          r1(p.lon),
          Math.round(p.mb),
        ]),
        ec: twin
          ? twin.pts.map((p): SysPt => [
              p.t,
              r1(p.lat),
              r1(p.lon),
              Math.round(p.mb),
            ])
          : null,
        low: Math.round(Math.min(...tr.pts.map((p) => p.mb))),
        bomb: {
          drop: bomb.drop,
          ratio: Math.round(bomb.ratio * 100) / 100,
          at: bomb.at,
        },
        story: story(tr, gfs.times, bomb),
      };
    })
    .sort((a, b) => b.bomb.ratio - a.bomb.ratio || a.low - b.low)
    .slice(0, 12);
  // A name in use twice this run (two lows near one old track) goes to the deeper one only.
  const seen = new Set<string>();
  for (const s of systems) {
    if (seen.has(s.name)) {
      s.name = NAMES[next % NAMES.length]!;
      next += 1;
    }
    seen.add(s.name);
  }
  const data: SystemsData = {
    made: now.toISOString(),
    valid: bulletin.valid,
    times: gfs.times,
    fronts: bulletin.fronts,
    centers: bulletin.centers,
    pressure,
    systems,
    registry: registry.slice(-80),
    next,
  };
  await writeJson(FILE, data);
  return { systems: systems.length, fronts: bulletin.fronts.length };
}

export const latestSystems = () => readJson<SystemsData | null>(FILE, null);
