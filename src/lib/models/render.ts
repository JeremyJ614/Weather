import "server-only";
import { deflateSync } from "node:zlib";
import { pick, type Colors } from "@/lib/colors/pick";
import {
  fill,
  hex,
  loadFieldFrom,
  paintIndex,
  pngFile,
  pngRows,
  readRecord,
  type Get,
} from "./core";
import type { Field } from "./grib2";
import { indexUrl, isGlobal } from "./tpl";
import { GFS, HRRR, REFS, SCALES, type Param } from "./params";
import { ECMWF } from "./ecmwf";
import { RRFS } from "./rrfs";
import { LAG_MIN, candidateCycles, resolveCycles, type Seen } from "./cycles";

export { cityValues, sampleAt } from "./core";

/**
 * Model runs on the server: which runs exist. The frames are drawn in the viewer's own worker
 * straight from NOAA's open data on AWS (lib/models/core.ts, owner 2026-11-02; REFS too since
 * upgrade 5.2), so they cost the server nothing; it draws one only for a device that couldn't.
 * The engines read their fields through `record` here as well.
 */
export type ModelId = "hrrr" | "gfs" | "refs" | "rrfs" | "ecmwf";
type Def = {
  label: string;
  res: string;
  params: Param[];
  cycles: number[];
  hours: number[];
  /** Runs that stop sooner: which ones, and their hours (RRFS and the Euro between main runs). */
  short?: { cycles: number[]; hours: number[] };
  /** Steps between hours, for the fields marked `fine`: every step there is, and their files. */
  fine?: { hours: number[]; tpl: string };
  /** Whose model it is, and the credit its license asks for. */
  by: string;
  credit?: string;
  /** The file for a forecast hour (`file`: an ensemble's product file, see Param.file). */
  url: (ymd: string, hh: string, fh: number, file?: string) => string;
  /**
   * The file's address as a template ({d} date, {h} cycle hour, {f2}/{f3} forecast hour, {file}
   * product), in NOAA's open data on AWS, which a browser may read: the viewer draws from it.
   */
  tpl: string;
  /** A second place a browser may read the same files from. */
  tpl2?: string;
  /** The model's own servers: the second source when AWS is down (server side only). */
  alt?: (ymd: string, hh: string, fh: number, file?: string) => string;
};
export const MODELS: Record<ModelId, Def> = {
  hrrr: {
    by: "NOAA",
    label: "HRRR",
    res: "3 km · hourly",
    params: HRRR,
    cycles: Array.from({ length: 24 }, (_, i) => i),
    hours: Array.from({ length: 19 }, (_, i) => i),
    tpl: "https://noaa-hrrr-bdp-pds.s3.amazonaws.com/hrrr.{d}/conus/hrrr.t{h}z.wrfsfcf{f2}.grib2",
    url: (d, h, f) => fill(MODELS.hrrr.tpl, d, h, f),
    alt: (d, h, f) =>
      fill(
        "https://nomads.ncep.noaa.gov/pub/data/nccf/com/hrrr/prod/hrrr.{d}/conus/hrrr.t{h}z.wrfsfcf{f2}.grib2",
        d,
        h,
        f,
      ),
  },
  gfs: {
    by: "NOAA",
    label: "GFS",
    res: "25 km · 6-hourly",
    params: GFS,
    cycles: [0, 6, 12, 18],
    hours: Array.from({ length: 21 }, (_, i) => i * 6),
    tpl: "https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.{d}/{h}/atmos/gfs.t{h}z.pgrb2.0p25.f{f3}",
    url: (d, h, f) => fill(MODELS.gfs.tpl, d, h, f),
    alt: (d, h, f) =>
      fill(
        "https://nomads.ncep.noaa.gov/pub/data/nccf/com/gfs/prod/gfs.{d}/{h}/atmos/gfs.t{h}z.pgrb2.0p25.f{f3}",
        d,
        h,
        f,
      ),
  },
  // HREF retires when REFS goes operational (NWS SCN 26-47/26-48, Fix list 2026-10-30 #8).
  refs: {
    by: "NOAA",
    label: "RRFS Ensemble",
    res: "3 km · 14 members",
    params: REFS,
    cycles: [0, 6, 12, 18],
    hours: Array.from({ length: 24 }, (_, i) => i * 2 + 1),
    tpl: "https://noaa-rrfs-ops-pds.s3.amazonaws.com/refs.{d}/{h}/ensprod/refs.t{h}z.{file}.f{f2}.conus.grib2",
    url: (d, h, f, file) => fill(MODELS.refs.tpl, d, h, f, file),
    alt: (d, h, f, file) =>
      fill(
        "https://nomads.ncep.noaa.gov/pub/data/nccf/com/refs/prod/refs.{d}/{h}/ensprod/refs.t{h}z.{file}.f{f2}.conus.grib2",
        d,
        h,
        f,
        file,
      ),
  },
  // NOAA's newest 3 km model on its own (upgrade 6.2): every 3 hours, main runs out to 84 h.
  rrfs: {
    by: "NOAA",
    label: "RRFS",
    res: "3 km · hourly",
    params: RRFS,
    cycles: [0, 3, 6, 9, 12, 15, 18, 21],
    hours: Array.from({ length: 85 }, (_, i) => i),
    short: {
      cycles: [3, 9, 15, 21],
      hours: Array.from({ length: 19 }, (_, i) => i),
    },
    fine: {
      hours: Array.from({ length: 73 }, (_, i) => i / 4),
      tpl: "https://noaa-rrfs-ops-pds.s3.amazonaws.com/rrfs.{d}/{h}/rrfs.t{h}z.2dfld.3km.subh.f{f3}.conus.grib2",
    },
    tpl: "https://noaa-rrfs-ops-pds.s3.amazonaws.com/rrfs.{d}/{h}/rrfs.t{h}z.2dfld.3km.f{f3}.conus.grib2",
    url: (d, h, f) =>
      fill(f % 1 ? MODELS.rrfs.fine!.tpl : MODELS.rrfs.tpl, d, h, f),
  },
  // The Euro, from ECMWF's open data (upgrade 6.2). Google's copy allows any page to read it and
  // isn't rate limited the way the AWS one is (503 "slow down" on 2026-12-24); ECMWF's own site is
  // the second source, for the phone as well.
  ecmwf: {
    by: "ECMWF",
    credit:
      "Contains modified ECMWF open data, © ECMWF, licensed under CC BY 4.0.",
    label: "Euro (ECMWF)",
    res: "25 km · 3-hourly, then 6",
    params: ECMWF,
    cycles: [0, 6, 12, 18],
    hours: [
      ...Array.from({ length: 49 }, (_, i) => i * 3),
      ...Array.from({ length: 36 }, (_, i) => 150 + i * 6),
    ],
    short: {
      cycles: [6, 18],
      hours: Array.from({ length: 49 }, (_, i) => i * 3),
    },
    tpl: "https://storage.googleapis.com/ecmwf-open-data/{d}/{h}z/ifs/0p25/oper/{d}{h}0000-{f}h-oper-fc.grib2",
    tpl2: "https://data.ecmwf.int/forecasts/{d}/{h}z/ifs/0p25/oper/{d}{h}0000-{f}h-oper-fc.grib2",
    url: (d, h, f) => fill(MODELS.ecmwf.tpl, d, h, f),
    alt: (d, h, f) => fill(MODELS.ecmwf.tpl2!, d, h, f),
  },
};

/** The forecast hours a run has ("YYYYMMDDHH"): fewer for the ones between main runs. */
export const hoursOf = (model: ModelId, cycle: string) => {
  const m = MODELS[model];
  return m.short?.cycles.includes(+cycle.slice(8)) ? m.short.hours : m.hours;
};

/** Map regions (west, south, east, north), VIP's set. */
export const REGIONS: Record<string, { label: string; b: number[] }> = {
  conus: { label: "CONUS", b: [-125, 23, -66, 50] },
  west: { label: "West", b: [-125, 31, -102, 49.5] },
  nplains: { label: "N. Plains", b: [-108, 39, -89, 49.5] },
  splains: { label: "S. Plains", b: [-107, 25.5, -89, 40.5] },
  midwest: { label: "Midwest", b: [-98, 36, -80, 49] },
  northeast: { label: "Northeast", b: [-84, 37, -66.5, 47.8] },
  southeast: { label: "Southeast", b: [-95, 24, -75, 37.5] },
};

/**
 * The box a region's frames are painted over. The 3 km models fill their own domain; GFS and the
 * Euro are global, so their frames reach well past the view and no rectangle edge shows.
 */
export function frameOf(model: ModelId, b: number[]) {
  if (!isGlobal(model))
    // The whole country: all the ground the 3 km models cover, so storms run out where the model
    // does, not at a ruled line.
    return b[2] - b[0] > 50 ? [-134.5, 21, -60.5, 53] : b;
  // The whole country on a tall phone shows from Venezuela to Hudson Bay.
  if (b[2] - b[0] > 50) return [b[0] - 14, -8, b[2] + 14, 70];
  return [
    Math.max(-180, b[0] - 14),
    Math.max(-70, b[1] - 10),
    Math.min(180, b[2] + 14),
    Math.min(72, b[3] + 8),
  ];
}

const UA = { "User-Agent": "StormSync Weather (https://weather.sswx.space)" };
/** The server's fetch for GRIB reads: its user agent, and an .idx kept an hour. */
const serverGet: Get = (url, init) =>
  fetch(url, {
    ...init,
    headers: { ...UA, ...(init?.headers as Record<string, string>) },
    ...(/\.(idx|index)$/.test(url) ? { next: { revalidate: 3600 } } : {}),
  });
/** One GRIB record, found by its .idx line and fetched by byte range. */
export const record = (url: string, match: string, also?: string) =>
  readRecord(serverGet, url, match, also);

/**
 * Asks NOAA whether a file exists, with three answers: a definite no (404, 403, 410) is not
 * the same as "couldn't tell" (a timeout, a 429, a 5xx, no connection), and only the first
 * rules a run out (lib/models/cycles.ts). Yes is remembered for a day (a published run never
 * goes away), no for 45 seconds, unknown not at all.
 */
const probed = new Map<string, { v: Seen; t: number }>();
export async function probe(url: string): Promise<Seen> {
  const hit = probed.get(url);
  if (hit && Date.now() - hit.t < (hit.v === "yes" ? 86400_000 : 45_000))
    return hit.v;
  let v: Seen = "unknown";
  try {
    const r = await fetch(indexUrl(url), {
      method: "HEAD",
      headers: UA,
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    v = r.ok ? "yes" : [403, 404, 410].includes(r.status) ? "no" : "unknown";
  } catch {
    v = "unknown";
  }
  if (v !== "unknown") {
    probed.set(url, { v, t: Date.now() });
    while (probed.size > 400) probed.delete(probed.keys().next().value!);
  }
  return v;
}

export async function exists(url: string) {
  return (await probe(url)) === "yes";
}

/** Is this cycle's last forecast hour out (on the main feed or the fallback)? */
async function complete(model: ModelId, id: string): Promise<Seen> {
  const m = MODELS[model];
  const last = hoursOf(model, id).at(-1)!;
  const [d, h] = [id.slice(0, 8), id.slice(8)];
  const main = await probe(m.url(d, h, last));
  if (main === "yes" || !m.alt) return main;
  const alt = await probe(m.alt(d, h, last));
  return alt === "yes"
    ? "yes"
    : main === "unknown" || alt === "unknown"
      ? "unknown"
      : "no";
}

/** The last run list NOAA confirmed, by model, kept in memory so a bad minute never blanks a page. */
const lastGood = new Map<ModelId, string[]>();

/** The model's cycle ids within 36 hours before `from`, newest first. */
const candidates = (model: ModelId, from: number) =>
  candidateCycles(MODELS[model].cycles, from);

/**
 * The newest cycle whose last forecast hour has been published ("YYYYMMDDHH"). Engines read
 * real data from it, so only a confirmed run counts; when NOAA can't be reached at all, the last
 * confirmed one stands in.
 */
export async function latestCycle(model: ModelId, from = Date.now()) {
  let unsure = false;
  for (const id of candidates(model, from)) {
    const c = await complete(model, id);
    if (c === "yes") {
      lastGood.set(
        model,
        [id, ...(lastGood.get(model) ?? []).filter((x) => x !== id)].slice(
          0,
          12,
        ),
      );
      return id;
    }
    if (c === "unknown") unsure = true;
  }
  return unsure ? (lastGood.get(model)?.[0] ?? null) : null;
}

/**
 * Newest few runs, newest first, with how sure we are (`status`): confirmed by NOAA ("live"),
 * partly due by the clock because NOAA didn't answer ("estimated"), or the last confirmed list
 * ("saved"). Runs are checked four at a time, so the list comes back in a couple of round trips.
 */
export async function recentCycles(model: ModelId, n = 4) {
  const ids = candidates(model, Date.now());
  const seen = new Map<string, Seen>();
  let have = 0;
  for (let k = 0; k < ids.length && have < n; k += 4) {
    const batch = ids.slice(k, k + 4);
    const res = await Promise.all(batch.map((id) => complete(model, id)));
    batch.forEach((id, j) => {
      seen.set(id, res[j]);
      if (res[j] !== "no") have++;
    });
  }
  const out = resolveCycles({
    ids,
    seen,
    n,
    lagMin: LAG_MIN[model],
    now: Date.now(),
    lastGood: lastGood.get(model),
  });
  if (out.status === "live")
    lastGood.set(
      model,
      [
        ...out.cycles,
        ...(lastGood.get(model) ?? []).filter((x) => !out.cycles.includes(x)),
      ].slice(0, 12),
    );
  return out;
}

/**
 * The last few fields read, by model, run, hour and parameter: a frame, its city values and a
 * zoomed-in render arrive together, and one download from NOAA serves them all. Runs never
 * change once published, so there is nothing to go stale.
 */
const recent = new Map<string, Promise<Field>>();

/** The field a parameter plots, converted to its display unit. */
export function fieldFor(
  model: ModelId,
  cycle: string,
  fh: number,
  p: Param,
): Promise<Field> {
  const k = `${model}|${cycle}|${fh}|${p.key}`;
  let f = recent.get(k);
  if (!f) {
    const m = MODELS[model];
    const at = [cycle.slice(0, 8), cycle.slice(8), fh, p.file] as const;
    f = loadFieldFrom(
      serverGet,
      [m.url(...at), ...(m.alt ? [m.alt(...at)] : [])],
      p,
      fh,
    );
    recent.set(k, f);
    f.catch(() => recent.delete(k));
    while (recent.size > 6) recent.delete(recent.keys().next().value!);
  }
  return f;
}

/** One color per contour level: the scale's stops spread across the field's levels (the
 * shading glides between them). Listed scales (radar) keep their colors in order. A map of kinds
 * has a ramp for each, one after the other. */
export function rampColors(p: Param, colors: Colors): string[] {
  if (p.cmaps)
    return p.cmaps.flatMap((cmap) =>
      rampColors({ ...p, cmap, cmaps: undefined }, colors),
    );
  const stops = (SCALES[p.cmap] ?? SCALES.prob).map((c, i) =>
    pick(colors, `model:${p.cmap}:${i}`, c),
  );
  const n = p.levels.length;
  const listed = p.cmap === "refl";
  return Array.from({ length: n }, (_, b) => {
    const f = n > 1 ? b / (n - 1) : 0;
    if (listed) return stops[Math.round(f * (stops.length - 1))];
    const x = f * (stops.length - 1);
    const k = Math.min(stops.length - 2, Math.floor(x));
    const [r1, g1, b1] = hex(stops[k]);
    const [r2, g2, b2] = hex(stops[k + 1]);
    const t = x - k;
    const m = (a: number, c: number) => Math.round(a + (c - a) * t);
    return `#${[m(r1, r2), m(g1, g2), m(b1, b2)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  });
}

/** Paint a field over a region as a transparent Web-Mercator PNG (`width` px across). */
export function paint(...args: Parameters<typeof paintIndex>) {
  const { idx, pal, w, h } = paintIndex(...args);
  const png = pngFile(w, h, pal, deflateSync(pngRows(w, h, idx), { level: 6 }));
  return { png, w, h };
}

export const paramOf = (model: ModelId, key: string) =>
  MODELS[model].params.find((p) => p.key === key);
