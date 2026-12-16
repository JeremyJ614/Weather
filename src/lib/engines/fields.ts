import "server-only";
import { PLACES } from "@/lib/geo/places.data";
import { nearestPlace, parsePlaces } from "@/lib/geo/search";
import {
  gridSize,
  latLonOf,
  locator,
  type Field,
  type LatLonGrid,
} from "@/lib/models/grib2";
import {
  MODELS,
  REGIONS,
  exists,
  latestCycle,
  record,
} from "@/lib/models/render";
import { activeFires } from "@/lib/fire/data";
import { hotspots, pftAt, powerNear } from "@/lib/fire/pyrocb";
import { nextSunEvent, sunPosition } from "@/lib/sky/astro";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getOutlook } from "@/lib/tropical/nhc";
import { latticeAreas, soften } from "./areas";
import { waterObs } from "./water";
import TCTOR from "./tctor-climo.json";
import { FIELD_BANDS, PROB_BANDS, type FieldId } from "./colors";
import { nationalStrikes } from "@/lib/lightning/data";
import { LT_CLASSES } from "@/lib/lightning/style";
import { decodePng } from "@/lib/lightning/png";
import { readJson, writeJson } from "@/lib/ops/store";
import { logFlags, type Flag } from "./verify";
import { bound } from "./boundary";
import { ice, lake } from "./winter";
import { mode } from "./mode";
import { hodo } from "./hodo";
import { pathMiles, rangeOf, levelOf } from "./longtrack";
import LONG_TRACKS from "@/data/long-tracks.json";
import COUNTIES from "@/data/county-housing.json";
import { impactOf, nightFactor, vulnerability } from "./night";
import { lpOf, structureScore } from "./structure";
import {
  glowFactors,
  glowScore,
  type GlowInputs,
  type Weights,
} from "./outdoor";

/**
 * The model-driven Weather Engines (Extras). Each reads a handful of HRRR fields by byte range
 * from NOAA's AWS archive (the same reader as the model viewer) and combines them into one
 * index, painted as a transparent map layer in the admin-editable band colors.
 */
export const CONUS = REGIONS.conus.b;
const KT = 1.943844;
let places: ReturnType<typeof parsePlaces> | null = null;

const clamp = (x: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
const hypot = (a: Float32Array, b: Float32Array) => {
  const o = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) o[i] = Math.hypot(a[i], b[i]);
  return o;
};
export const cycleTime = (c: string) =>
  Date.UTC(+c.slice(0, 4), +c.slice(4, 6) - 1, +c.slice(6, 8), +c.slice(8));

/** The forecast hour of `cycle` closest to `at`, inside the HRRR's 18 hours. */
export const hourFor = (cycle: string, at: number) =>
  clamp(Math.round((at - cycleTime(cycle)) / 3600_000), 0, 18);

/** The next time it is `hour`:00 UTC, at least `ahead` hours from now. */
export function nextUtc(hour: number, ahead = 0) {
  const t = new Date(Date.now() + ahead * 3600_000);
  t.setUTCMinutes(0, 0, 0);
  while (t.getUTCHours() !== hour) t.setTime(t.getTime() + 3600_000);
  return t.getTime();
}

/** The newest 48-hour HRRR run (00, 06, 12 or 18Z) at or before `cycle` with its last hour out. */
export async function longRun(cycle: string) {
  for (let back = 0; back <= 12; back++) {
    const t = cycleTime(cycle) - back * 3600_000;
    const d = new Date(t);
    if (d.getUTCHours() % 6) continue;
    const id = d.toISOString().slice(0, 13).replace(/[-T]/g, "");
    if (await exists(MODELS.hrrr.url(id.slice(0, 8), id.slice(8), 48)))
      return id;
  }
  return null;
}

export async function grab(cycle: string, fh: number, matches: string[]) {
  const url = MODELS.hrrr.url(cycle.slice(0, 8), cycle.slice(8), fh);
  return Promise.all(matches.map((m) => record(url, m)));
}

/** Saturated θe at 1000 hPa by temperature, for turning θe into θw by table lookup. */
const THW = (() => {
  const out: number[] = [];
  for (let t = 220; t <= 320; t += 0.05) out.push(thetaE(t, t, 100000));
  return out;
})();
function thetaW(te: number) {
  let lo = 0;
  let hi = THW.length - 1;
  if (!(te > THW[0])) return 220;
  if (te >= THW[hi]) return 320;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (THW[m] < te) lo = m;
    else hi = m;
  }
  return 220 + lo * 0.05;
}
/** Bolton (1980) θe (K) from T and Td (K) and pressure (Pa). */
function thetaE(t: number, td: number, p: number) {
  const hpa = p / 100;
  const e = 6.112 * Math.exp((17.67 * (td - 273.15)) / (td - 29.65));
  const r = (0.622 * e) / Math.max(hpa - e, 1e-3);
  const tl = 56 + 1 / (1 / (td - 56) + Math.log(t / td) / 800);
  const th =
    t * (1000 / Math.max(hpa - e, 1e-3)) ** 0.2854 * (t / tl) ** (0.28 * r);
  return th * Math.exp((3036 / tl - 1.78) * r * (1 + 0.448 * r));
}
const es = (tc: number) => 6.112 * Math.exp((17.67 * tc) / (tc + 243.5));
export type Computed = {
  field: Field;
  cycle: string;
  fh: number;
  keep?: (lat: number, lon: number) => boolean;
  extra?: Record<string, unknown>;
  note?: string;
  /** A field noisy cell to cell (terrain-driven), softened twice before contouring. */
  rough?: boolean;
  /** Places to check against the weather later (from the top spots). */
  flags?: (spots: Spot[]) => Flag[];
  /** A slower check of the flags against a second source; flags it drops aren't logged. */
  confirm?: (flags: Flag[]) => Promise<Flag[]>;
  /** A line under each listed spot (why), and its time (shown in the viewer's zone). */
  detail?: (lat: number, lon: number) => string | undefined;
  when?: (lat: number, lon: number) => number | undefined;
  altWhen?: (lat: number, lon: number) => number | undefined;
  /** Listed spots must be this close to a U.S. town (default 100 miles). */
  nearMiles?: number;
  /** The line under each spot listed for the second map (only maps that list spots). */
  altDetail?: (lat: number, lon: number) => string | undefined;
  /** List places by this field instead of the map's (a map of categories). */
  listBy?: { field: Field; min: number };
  /** A second map of the same engine, with its own bands (First Storms' timing). */
  alt?: { field: Field; levels: number[] };
};

/**
 * Nocturnal LLJ Ramp-Up, valid at the coming 06Z (about 1 a.m. Central). Post-launch A6: a
 * true jet has a wind peak low down and a falloff above it (the Bonner criteria, from the
 * 925, 850 and 700 mb winds), broad flow without that counts half; the moisture the jet
 * carries (850 mb mixing ratio × wind) weighs in; each top spot says when the jet peaks
 * (03Z, 06Z or 09Z) and how strong it gets.
 */
/** Rough height of each level above sea level (standard atmosphere), for the detail line. */
const FT: Record<number, string> = {
  950: "1,800",
  925: "2,500",
  900: "3,200",
  850: "4,800",
  800: "6,400",
  750: "8,100",
};
async function llj(cycle: string): Promise<Computed> {
  const target = nextUtc(6, 1);
  const fh = hourFor(cycle, target);
  // The ramp-up is measured against six hours earlier (about 7 p.m. Central).
  const base = hourFor(cycle, target - 6 * 3600_000);
  const W = [
    ":UGRD:850 mb:",
    ":VGRD:850 mb:",
    ":UGRD:925 mb:",
    ":VGRD:925 mb:",
  ];
  // The pressure-level file carries the levels between: 950, 900, 800 and 750 mb.
  const prs = MODELS.hrrr
    .url(cycle.slice(0, 8), cycle.slice(8), fh)
    .replace("wrfsfcf", "wrfprsf");
  const MID = [950, 900, 800, 750];
  const [now, before, early, late, mid] = await Promise.all([
    grab(cycle, fh, [
      ...W,
      ":UGRD:700 mb:",
      ":VGRD:700 mb:",
      ":DPT:850 mb:",
      ":HLCY:1000-0 m above ground:",
      ":CAPE:180-0 mb above ground:",
      ":PRES:surface:",
      ":LAND:surface:",
    ]),
    grab(cycle, base, W),
    grab(cycle, hourFor(cycle, target - 3 * 3600_000), W).catch(() => null),
    fhAt(cycle, target + 3 * 3600_000) <= 18
      ? grab(cycle, fhAt(cycle, target + 3 * 3600_000), W).catch(() => null)
      : null,
    Promise.all(
      MID.flatMap((l) => [
        record(prs, `:UGRD:${l} mb:`),
        record(prs, `:VGRD:${l} mb:`),
      ]),
    ).catch(() => null),
  ]);
  const [u8, v8, u9, v9, u7, v7, d8, srh, cape, ps, land] = now;
  const s8 = hypot(u8.values, v8.values);
  const s9 = hypot(u9.values, v9.values);
  const s7 = hypot(u7.values, v7.values);
  const b8 = hypot(before[0].values, before[1].values);
  const b9 = hypot(before[2].values, before[3].values);
  // Every level below about 3 km, lowest first: [pressure, speed (m/s)].
  const levels: [number, Float32Array][] = [
    [925, s9],
    [850, s8],
  ];
  if (mid && mid[0].values.length === s8.length)
    MID.forEach((l, k) =>
      levels.push([l, hypot(mid[2 * k].values, mid[2 * k + 1].values)]),
    );
  levels.sort((a, b) => b[0] - a[0]);
  const n = s8.length;
  const out = new Float32Array(n);
  const cls = new Uint8Array(n);
  const mt = new Float32Array(n);
  const core = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const p = ps.values[i] / 100;
    // A pressure level below the ground is the model's extrapolation, not wind.
    const use9 = p >= 950;
    // The nocturnal jet is a land phenomenon (the ground cooling at night); skip the sea.
    if (p < 880 || land.values[i] < 0.5) {
      out[i] = NaN;
      continue;
    }
    // Find the real jet (post-launch A6): the fastest wind on any level at least 25 mb above
    // the ground and below 700 mb, and the level it sits on.
    let jetMs = 0;
    for (const [lev, sp] of levels)
      if (p >= lev + 25 && sp[i] > jetMs) {
        jetMs = sp[i];
        core[i] = lev;
      }
    const jet = jetMs * KT;
    const was = Math.max(b8[i], use9 ? b9[i] : 0) * KT;
    // Bonner (1968): 12/16/20 m/s at the peak, falling 6/8/10 m/s by 3 km (700 mb).
    const fall = jetMs - s7[i];
    cls[i] =
      jetMs >= 20 && fall >= 10
        ? 3
        : jetMs >= 16 && fall >= 8
          ? 2
          : jetMs >= 12 && fall >= 6
            ? 1
            : 0;
    const e =
      6.112 *
      Math.exp((17.67 * (d8.values[i] - 273.15)) / (d8.values[i] - 29.65));
    mt[i] = ((622 * e) / Math.max(850 - e, 1)) * s8[i];
    const jt = clamp((jet - 25) / 25);
    const rt = clamp((jet - was) / 15);
    const st = clamp(srh.values[i] / 200);
    const ct = clamp(cape.values[i] / 1000);
    const bt = cls[i] ? 1 : 0.5;
    const qt = 0.6 + 0.4 * clamp((mt[i] - 60) / 140);
    out[i] =
      100 *
      jt *
      (0.4 + 0.6 * rt) *
      (0.5 + 0.5 * st) *
      (0.5 + 0.5 * ct) *
      bt *
      qt;
  }
  const cell = cellOf(u8.grid);
  const speedAt = (w: Field[] | null, i: number, use9: boolean) =>
    w
      ? Math.max(
          Math.hypot(w[0].values[i], w[1].values[i]),
          use9 ? Math.hypot(w[2].values[i], w[3].values[i]) : 0,
        ) * KT
      : -1;
  return {
    field: { grid: u8.grid, values: out },
    cycle,
    fh,
    detail: (lat, lon) => {
      const i = cell(lat, lon);
      if (i < 0) return undefined;
      const use9 = ps.values[i] / 100 >= 950;
      const opts = [
        [target - 3 * 3600_000, speedAt(early, i, use9)],
        [target, speedAt([u8, v8, u9, v9], i, use9)],
        [target + 3 * 3600_000, speedAt(late, i, use9)],
      ] as const;
      const [t, kt] = opts.reduce((a, b) => (b[1] > a[1] ? b : a));
      const at = new Date(t).toLocaleTimeString("en-US", {
        hour: "numeric",
        timeZone: "America/Chicago",
      });
      const kind = [
        "broad flow, no true jet",
        "a low-level jet",
        "a strong low-level jet",
        "an intense low-level jet",
      ][cls[i]];
      const wet =
        mt[i] >= 150
          ? " pumping in deep moisture"
          : mt[i] >= 90
            ? " carrying moisture"
            : "";
      const lev = core[i]
        ? `, core at ${core[i]} mb (about ${FT[core[i]] ?? "?"} ft up)`
        : "";
      return `Peaks near ${at} CT at ${Math.round(kt)} kt: ${kind}${wet}${lev}`;
    },
  };
}

/** Box-average a grid in place-free fashion (radius r cells), for smoothing a derivative. */
export function smooth(v: Float32Array, w: number, h: number, r: number) {
  const sum = new Float64Array((w + 1) * (h + 1));
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const x = v[j * w + i];
      sum[(j + 1) * (w + 1) + i + 1] =
        (Number.isFinite(x) ? x : 0) +
        sum[j * (w + 1) + i + 1] +
        sum[(j + 1) * (w + 1) + i] -
        sum[j * (w + 1) + i];
    }
  const out = new Float32Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const i0 = Math.max(0, i - r);
      const i1 = Math.min(w, i + r + 1);
      const j0 = Math.max(0, j - r);
      const j1 = Math.min(h, j + r + 1);
      const s =
        sum[j1 * (w + 1) + i1] -
        sum[j0 * (w + 1) + i1] -
        sum[j1 * (w + 1) + i0] +
        sum[j0 * (w + 1) + i0];
      out[j * w + i] = s / ((i1 - i0) * (j1 - j0));
    }
  return out;
}

/** SPC's Non-Supercell Tornado parameter: landspouts over land, waterspouts over water. */
async function nst(cycle: string): Promise<Computed> {
  const fh = hourFor(cycle, Date.now() + 3600_000);
  const [t2, t8, z8, zs, cape, cin, us, vs, u10, v10, land] = await grab(
    cycle,
    fh,
    [
      ":TMP:2 m above ground:",
      ":TMP:850 mb:",
      ":HGT:850 mb:",
      ":HGT:surface:",
      ":CAPE:0-3000 m above ground:",
      ":CIN:90-0 mb above ground:",
      ":VUCSH:0-6000 m above ground:",
      ":VVCSH:0-6000 m above ground:",
      ":UGRD:10 m above ground:",
      ":VGRD:10 m above ground:",
      ":LAND:surface:",
    ],
  );
  // Post-launch A6: water temperature (the model's surface temperature over water), the
  // convective cloud depth and the 850 mb wind for Szilagyi's Waterspout Index, and the 2 m
  // dew point to find the boundaries landspouts form on.
  const [tsf, el, lcl, u85, v85, d2, t7, z7] = await grab(cycle, fh, [
    ":TMP:surface:",
    ":HGT:equilibrium level:",
    ":HGT:level of adiabatic condensation from sfc:",
    ":UGRD:850 mb:",
    ":VGRD:850 mb:",
    ":DPT:2 m above ground:",
    ":TMP:700 mb:",
    ":HGT:700 mb:",
  ]);
  const g = t2.grid;
  const [w, h] = gridSize(g);
  const dx = g.kind === "lambert" ? g.dx : 3000;
  // Post-launch A6: measured water (buoys, the Great Lakes satellite analysis, lake gauges)
  // corrects the model's water temperature near each reading, and Boundary Collisions' stored
  // meeting points for the next few hours raise the landspout value around them.
  const [obs, meets] = await Promise.all([
    waterObs(true).catch(() => []),
    Promise.resolve(
      supabaseAdmin()
        .from("engine_maps")
        .select("points:data->points")
        .eq("id", "bound")
        .maybeSingle(),
    )
      .then(
        (r) =>
          (
            r.data as {
              points?: {
                lat: number;
                lon: number;
                at: number;
                chance: number;
              }[];
            } | null
          )?.points ?? [],
      )
      .catch(() => []),
  ]);
  const loc = locator(g);
  const R = 14;
  const near = new Float32Array(w * h).fill(Infinity);
  const sw = new Float32Array(w * h);
  const sb = new Float32Array(w * h);
  for (const o of obs) {
    const [fi, fj] = loc(o.lat, o.lon);
    const i0 = Math.round(fi);
    const j0 = Math.round(fj);
    if (i0 < R || j0 < R || i0 >= w - R || j0 >= h - R) continue;
    // The reading's own water cell (a shore station's cell can be land in the model).
    let k0 = -1;
    for (let r = 0; r <= 3 && k0 < 0; r++)
      for (let b = -r; b <= r && k0 < 0; b++)
        for (let a = -r; a <= r; a++) {
          const k = (j0 + b) * w + i0 + a;
          if (land.values[k] < 0.5) {
            k0 = k;
            break;
          }
        }
    if (k0 < 0) continue;
    const bias = o.c + 273.15 - tsf.values[k0];
    if (!(Math.abs(bias) < 12)) continue;
    for (let b = -R; b <= R; b++)
      for (let a = -R; a <= R; a++) {
        const d = Math.hypot(a, b);
        const k = (j0 + b) * w + i0 + a;
        if (d > R || land.values[k] >= 0.5) continue;
        const wt = 1 / Math.max(d, 1) ** 2;
        sw[k] += wt;
        sb[k] += wt * bias;
        if (d < near[k]) near[k] = d;
      }
  }
  const water = (k: number) =>
    sw[k]
      ? tsf.values[k] + (sb[k] / sw[k]) * clamp((R - near[k]) / (R - 5))
      : tsf.values[k];
  const meetBoost = new Float32Array(w * h);
  const soon = Date.now();
  for (const m of meets) {
    if (!(m.at > soon - 3600_000 && m.at < soon + 4 * 3600_000)) continue;
    const [fi, fj] = loc(m.lat, m.lon);
    const i0 = Math.round(fi);
    const j0 = Math.round(fj);
    if (i0 < R || j0 < R || i0 >= w - R || j0 >= h - R) continue;
    const c = clamp(m.chance / 80);
    for (let b = -R; b <= R; b++)
      for (let a = -R; a <= R; a++) {
        const d = Math.hypot(a, b);
        if (d > R) continue;
        const k = (j0 + b) * w + i0 + a;
        meetBoost[k] = Math.max(meetBoost[k], c * (1 - d / R));
      }
  }
  // Relative vorticity of the 10 m wind (grid-relative winds, so dv/dx − du/dy on the grid).
  const raw = new Float32Array(w * h);
  for (let j = 1; j < h - 1; j++)
    for (let i = 1; i < w - 1; i++) {
      const k = j * w + i;
      raw[k] =
        (v10.values[k + 1] - v10.values[k - 1]) / (2 * dx) -
        (u10.values[k + w] - u10.values[k - w]) / (2 * dx);
    }
  const vort = smooth(raw, w, h, 4);
  // Boundaries: converging 10 m winds with a dew point edge across them (the same signals
  // Boundary Collisions reads), 0–1.
  const conv = new Float32Array(w * h);
  const edge = new Float32Array(w * h);
  for (let j = 1; j < h - 1; j++)
    for (let i = 1; i < w - 1; i++) {
      const k = j * w + i;
      conv[k] = -(
        (u10.values[k + 1] - u10.values[k - 1]) / (2 * dx) +
        (v10.values[k + w] - v10.values[k - w]) / (2 * dx)
      );
      edge[k] =
        Math.hypot(
          d2.values[k + 1] - d2.values[k - 1],
          d2.values[k + w] - d2.values[k - w],
        ) /
        (2 * dx);
    }
  const convS = smooth(conv, w, h, 4);
  const edgeS = smooth(edge, w, h, 4);
  // Waterspouts count within ~60 km of land (bays, sounds, the Great Lakes, near shore).
  const coast = smooth(land.values, w, h, 20);
  const out = new Float32Array(w * h);
  for (let k = 0; k < w * h; k++) {
    if (land.values[k] < 0.5 && coast[k] <= 0) continue;
    if (land.values[k] < 0.5) {
      // Szilagyi Waterspout Index (simplified): warm water under cold air aloft (water − 850 mb
      // ≥ 8 °C, best near 20), deep enough convection (EL − LCL) and light 850 mb winds
      // (best under 15 kt, none past 25), mapped onto the NST scale (full = 4).
      const dT = water(k) - t8.values[k];
      const depth = el.values[k] - lcl.values[k];
      const wind = Math.hypot(u85.values[k], v85.values[k]) * KT;
      const wsi =
        clamp((dT - 8) / 12) *
        (Number.isFinite(depth) ? clamp((depth - 1500) / 4500) : 0) *
        clamp((25 - wind) / 10);
      out[k] = 4 * wsi;
    }
    const dz = (z8.values[k] - zs.values[k]) / 1000;
    if (!(dz > 0.3 && dz < 2)) continue;
    const lapse = (t2.values[k] - t8.values[k]) / dz;
    // Owner's pick P4: steep lapse rates through the lowest 3 km as well (from the ground
    // to 700 mb), which is what stretches spin on a boundary into a landspout: full at
    // 8.5 °C per km and up, half at 6.
    const dz7 = (z7.values[k] - zs.values[k]) / 1000;
    const lapse3 = dz7 > 1 ? (t2.values[k] - t7.values[k]) / dz7 : lapse;
    const shear = Math.hypot(us.values[k], vs.values[k]);
    const a =
      clamp(lapse / 9, 0, 1.5) * (0.5 + 0.5 * clamp((lapse3 - 6) / 2.5));
    const b = clamp(cape.values[k] / 100, 0, 3);
    const c = clamp((225 + cin.values[k]) / 200, 0, 1.2);
    const d = clamp((18 - shear) / 5, 0, 2);
    // On land, boundaries (converging winds across a dew point edge) raise the landspout
    // value by up to 40%; away from them it drops 40%. Pick P4: the spin counts in full only
    // where it sits on such a boundary, and at 40% elsewhere. A Boundary Collisions meeting
    // point nearby in the next few hours adds up to 60% more.
    const bnd = clamp(convS[k] / 4e-5) * clamp(edgeS[k] / 4e-5);
    const onLand = land.values[k] >= 0.5;
    const e = clamp(vort[k] / 8e-5, 0, 3) * (onLand ? 0.4 + 0.6 * bnd : 1);
    const nst = a * b * c * d * e;
    out[k] = Math.max(
      out[k],
      onLand ? nst * (0.6 + 0.8 * bnd) * (1 + 0.6 * meetBoost[k]) : nst,
    );
  }
  return {
    field: { grid: g, values: out },
    cycle,
    fh,
    extra: { land: land.values },
  };
}

/** Hot-Dry-Windy Index at the afternoon peak, and each large fire's PyroCb chance. */
async function pyro(cycle: string): Promise<Computed> {
  const fh = hourFor(cycle, nextUtc(21));
  const [[t2, d2, u8, v8, t7, d7, t5, d5], fires] = await Promise.all([
    grab(cycle, fh, [
      ":TMP:2 m above ground:",
      ":DPT:2 m above ground:",
      ":UGRD:80 m above ground:",
      ":VGRD:80 m above ground:",
      ":TMP:700 mb:",
      ":DPT:700 mb:",
      ":TMP:500 mb:",
      ":DPT:500 mb:",
    ]),
    activeFires().catch(() => []),
  ]);
  const n = t2.values.length;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const vpd = es(t2.values[i] - 273.15) - es(d2.values[i] - 273.15);
    out[i] = Math.max(0, vpd) * Math.hypot(u8.values[i], v8.values[i]);
  }
  const loc = locator(t2.grid);
  const [w] = gridSize(t2.grid);
  const at = (a: Float32Array, lat: number, lon: number) => {
    const [fi, fj] = loc(lat, lon);
    return a[Math.round(fj) * w + Math.round(fi)];
  };
  const list = fires
    .filter((f) => f.acres >= 100)
    .map((f) => {
      const hdwi = at(out, f.lat, f.lon);
      const inst = at(t7.values, f.lat, f.lon) - at(t5.values, f.lat, f.lon);
      const dd =
        (at(t7.values, f.lat, f.lon) -
          at(d7.values, f.lat, f.lon) +
          at(t5.values, f.lat, f.lon) -
          at(d5.values, f.lat, f.lon)) /
        2;
      const blow = clamp(hdwi / 150);
      const size = clamp(Math.log10(Math.max(f.acres, 1)) / 5);
      // A mostly contained fire has little open edge left to run.
      const open = clamp(1 - ((f.contained ?? 0) / 100) * 0.85);
      // PyroCb needs a hot, dry, windy surface, steep mid-level lapse rates (700–500 mb) and
      // some mid-level moisture for the plume to condense into.
      const chance =
        100 *
        blow *
        Math.sqrt(clamp((inst - 13) / 7)) *
        clamp((25 - dd) / 15) *
        (0.5 + 0.5 * size) *
        open;
      return {
        name: f.name,
        state: f.state,
        acres: f.acres,
        contained: f.contained,
        lat: f.lat,
        lon: f.lon,
        hdwi: Math.round(hdwi),
        lapse: Math.round(inst * 10) / 10,
        chance: Math.round(Number.isFinite(chance) ? chance : 0),
        blowup:
          hdwi >= 150
            ? "Extreme"
            : hdwi >= 100
              ? "High"
              : hdwi >= 50
                ? "Elevated"
                : "Low",
      };
    })
    .filter((f) => Number.isFinite(f.hdwi))
    .sort((a, b) => b.chance - a.chance || b.hdwi - a.hdwi)
    .slice(0, 40);
  // Post-launch A6: the fire power satellites measured over each fire, and Tory and Kepert's
  // PyroCb Firepower Threshold over it at the afternoon peak. A fire's total heat is taken as
  // about 6.5 times its radiative power (radiant heat is ~15% of the total, Wooster and others).
  const [hot, thresholds] = await Promise.all([
    hotspots().catch(() => []),
    pftAt(
      list.slice(0, 25).map((f) => ({ lat: f.lat, lon: f.lon })),
      cycleTime(cycle) + fh * 3600_000,
    ).catch(() => []),
  ]);
  const ranked = list
    .map((f, i) => {
      const power = hot.length ? powerNear(hot, f.lat, f.lon, f.acres) : null;
      const t = thresholds[i] ?? null;
      const heatGw = power ? (power.peakMw * 6.5) / 1000 : null;
      const ratio = heatGw !== null && t ? heatGw / Math.max(t.gw, 1) : null;
      // Power against the threshold decides most of the chance once both are known; a fire the
      // satellites haven't seen burning in a day keeps 40% of the weather-only chance.
      const fp =
        ratio !== null
          ? clamp((Math.log10(ratio) + 1) / 1.3)
          : power
            ? clamp(Math.log10(Math.max(power.peakMw, 1)) / 4)
            : hot.length
              ? 0
              : 1;
      const chance = Math.round(f.chance * (0.4 + 0.6 * fp));
      return {
        ...f,
        chance,
        frp: power
          ? {
              now: power.nowMw,
              peak: power.peakMw,
              at: power.at,
              sat: power.sat,
            }
          : null,
        pft: t ? { gw: t.gw, zKm: t.zKm } : null,
        heatGw: heatGw !== null ? Math.round(heatGw) : null,
      };
    })
    .sort((a, b) => b.chance - a.chance || b.hdwi - a.hdwi);
  return {
    field: { grid: t2.grid, values: out },
    cycle,
    fh,
    extra: { fires: ranked },
    rough: true,
  };
}

const R = 6371;
export const distKm = (a: number, b: number, c: number, d: number) => {
  const r = Math.PI / 180;
  const x =
    Math.sin(((c - a) * r) / 2) ** 2 +
    Math.cos(a * r) * Math.cos(c * r) * Math.sin(((d - b) * r) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
};
const bearingDeg = (a: number, b: number, c: number, d: number) => {
  const r = Math.PI / 180;
  const y = Math.sin((d - b) * r) * Math.cos(c * r);
  const x =
    Math.cos(a * r) * Math.sin(c * r) -
    Math.sin(a * r) * Math.cos(c * r) * Math.cos((d - b) * r);
  return ((Math.atan2(y, x) / r + 360) % 360) as number;
};

/**
 * Landfalling tropical cyclone tornado risk: 0–1 km helicity × 0–3 km CAPE near the storm.
 * Post-launch A6:
 *  - Shear-relative quadrant: the 0–6 km shear around each storm (200–800 km out) sets
 *    downshear; tornadoes favor downshear right, then downshear left (Edwards; Schenkel and
 *    others 2020). Where the shear can't be read, the motion-relative pattern from history.
 *  - Along the forecast track: the storm is moved along NHC's forecast points every 6 hours
 *    for 48 hours (the HRRR's long runs), and each spot keeps its worst time.
 *  - Calibrated with history: the fall-off with distance from the center comes from SPC's
 *    tropical tornado database (TCTOR, every TC tornado since 1995).
 */
async function tctor(cycle: string): Promise<Computed> {
  const outlook = await getOutlook().catch(() => null);
  const storms = (outlook?.storms ?? []).filter(
    (s) =>
      s.kt >= 34 &&
      s.lat > 18 &&
      s.lat < 46 &&
      s.lon > -100 &&
      s.lon < -64 &&
      (s.basin === "AL" || s.basin === "EP"),
  );
  const now = Date.now();
  if (!storms.length) {
    const fh = hourFor(cycle, now + 3 * 3600_000);
    const [srh] = await grab(cycle, fh, [":HLCY:1000-0 m above ground:"]);
    return {
      field: { grid: srh.grid, values: new Float32Array(srh.values.length) },
      cycle,
      fh,
      keep: () => false,
      extra: { storms: [] },
      note: "No tropical storm or hurricane is near the U.S. coast right now.",
    };
  }
  const long = (await longRun(cycle).catch(() => null)) ?? cycle;
  const reach = long === cycle ? 18 : 48;
  const t0 = cycleTime(long);
  const times: number[] = [];
  for (let h = 0; h <= 48; h += 6) {
    const t = Math.ceil((now + 3600_000) / 3600_000) * 3600_000 + h * 3600_000;
    const fh = Math.round((t - t0) / 3600_000);
    if (fh >= 0 && fh <= reach) times.push(t);
  }
  /** Where a storm is at time t: NHC's forecast points, linear between them. */
  const at = (s: (typeof storms)[number], t: number) => {
    const base = Date.parse(s.updated) - 3 * 3600_000;
    const h = (t - base) / 3600_000;
    const pts = s.points.length
      ? s.points
      : [{ lat: s.lat, lon: s.lon, tau: 0 } as (typeof s.points)[number]];
    if (h <= pts[0].tau) return { lat: s.lat, lon: s.lon, ok: true };
    for (let k = 1; k < pts.length; k++)
      if (h <= pts[k].tau) {
        const f = (h - pts[k - 1].tau) / (pts[k].tau - pts[k - 1].tau);
        return {
          lat: pts[k - 1].lat + f * (pts[k].lat - pts[k - 1].lat),
          lon: pts[k - 1].lon + f * (pts[k].lon - pts[k - 1].lon),
          ok: true,
        };
      }
    return { ...pts[pts.length - 1], ok: false };
  };
  const fields = await Promise.all(
    times.map((t, k) =>
      grab(long, Math.round((t - t0) / 3600_000), [
        ":HLCY:1000-0 m above ground:",
        ":CAPE:0-3000 m above ground:",
        // Shear at the first step and at 24 h is enough: it turns slowly.
        ...(k === 0 || k === 4
          ? [":VUCSH:0-6000 m above ground:", ":VVCSH:0-6000 m above ground:"]
          : []),
      ]),
    ),
  );
  const g = fields[0][0].grid;
  const [w, h] = gridSize(g);
  const loc = locator(g);
  const ll = latLonOf(g);
  /** Downshear direction (degrees) around a storm center from one step's shear, or null. */
  const shearDir = (f: Field[], lat: number, lon: number) => {
    let su = 0;
    let sv = 0;
    let n = 0;
    for (let db = -7; db <= 7; db += 1)
      for (let dl = -9; dl <= 9; dl += 1) {
        const la = lat + db;
        const lo = lon + dl;
        const d = distKm(lat, lon, la, lo);
        if (d < 200 || d > 800) continue;
        const [fi, fj] = loc(la, lo);
        const x = Math.round(fi);
        const y = Math.round(fj);
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const [u, v] = earthWind(
          g,
          lo,
          f[2].values[y * w + x],
          f[3].values[y * w + x],
        );
        su += u;
        sv += v;
        n++;
      }
    if (n < 8 || Math.hypot(su / n, sv / n) < 2.5) return null;
    return ((Math.atan2(su, sv) * 180) / Math.PI + 360) % 360;
  };
  const RADIAL = TCTOR.radial50km;
  const MOTION = TCTOR.motion45;
  /** How tornado-prone a spot is relative to one storm position (0–1), from history and shear. */
  const weight = (
    lat: number,
    lon: number,
    c: { lat: number; lon: number },
    shear: number | null,
    motion: number | null,
  ) => {
    const d = distKm(c.lat, c.lon, lat, lon);
    if (d > 800) return 0;
    const radial = RADIAL[Math.min(15, Math.floor(d / 50))];
    const brg = bearingDeg(c.lat, c.lon, lat, lon);
    let quad: number;
    if (shear !== null) {
      // Clockwise from downshear: 0–90 downshear right, 270–360 downshear left.
      const rel = (brg - shear + 360) % 360;
      quad = rel < 90 ? 1 : rel >= 270 ? 0.7 : rel < 180 ? 0.3 : 0.1;
    } else if (motion !== null) {
      quad = MOTION[Math.floor(((brg - motion + 360) % 360) / 45)];
    } else quad = 0.5;
    return radial * quad;
  };
  const shear: (number | null)[][] = storms.map((s) => {
    const p0 = at(s, times[0]);
    const p1 = times.length > 4 ? at(s, times[4]) : p0;
    return [
      shearDir(fields[0], p0.lat, p0.lon),
      fields[4] && fields[4].length > 2
        ? shearDir(fields[4], p1.lat, p1.lon)
        : null,
    ];
  });
  const out = new Float32Array(w * h);
  const peak = new Float64Array(w * h);
  const who = new Int8Array(w * h).fill(-1);
  const cos = Math.cos;
  // Only cells within 800 km of a storm position are worth the work: test a coarse box first.
  times.forEach((t, k) => {
    const [srh, cape] = fields[k];
    const pos = storms.map((s) => at(s, t));
    const mot = storms.map((s, i) => {
      const a = at(s, t - 3 * 3600_000);
      const b2 = at(s, t + 3 * 3600_000);
      return Math.hypot(b2.lat - a.lat, b2.lon - a.lon) > 0.05
        ? bearingDeg(a.lat, a.lon, b2.lat, b2.lon)
        : (storms[i].dir ?? null);
    });
    for (let j = 0; j < h; j += 1)
      for (let i = 0; i < w; i += 1) {
        const kk = j * w + i;
        const env =
          clamp(srh.values[kk] / 100, 0, 6) * clamp(cape.values[kk] / 40, 0, 4);
        if (!(env > 0.05)) continue;
        const [lat, lon] = ll(i, j);
        let best = 0;
        let bi = -1;
        pos.forEach((c, si) => {
          if (
            !c.ok ||
            Math.abs(c.lat - lat) > 7.5 ||
            Math.abs(c.lon - lon) * cos((lat * Math.PI) / 180) > 7.5
          )
            return;
          const wv = weight(
            lat,
            lon,
            c,
            shear[si][k < 3 ? 0 : 1] ?? shear[si][0],
            mot[si],
          );
          if (wv > best) {
            best = wv;
            bi = si;
          }
        });
        const v = env * best * 1.6;
        if (v > out[kk]) {
          out[kk] = v;
          peak[kk] = t;
          who[kk] = bi;
        }
      }
  });
  const cell = cellOf(g);
  return {
    field: { grid: g, values: out },
    cycle: long,
    fh: Math.round((times[0] - t0) / 3600_000),
    keep: (lat, lon) => {
      const k = cell(lat, lon);
      return k >= 0 && who[k] >= 0;
    },
    when: (lat, lon) => {
      const k = cell(lat, lon);
      return k >= 0 && peak[k] ? peak[k] : undefined;
    },
    detail: (lat, lon) => {
      const k = cell(lat, lon);
      if (k < 0 || who[k] < 0) return undefined;
      const st = storms[who[k]];
      const sh = shear[who[k]][0];
      return `${st.title}${sh !== null ? ", downshear side" : ""}`;
    },
    extra: {
      storms: storms.map((s, i) => ({
        name: s.title,
        lat: s.lat,
        lon: s.lon,
        mph: s.mph,
        shear: shear[i][0] === null ? null : Math.round(shear[i][0]!),
        track: times.map((t) => {
          const p = at(s, t);
          return {
            t,
            lat: Math.round(p.lat * 100) / 100,
            lon: Math.round(p.lon * 100) / 100,
          };
        }),
      })),
      hours: Math.round((times[times.length - 1] - times[0]) / 3600_000),
      climo: { source: TCTOR.source, n: TCTOR.n, medianKm: TCTOR.medianKm },
    },
  };
}

const RD = 287.05;
/** Bulk 0–6 km shear (m/s) from its components. */
const bulk = (u: number, v: number) => Math.hypot(u, v);

/** The coming evening's valid times (21Z, 00Z, 03Z) that `cycle` reaches. */
export function eveningTimes(cycle: string) {
  const t0 = cycleTime(cycle);
  const mid = nextUtc(0, 1);
  return [mid - 3 * 3600_000, mid, mid + 3 * 3600_000].filter((t) => {
    const h = (t - t0) / 3600_000;
    return h >= 0 && h <= 18;
  });
}
export const fhAt = (cycle: string, t: number) =>
  Math.round((t - cycleTime(cycle)) / 3600_000);
/** `cycle` and the runs just before it that also reach `t` (a time-lagged ensemble). */
function laggedRuns(cycle: string, t: number, n: number) {
  const out = [cycle];
  const t0 = cycleTime(cycle);
  for (let k = 1; out.length < n && k <= 6; k++) {
    const c = ymdh(t0 - k * 3600_000);
    const h = fhAt(c, t);
    if (h >= 0 && h <= 18) out.push(c);
  }
  return out;
}
/** Native-grid index of the point nearest a lat/lon. */
function cellOf(grid: Field["grid"]) {
  const loc = locator(grid);
  const [w, h] = gridSize(grid);
  return (lat: number, lon: number) => {
    const [fi, fj] = loc(lat, lon);
    const x = Math.round(fi);
    const y = Math.round(fj);
    return x < 0 || y < 0 || x >= w || y >= h ? -1 : y * w + x;
  };
}
/** HRRR winds are relative to its Lambert grid; this turns one into east/north components. */
function earthWind(grid: Field["grid"], lon: number, ug: number, vg: number) {
  if (grid.kind !== "lambert") return [ug, vg] as const;
  const r = Math.PI / 180;
  const p1 = grid.latin1 * r;
  const p2 = grid.latin2 * r;
  const n =
    Math.abs(p1 - p2) < 1e-9
      ? Math.sin(p1)
      : Math.log(Math.cos(p1) / Math.cos(p2)) /
        Math.log(
          Math.tan(Math.PI / 4 + p2 / 2) / Math.tan(Math.PI / 4 + p1 / 2),
        );
  const th = n * (((((lon - grid.lov + 180) % 360) + 360) % 360) - 180) * r;
  return [
    ug * Math.cos(th) + vg * Math.sin(th),
    -ug * Math.sin(th) + vg * Math.cos(th),
  ] as const;
}
const COMPASS = [
  "N",
  "NNE",
  "NE",
  "ENE",
  "E",
  "ESE",
  "SE",
  "SSE",
  "S",
  "SSW",
  "SW",
  "WSW",
  "W",
  "WNW",
  "NW",
  "NNW",
];
const heading = (e: number, n: number) =>
  COMPASS[Math.round(((Math.atan2(e, n) * 180) / Math.PI + 360) / 22.5) % 16];

/**
 * Post-launch A6: the evening's highest value of a parameter over 21Z, 00Z and 03Z (with the
 * hour it peaks), and the chance it passes `threshold` at 00Z from the newest HRRR run and
 * the two before it.
 */
async function eveningOf(
  cycle: string,
  at: (c: string, fh: number) => Promise<Field>,
  threshold: number,
) {
  const times = eveningTimes(cycle);
  if (!times.length) throw new Error("This HRRR run doesn't reach the evening");
  const mid = times.includes(nextUtc(0, 1)) ? nextUtc(0, 1) : times[0];
  let grid: Field["grid"] | null = null;
  let max: Float32Array | null = null;
  let peak: Uint8Array | null = null;
  let atMid: Float32Array | null = null;
  for (let k = 0; k < times.length; k++) {
    const f = await at(cycle, fhAt(cycle, times[k]));
    grid ??= f.grid;
    max ??= new Float32Array(f.values.length).fill(-Infinity);
    peak ??= new Uint8Array(f.values.length);
    for (let i = 0; i < f.values.length; i++)
      if (f.values[i] > max[i]) {
        max[i] = f.values[i];
        peak[i] = k;
      }
    if (times[k] === mid) atMid = f.values;
  }
  const runs = laggedRuns(cycle, mid, 3);
  const hits = new Float32Array(max!.length);
  let used = 0;
  for (const c of runs) {
    const v =
      c === cycle && atMid
        ? atMid
        : await at(c, fhAt(c, mid))
            .then((f) => f.values)
            .catch(() => null);
    if (!v || v.length !== hits.length) continue;
    used++;
    for (let i = 0; i < v.length; i++) if (v[i] >= threshold) hits[i]++;
  }
  const prob = new Float32Array(hits.length);
  for (let i = 0; i < prob.length; i++)
    prob[i] = used ? (100 * hits[i]) / used : 0;
  const cell = cellOf(grid!);
  return {
    grid: grid!,
    max: max!,
    prob,
    used,
    mid,
    when: (lat: number, lon: number) => {
      const i = cell(lat, lon);
      return i < 0 ? undefined : times[peak![i]];
    },
  };
}

/**
 * SPC's effective-layer Significant Tornado Parameter (post-launch A6): mixed-layer CAPE, the
 * LCL, effective storm-relative helicity (the HRRR's own EFHL), bulk shear (0–6 km standing in
 * for the effective layer, which the HRRR doesn't carry) and mixed-layer CIN.
 */
async function stpAt(cycle: string, fh: number): Promise<Field> {
  const [cape, cin, lcl, zs, esrh, us, vs] = await grab(cycle, fh, [
    ":CAPE:90-0 mb above ground:",
    ":CIN:90-0 mb above ground:",
    ":HGT:level of adiabatic condensation from sfc:",
    ":HGT:surface:",
    ":EFHL:surface:",
    ":VUCSH:0-6000 m above ground:",
    ":VVCSH:0-6000 m above ground:",
  ]);
  const out = new Float32Array(cape.values.length);
  for (let i = 0; i < out.length; i++) {
    const lc = lcl.values[i] - zs.values[i];
    const lt = lc < 1000 ? 1 : lc > 2000 ? 0 : (2000 - lc) / 1000;
    const sh = bulk(us.values[i], vs.values[i]);
    const st = sh < 12.5 ? 0 : sh > 30 ? 1.5 : sh / 20;
    const ci = cin.values[i];
    const ct = ci > -50 ? 1 : ci < -200 ? 0 : (200 + ci) / 150;
    out[i] = Math.max(
      0,
      (cape.values[i] / 1500) * lt * (esrh.values[i] / 150) * st * ct,
    );
  }
  return { grid: cape.grid, values: out };
}

/** Significant Tornado: the evening peak of effective-layer STP and the chance of STP ≥ 1. */
async function stp(cycle: string): Promise<Computed> {
  const e = await eveningOf(cycle, stpAt, 1);
  return {
    field: { grid: e.grid, values: e.max },
    cycle,
    fh: fhAt(cycle, e.mid),
    when: e.when,
    alt: { field: { grid: e.grid, values: e.prob }, levels: PROB_BANDS.levels },
    altDetail: () => `Chance from the last ${e.used} HRRR runs`,
    altWhen: () => e.mid,
  };
}

/**
 * Long Track Tornado Potential (W2-18): only where tornadoes are possible (STP of 0.5 or more,
 * CAPE 250+, CIN weaker than -150), the longest path a tornado could take from the HRRR's
 * 0–6 km shear, storm motion, cloud base, 0–1 km helicity and how closely storms run along the
 * nearest surface boundary (the sharpest change in 2 m equivalent potential temperature).
 */
type LtParts = {
  su: Float32Array;
  sv: Float32Array;
  srh: Float32Array;
  lcl: Float32Array;
  sh: Float32Array;
  al: Float32Array;
};
const ltKeep = new Map<string, LtParts>();
async function longtrackAt(cycle: string, fh: number): Promise<Field> {
  const [cape, cin, lcl, zs, esrh, us, vs, su, sv, srh, t2, d2] = await grab(
    cycle,
    fh,
    [
      ":CAPE:90-0 mb above ground:",
      ":CIN:90-0 mb above ground:",
      ":HGT:level of adiabatic condensation from sfc:",
      ":HGT:surface:",
      ":EFHL:surface:",
      ":VUCSH:0-6000 m above ground:",
      ":VVCSH:0-6000 m above ground:",
      ":USTM:0-6000 m above ground:",
      ":VSTM:0-6000 m above ground:",
      ":HLCY:1000-0 m above ground:",
      ":TMP:2 m above ground:",
      ":DPT:2 m above ground:",
    ],
  );
  const n = cape.values.length;
  const [w, h] = gridSize(cape.grid);
  // Surface theta-e (approximate), smoothed, then its gradient (K per 100 km).
  const te = new Float32Array(n);
  for (let i = 0; i < n; i++)
    te[i] = thetaE(t2.values[i], d2.values[i], 100000);
  const sm = smooth(te, w, h, 4);
  const dx = cape.grid.kind === "lambert" ? cape.grid.dx / 1000 : 3;
  const R = 4;
  const out = new Float32Array(n);
  const lclA = new Float32Array(n);
  const shA = new Float32Array(n);
  const alA = new Float32Array(n);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const lc = lcl.values[i] - zs.values[i];
      const sh = bulk(us.values[i], vs.values[i]) * KT;
      lclA[i] = lc;
      shA[i] = sh;
      const lt = lc < 1000 ? 1 : lc > 2000 ? 0 : (2000 - lc) / 1000;
      const st = sh / KT < 12.5 ? 0 : sh / KT > 30 ? 1.5 : sh / KT / 20;
      const ci = cin.values[i];
      const ct = ci > -50 ? 1 : ci < -200 ? 0 : (200 + ci) / 150;
      const stp = Math.max(
        0,
        (cape.values[i] / 1500) * lt * (esrh.values[i] / 150) * st * ct,
      );
      if (stp < 0.5 || cape.values[i] < 250 || ci < -150) continue;
      let along = 0;
      if (x >= R && y >= R && x < w - R && y < h - R) {
        const gx = (sm[i + R] - sm[i - R]) / (2 * R * dx);
        const gy = (sm[i + R * w] - sm[i - R * w]) / (2 * R * dx);
        const g = Math.hypot(gx, gy) * 100;
        const m = Math.hypot(su.values[i], sv.values[i]);
        if (g > 0 && m > 0) {
          const cos =
            Math.abs(gx * su.values[i] + gy * sv.values[i]) /
            (Math.hypot(gx, gy) * m);
          along = clamp((g - 2) / 8) * (1 - cos);
        }
      }
      alA[i] = along;
      out[i] = pathMiles({
        shear: sh,
        speed: Math.hypot(su.values[i], sv.values[i]) * KT,
        lcl: lc,
        srh1: srh.values[i],
        along,
      });
    }
  ltKeep.set(`${cycle}:${fh}`, {
    su: su.values,
    sv: sv.values,
    srh: srh.values,
    lcl: lclA,
    sh: shA,
    al: alA,
  });
  if (ltKeep.size > 4) ltKeep.delete(ltKeep.keys().next().value!);
  return { grid: cape.grid, values: out };
}

async function longtrack(cycle: string): Promise<Computed> {
  const e = await eveningOf(cycle, longtrackAt, 25);
  const cell = cellOf(e.grid);
  const tracks = LONG_TRACKS as [number, number, number, number, number][];
  return {
    field: { grid: e.grid, values: e.max },
    cycle,
    fh: fhAt(cycle, e.mid),
    when: e.when,
    detail: (lat, lon) => {
      const i = cell(lat, lon);
      const t = e.when(lat, lon);
      const k = t ? ltKeep.get(`${cycle}:${fhAt(cycle, t)}`) : undefined;
      if (i < 0 || !k) return undefined;
      const mi = e.max[i];
      const [lo, hi] = rangeOf(mi);
      const [me, mn] = earthWind(e.grid, lon, k.su[i], k.sv[i]);
      const past = tracks.filter(
        (r) => distKm(lat, lon, r[1], r[0]) < 100,
      ).length;
      return [
        `${levelOf(mi) ?? "Short"}: paths ${lo}–${hi} mi`,
        `storms moving ${heading(me, mn)} at ${Math.round(Math.hypot(me, mn) * KT)} kt`,
        k.al[i] > 0.3 ? "riding a boundary" : "",
        `0–1 km helicity ${Math.round(k.srh[i])}`,
        `cloud base ${Math.round(k.lcl[i] * 3.281).toLocaleString()} ft`,
        `${Math.round(k.sh[i])} kt shear`,
        past ? `${past} tornadoes of 25+ mi on record within 60 mi` : "",
      ]
        .filter(Boolean)
        .join(" · ");
    },
    alt: { field: { grid: e.grid, values: e.prob }, levels: PROB_BANDS.levels },
    altDetail: () =>
      `Chance of a 25+ mile path from the last ${e.used} HRRR runs`,
    altWhen: () => e.mid,
  };
}

/**
 * Night Tornado Danger (W2-19): where a tornado would be most dangerous to people over the
 * next 18 hours. Tornado ingredients (effective-layer STP) every 3 hours of the newest HRRR
 * run, times a night factor (dark, and more when people are asleep), times how vulnerable the
 * county is (its share of mobile homes and how many people live there, Census ACS 2023).
 */
type County = [number, number, number, number, number, string, string];
let countyGrid: { at: (lat: number, lon: number) => number } | null = null;
function countyAt() {
  if (countyGrid) return countyGrid;
  const rows = COUNTIES as County[];
  const bins = new Map<string, number[]>();
  rows.forEach((c, i) => {
    const k = `${Math.floor(c[0])},${Math.floor(c[1])}`;
    (bins.get(k) ?? bins.set(k, []).get(k)!).push(i);
  });
  countyGrid = {
    at: (lat, lon) => {
      let best = -1;
      let bd = Infinity;
      const k = Math.cos((lat * Math.PI) / 180);
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++)
          for (const i of bins.get(
            `${Math.floor(lat) + a},${Math.floor(lon) + b}`,
          ) ?? []) {
            const d = (rows[i][0] - lat) ** 2 + ((rows[i][1] - lon) * k) ** 2;
            if (d < bd) {
              bd = d;
              best = i;
            }
          }
      return bd < 1.2 ? best : -1;
    },
  };
  return countyGrid;
}

async function night(cycle: string): Promise<Computed> {
  const rows = COUNTIES as County[];
  const t0 = cycleTime(cycle);
  const hours = [3, 6, 9, 12, 15, 18];
  let grid: Field["grid"] | null = null;
  let out: Float32Array | null = null;
  let peakH: Uint8Array | null = null;
  let stpAtPeak: Float32Array | null = null;
  let vuln: Float32Array | null = null;
  let county: Int16Array | null = null;
  let ll: ((i: number, j: number) => [number, number]) | null = null;
  for (let k = 0; k < hours.length; k++) {
    const f = await stpAt(cycle, hours[k]).catch(() => null);
    if (!f) continue;
    if (!grid) {
      grid = f.grid;
      const [w, h] = gridSize(grid);
      ll = latLonOf(grid);
      out = new Float32Array(f.values.length);
      peakH = new Uint8Array(f.values.length);
      stpAtPeak = new Float32Array(f.values.length);
      vuln = new Float32Array(f.values.length);
      county = new Int16Array(f.values.length).fill(-1);
      const look = countyAt();
      for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++) {
          const [la, lo] = ll(i, j);
          const c = look.at(la, lo);
          county[j * w + i] = c;
          vuln[j * w + i] =
            c < 0 ? 0 : vulnerability(rows[c][2], rows[c][3], rows[c][4]);
        }
    }
    const [w] = gridSize(grid);
    const when = new Date(t0 + hours[k] * 3600_000);
    // The night factor changes slowly across a state: work it out every 0.5° of longitude.
    const nf = new Map<number, number>();
    for (let idx = 0; idx < f.values.length; idx++) {
      const v = f.values[idx];
      if (v < 0.25 || !vuln![idx]) continue;
      const [la, lo] = ll!(idx % w, Math.floor(idx / w));
      const key = Math.round(lo * 2) * 1000 + Math.round(la * 2);
      let n = nf.get(key);
      if (n === undefined) {
        n = nightFactor(when, la, lo);
        nf.set(key, n);
      }
      const imp = impactOf(v, n, vuln![idx]);
      if (imp > out![idx]) {
        out![idx] = imp;
        peakH![idx] = k;
        stpAtPeak![idx] = v;
      }
    }
  }
  if (!grid) throw new Error("No HRRR hours for Night Tornado Danger");
  const cell = cellOf(grid);
  // People living where the danger is High or Extreme.
  const hit = new Set<number>();
  for (let i = 0; i < out!.length; i++)
    if (out![i] >= 1.5 && county![i] >= 0) hit.add(county![i]);
  const people = [...hit].reduce((a, c) => a + rows[c][3], 0);
  return {
    field: { grid, values: out! },
    cycle,
    fh: hours[0],
    note: people
      ? `About ${people >= 1e6 ? `${(people / 1e6).toFixed(1)} million` : `${Math.round(people / 1000).toLocaleString()},000`} people live in counties where the danger reaches High or Extreme.`
      : undefined,
    when: (lat, lon) => {
      const i = cell(lat, lon);
      return i < 0 || !out![i] ? undefined : t0 + hours[peakH![i]] * 3600_000;
    },
    detail: (lat, lon) => {
      const i = cell(lat, lon);
      if (i < 0 || !out![i]) return undefined;
      const c = county![i];
      const t = new Date(t0 + hours[peakH![i]] * 3600_000);
      const n = nightFactor(t, lat, lon);
      return [
        n >= 2
          ? "Peaks while most people sleep"
          : n > 1
            ? "Peaks after dark"
            : "Peaks in daylight",
        c >= 0
          ? `${rows[c][5]}, ${rows[c][6]}: ${rows[c][2]}% mobile homes, ${rows[c][3].toLocaleString()} people`
          : "",
        `STP ${stpAtPeak![i].toFixed(1)}`,
      ]
        .filter(Boolean)
        .join(" · ");
    },
  };
}

/**
 * Storm Structure Score (W2-24): at 21Z, 00Z and 03Z, how spectacular storms could look if
 * they form: CAPE and 0–6 km shear to build them, cloud base, precipitable water and column
 * smoke to see them, the sun's height to light them; the best hour is kept, with where to
 * stand so the sun is at your back.
 */
type StPart = {
  lp: number;
  at: number;
  az: number;
  pw: number;
  lcl: number;
  smoke: number;
};
async function structure(cycle: string): Promise<Computed> {
  const times = eveningTimes(cycle);
  if (!times.length) throw new Error("This HRRR run doesn't reach the evening");
  let grid: Field["grid"] | null = null;
  let best: Float32Array | null = null;
  const parts = new Map<number, StPart>();
  for (const t of times) {
    const [cape, cin, lcl, zs, us, vs, pw, smoke] = await grab(
      cycle,
      fhAt(cycle, t),
      [
        ":CAPE:90-0 mb above ground:",
        ":CIN:90-0 mb above ground:",
        ":HGT:level of adiabatic condensation from sfc:",
        ":HGT:surface:",
        ":VUCSH:0-6000 m above ground:",
        ":VVCSH:0-6000 m above ground:",
        ":PWAT:entire atmosphere (considered as a single layer):",
        ":COLMD:entire atmosphere (considered as a single layer):",
      ],
    );
    grid ??= cape.grid;
    best ??= new Float32Array(cape.values.length);
    const [w] = gridSize(grid);
    const ll = latLonOf(grid);
    const sunAt = new Map<number, { alt: number; az: number }>();
    const when = new Date(t);
    for (let i = 0; i < cape.values.length; i++) {
      if (cape.values[i] < 300) continue;
      const [la, lo] = ll(i % w, Math.floor(i / w));
      const key = Math.round(lo * 2) * 1000 + Math.round(la * 2);
      let sp = sunAt.get(key);
      if (!sp) {
        const p = sunPosition(when, la, lo);
        sp = { alt: p.altitude, az: p.azimuth };
        sunAt.set(key, sp);
      }
      const x = {
        cape: cape.values[i],
        cin: cin.values[i],
        shear: bulk(us.values[i], vs.values[i]) * KT,
        lcl: lcl.values[i] - zs.values[i],
        pw: pw.values[i],
        smoke: smoke.values[i] * 1e6,
        sun: sp.alt,
      };
      const v = structureScore(x);
      if (v > best[i]) {
        best[i] = v;
        parts.set(i, {
          lp: lpOf(x),
          at: t,
          az: sp.az,
          pw: x.pw,
          lcl: x.lcl,
          smoke: x.smoke,
        });
      }
    }
  }
  const cell = cellOf(grid!);
  return {
    field: { grid: grid!, values: best! },
    cycle,
    fh: fhAt(cycle, times[0]),
    when: (lat, lon) => parts.get(cell(lat, lon))?.at,
    detail: (lat, lon) => {
      const p = parts.get(cell(lat, lon));
      if (!p) return undefined;
      const from = COMPASS[Math.round(p.az / 22.5) % 16];
      const look = COMPASS[Math.round(((p.az + 180) % 360) / 22.5) % 16];
      return [
        `Stand ${from} of the storms looking ${look}, sun at your back`,
        `low precipitation supercell odds ${Math.round(p.lp * 100)}%`,
        `cloud base ${Math.round(p.lcl * 3.281).toLocaleString()} ft`,
        p.pw < 25
          ? "dry, crisp air"
          : p.pw > 40
            ? "juicy air, rain may hide structure"
            : "",
        p.smoke > 60 ? "smoky haze" : "",
      ]
        .filter(Boolean)
        .join(" · ");
    },
  };
}

/**
 * Effective-layer Supercell Composite (Thompson and others): most-unstable CAPE × effective
 * helicity × bulk shear, with the CIN term; right movers only. `keep` holds the peak hour's
 * fields for the storm-mode hint.
 */
const scpKeep = new Map<string, { cape: Field; us: Field; vs: Field }>();
async function scpAt(cycle: string, fh: number): Promise<Field> {
  const [mu, mucin, esrh, us, vs] = await grab(cycle, fh, [
    ":CAPE:255-0 mb above ground:",
    ":CIN:255-0 mb above ground:",
    ":EFHL:surface:",
    ":VUCSH:0-6000 m above ground:",
    ":VVCSH:0-6000 m above ground:",
  ]);
  const out = new Float32Array(mu.values.length);
  for (let i = 0; i < out.length; i++) {
    const sh = bulk(us.values[i], vs.values[i]);
    const st = sh < 10 ? 0 : sh > 20 ? 1 : sh / 20;
    const c = mucin.values[i];
    const ct = c > -40 ? 1 : -40 / c;
    out[i] = Math.max(
      0,
      (mu.values[i] / 1000) * (esrh.values[i] / 50) * st * ct,
    );
  }
  scpKeep.set(`${cycle}:${fh}`, { cape: mu, us, vs });
  return { grid: mu.grid, values: out };
}

/**
 * Storm-mode hint (post-launch A6): deep shear crossing the edge of the instability (the
 * boundary storms start on) favors discrete supercells; shear running along it lines them up.
 */
function modeHint(k: { cape: Field; us: Field; vs: Field }) {
  const cell = cellOf(k.cape.grid);
  const val = (lat: number, lon: number) => {
    const i = cell(lat, lon);
    return i < 0 ? NaN : k.cape.values[i];
  };
  return (lat: number, lon: number) => {
    const d = 0.35;
    const ge =
      (val(lat, lon + d) - val(lat, lon - d)) /
      (2 * d * Math.cos((lat * Math.PI) / 180));
    const gn = (val(lat + d, lon) - val(lat - d, lon)) / (2 * d);
    const gm = Math.hypot(ge, gn);
    const i = cell(lat, lon);
    if (i < 0 || !Number.isFinite(gm) || gm < 150) return undefined;
    const [se, sn] = earthWind(
      k.cape.grid,
      lon,
      k.us.values[i],
      k.vs.values[i],
    );
    const sm = Math.hypot(se, sn);
    if (sm < 10) return undefined;
    // Share of the shear pointing across the boundary (along the instability gradient).
    const across = Math.abs((se * ge + sn * gn) / (gm * sm));
    return across > 0.7
      ? "Discrete supercells favored: the shear crosses the instability edge"
      : across < 0.4
        ? "Storms may line up: the shear runs along the instability edge"
        : "Mixed storm modes likely";
  };
}

/** Supercell Composite: evening peak of the effective-layer SCP, chance of SCP ≥ 1, mode hint. */
async function scp(cycle: string): Promise<Computed> {
  scpKeep.clear();
  const e = await eveningOf(cycle, scpAt, 1);
  const k = scpKeep.get(`${cycle}:${fhAt(cycle, e.mid)}`);
  scpKeep.clear();
  return {
    field: { grid: e.grid, values: e.max },
    cycle,
    fh: fhAt(cycle, e.mid),
    when: e.when,
    detail: k ? modeHint(k) : undefined,
    alt: { field: { grid: e.grid, values: e.prob }, levels: PROB_BANDS.levels },
    altDetail: () => `Chance from the last ${e.used} HRRR runs`,
    altWhen: () => e.mid,
  };
}

/**
 * Moist-adiabat table: a saturated parcel's temperature (K) by its wet-bulb potential
 * temperature (250–315 K, every 0.5 K) and pressure (300–1100 hPa, every 10 hPa), built once.
 */
const MOIST = (() => {
  const t: number[][] = [];
  for (let w = 250; w <= 315; w += 0.5) {
    const te = thetaE(w, w, 100000);
    const row: number[] = [];
    for (let p = 300; p <= 1100; p += 10) {
      let lo = 150;
      let hi = 340;
      for (let k = 0; k < 40; k++) {
        const m = (lo + hi) / 2;
        if (thetaE(m, m, p * 100) < te) lo = m;
        else hi = m;
      }
      row.push((lo + hi) / 2);
    }
    t.push(row);
  }
  return t;
})();
function moistT(thw: number, hpa: number) {
  const x = clamp((thw - 250) / 0.5, 0, MOIST.length - 1.001);
  const y = clamp((hpa - 300) / 10, 0, MOIST[0].length - 1.001);
  const i = Math.floor(x);
  const j = Math.floor(y);
  const fx = x - i;
  const fy = y - j;
  const a = MOIST[i][j] * (1 - fy) + MOIST[i][j + 1] * fy;
  const b = MOIST[i + 1][j] * (1 - fy) + MOIST[i + 1][j + 1] * fy;
  return a * (1 - fx) + b * fx;
}

/**
 * Evans and Doswell's Derecho Composite Parameter at this evening's peak. DCAPE, which the
 * HRRR doesn't carry, is a parcel let down from the drier of 700 and 500 mb at its wet-bulb
 * temperature, moist-adiabatically, to the ground; the energy is its coldness against the
 * environment on the way down.
 */
async function dcp(cycle: string): Promise<Computed> {
  const fh = hourFor(cycle, nextUtc(0, 1));
  const [[u3, v3], swath, complex] = await Promise.all([
    grab(cycle, fh, [":UGRD:300 mb:", ":VGRD:300 mb:"]),
    windSwath(cycle, fh),
    complexes(cycle, fh),
  ]);
  const [
    mu,
    us,
    vs,
    u0,
    v0,
    u8,
    v8,
    u7,
    v7,
    u5,
    v5,
    t2,
    t8,
    t7,
    d7,
    t5,
    d5,
    ps,
  ] = await grab(cycle, fh, [
    ":CAPE:255-0 mb above ground:",
    ":VUCSH:0-6000 m above ground:",
    ":VVCSH:0-6000 m above ground:",
    ":UGRD:10 m above ground:",
    ":VGRD:10 m above ground:",
    ":UGRD:850 mb:",
    ":VGRD:850 mb:",
    ":UGRD:700 mb:",
    ":VGRD:700 mb:",
    ":UGRD:500 mb:",
    ":VGRD:500 mb:",
    ":TMP:2 m above ground:",
    ":TMP:850 mb:",
    ":TMP:700 mb:",
    ":DPT:700 mb:",
    ":TMP:500 mb:",
    ":DPT:500 mb:",
    ":PRES:surface:",
  ]);
  const out = new Float32Array(mu.values.length);
  for (let i = 0; i < out.length; i++) {
    const p0 = ps.values[i] / 100;
    if (p0 < 750 || mu.values[i] < 100) {
      out[i] = p0 < 750 ? NaN : 0;
      continue;
    }
    const has8 = p0 > 875;
    // 0–6 km mean wind from the levels in between, in knots.
    const uu = [u0.values[i], u7.values[i], u5.values[i]];
    const vv = [v0.values[i], v7.values[i], v5.values[i]];
    if (has8) {
      uu.push(u8.values[i]);
      vv.push(v8.values[i]);
    }
    const mean =
      Math.hypot(
        uu.reduce((a, b) => a + b, 0) / uu.length,
        vv.reduce((a, b) => a + b, 0) / vv.length,
      ) * KT;
    const te7 = thetaE(t7.values[i], d7.values[i], 70000);
    const te5 = thetaE(t5.values[i], d5.values[i], 50000);
    const start = te5 < te7 ? 500 : 700;
    const thw = thetaW(Math.min(te5, te7));
    const lv: [number, number][] = [
      ...(start === 500 ? ([[500, t5.values[i]]] as [number, number][]) : []),
      [700, t7.values[i]],
      ...(has8 ? ([[850, t8.values[i]]] as [number, number][]) : []),
      [p0, t2.values[i]],
    ];
    let dcape = 0;
    for (let k = 0; k < lv.length - 1; k++) {
      const [pa, ea] = lv[k];
      const [pb, eb] = lv[k + 1];
      const da = ea - moistT(thw, pa);
      const db = eb - moistT(thw, pb);
      dcape += RD * ((da + db) / 2) * Math.log(pb / pa);
    }
    const sh = bulk(us.values[i], vs.values[i]) * KT;
    out[i] = Math.max(
      0,
      (Math.max(0, dcape) / 980) *
        (mu.values[i] / 2000) *
        (sh / 20) *
        (mean / 16),
    );
  }
  // Post-launch A6: DCP was built for places a storm complex already exists, so it counts in
  // full only within ~200 km of an organized line in the HRRR (a third elsewhere), and the
  // HRRR's own modeled gusts weigh it (half at 25 kt or less, full at 50 kt and up).
  const lat = toLattice({ grid: mu.grid, values: out }, 1);
  for (let i = 0; i < lat.length; i++) {
    if (!Number.isFinite(lat[i])) continue;
    const w = clamp((swath[i] * KT - 25) / 25);
    lat[i] *= (complex[i] ? 1 : 0.35) * (0.5 + 0.5 * w);
  }
  const cell = cellOf(mu.grid);
  return {
    field: { grid: LATTICE, values: lat },
    cycle,
    fh,
    detail: (la, lo) => {
      const i = cell(la, lo);
      if (i < 0) return undefined;
      // Corfidi vectors: the cloud-layer mean wind (850–300 mb) and the low-level jet (850).
      const e = (ug: number, vg: number) => earthWind(mu.grid, lo, ug, vg);
      const lv = [
        e(u8.values[i], v8.values[i]),
        e(u7.values[i], v7.values[i]),
        e(u5.values[i], v5.values[i]),
        e(u3.values[i], v3.values[i]),
      ];
      const ce = lv.reduce((a, w) => a + w[0], 0) / lv.length;
      const cn = lv.reduce((a, w) => a + w[1], 0) / lv.length;
      const de = 2 * ce - lv[0][0];
      const dn = 2 * cn - lv[0][1];
      const mph = Math.round(Math.hypot(de, dn) * 2.23694);
      const g = swath[latticeCell(la, lo)];
      return `A complex would race ${heading(de, dn)} near ${mph} mph${Number.isFinite(g) && g * KT >= 40 ? ` · HRRR gusts to ${Math.round(g * 2.23694)} mph` : ""}`;
    },
  };
}

/** Coarse 0.5° grid the 0–3 km shear is kept on for ProbTor's squall-line check. */
const SH = 0.5;
const SW = Math.round((CONUS[2] - CONUS[0]) / SH) + 1;
const SHH = Math.round((CONUS[3] - CONUS[1]) / SH) + 1;
type ShearGrid = { cycle: string; fh: number; u: number[]; v: number[] };
let shearMemo: ShearGrid | null = null;

/**
 * The HRRR's 0–3 km shear (kt, earth-relative east and north) for the current hour: the wind
 * about 3 km above the ground (interpolated in log-pressure between 850, 700 and 500 mb at 69%
 * of the surface pressure) minus the 10 m wind. Worked out once per HRRR run on a 0.5° grid and
 * kept in private Storage, so only the first ProbTor request of the hour pays for it.
 */
export async function shear03(): Promise<
  (lat: number, lon: number) => [number, number] | null
> {
  const cycle = await latestCycle("hrrr");
  if (!cycle) throw new Error("No HRRR run is available");
  if (shearMemo?.cycle !== cycle) {
    const kept = await readJson<ShearGrid | null>("tor/shear03.json", null);
    if (kept?.cycle === cycle) shearMemo = kept;
  }
  if (shearMemo?.cycle !== cycle) {
    const fh = hourFor(cycle, Date.now());
    const [u10, v10, u85, v85, u70, v70, u50, v50, ps] = await grab(cycle, fh, [
      ":UGRD:10 m above ground:",
      ":VGRD:10 m above ground:",
      ":UGRD:850 mb:",
      ":VGRD:850 mb:",
      ":UGRD:700 mb:",
      ":VGRD:700 mb:",
      ":UGRD:500 mb:",
      ":VGRD:500 mb:",
      ":PRES:surface:",
    ]);
    const at = cellOf(u10.grid);
    const u: number[] = [];
    const v: number[] = [];
    for (let j = 0; j < SHH; j++)
      for (let i = 0; i < SW; i++) {
        const lat = CONUS[3] - j * SH;
        const lon = CONUS[0] + i * SH;
        const k = at(lat, lon);
        if (k < 0 || !Number.isFinite(ps.values[k])) {
          u.push(0);
          v.push(0);
          continue;
        }
        const p3 = Math.log(0.69 * ps.values[k]);
        const [lo, hi] =
          p3 >= Math.log(70000)
            ? ([
                [85000, u85, v85],
                [70000, u70, v70],
              ] as const)
            : ([
                [70000, u70, v70],
                [50000, u50, v50],
              ] as const);
        const f = clamp((Math.log(lo[0]) - p3) / Math.log(lo[0] / hi[0]));
        const ug =
          lo[1].values[k] +
          f * (hi[1].values[k] - lo[1].values[k]) -
          u10.values[k];
        const vg =
          lo[2].values[k] +
          f * (hi[2].values[k] - lo[2].values[k]) -
          v10.values[k];
        const [e, n] = earthWind(u10.grid, lon, ug, vg);
        u.push(Math.round(e * KT));
        v.push(Math.round(n * KT));
      }
    shearMemo = { cycle, fh, u, v };
    await writeJson("tor/shear03.json", shearMemo).catch(() => undefined);
  }
  const g = shearMemo;
  return (lat, lon) => {
    const i = Math.round((lon - CONUS[0]) / SH);
    const j = Math.round((CONUS[3] - lat) / SH);
    if (i < 0 || j < 0 || i >= SW || j >= SHH) return null;
    return [g.u[j * SW + i], g.v[j * SW + i]];
  };
}

/** The 0.1° lattice cell of a lat/lon. */
function latticeCell(lat: number, lon: number) {
  const i = Math.round((lon - CONUS[0]) / 0.1);
  const j = Math.round((CONUS[3] - lat) / 0.1);
  return i < 0 || j < 0 || i >= LW || j >= LH ? -1 : j * LW + i;
}

/** The HRRR's hourly maximum 10 m wind (m/s), the most over two hours either side of `fh`. */
async function windSwath(cycle: string, fh: number) {
  const hrs = [fh - 2, fh - 1, fh, fh + 1, fh + 2].filter(
    (h) => h >= 1 && h <= 18,
  );
  const out = new Float32Array(LW * LH);
  const fields = await Promise.all(
    hrs.map((h) =>
      grab(cycle, h, [":WIND:10 m above ground:"])
        .then(([f]) => toLattice(f, 1))
        .catch(() => null),
    ),
  );
  for (const f of fields)
    if (f)
      for (let i = 0; i < out.length; i++) if (f[i] > out[i]) out[i] = f[i];
  return out;
}

/**
 * Where an organized storm complex is in the HRRR (40 dBZ areas at least 100 km across over
 * the three hours before `fh`), spread ~200 km: the places DCP's environment can act on.
 */
async function complexes(cycle: string, fh: number) {
  const hrs = [fh - 3, fh - 2, fh - 1, fh].filter((h) => h >= 1 && h <= 18);
  const mask = new Uint8Array(LW * LH);
  const fields = await Promise.all(
    hrs.map((h) =>
      grab(cycle, h, [":REFC:entire atmosphere:"])
        .then(([f]) => toLattice(f, 1))
        .catch(() => null),
    ),
  );
  const seen = new Uint8Array(LW * LH);
  for (const f of fields) {
    if (!f) continue;
    seen.fill(0);
    for (let s0 = 0; s0 < f.length; s0++) {
      if (seen[s0] || !(f[s0] >= 40)) continue;
      // Flood-fill one 40 dBZ area and measure how far it reaches.
      const stack = [s0];
      const cells: number[] = [];
      seen[s0] = 1;
      let i0 = LW,
        i1 = 0,
        j0 = LH,
        j1 = 0;
      while (stack.length) {
        const c = stack.pop()!;
        cells.push(c);
        const ci = c % LW;
        const cj = (c / LW) | 0;
        if (ci < i0) i0 = ci;
        if (ci > i1) i1 = ci;
        if (cj < j0) j0 = cj;
        if (cj > j1) j1 = cj;
        for (const n of [c - 1, c + 1, c - LW, c + LW]) {
          if (n < 0 || n >= f.length || seen[n] || !(f[n] >= 40)) continue;
          if (Math.abs((n % LW) - ci) > 1) continue;
          seen[n] = 1;
          stack.push(n);
        }
      }
      const km = Math.hypot((i1 - i0) * 9, (j1 - j0) * 11);
      if (km >= 100) for (const c of cells) mask[c] = 1;
    }
  }
  const spreadMask = spread(Float32Array.from(mask), 18);
  const out = new Uint8Array(mask.length);
  for (let i = 0; i < out.length; i++) out[i] = spreadMask[i] > 0 ? 1 : 0;
  return out;
}

/**
 * Lightning Threat: the HRRR's own lightning forecast (flashes per km² per 5 minutes), the most
 * over the next three hours. Post-launch A6: the first hour uses the lightning happening now
 * (NOAA nowCOAST strike density, last 30 minutes) carried 40 minutes along the HRRR's 700 mb
 * wind, and hours two and three are corrected by each region's running ratio of observed to
 * modeled lightning (kept in private storage).
 */
async function ltg(cycle: string): Promise<Computed> {
  const fh = hourFor(cycle, Date.now() + 3600_000);
  const now = hourFor(cycle, Date.now());
  const hours = [fh, fh + 1, fh + 2].filter((h) => h <= 18);
  const [runs, [u7, v7], [atNow], strikes, factors] = await Promise.all([
    Promise.all(hours.map((h) => grab(cycle, h, [":LTNG:entire atmosphere:"]))),
    grab(cycle, fh, [":UGRD:700 mb:", ":VGRD:700 mb:"]),
    grab(cycle, now, [":LTNG:entire atmosphere:"]),
    nationalStrikes(CONUS as [number, number, number, number], LW, LH).catch(
      () => null,
    ),
    readJson<Record<string, number>>("calib/ltg.json", {}).catch(
      () => ({}) as Record<string, number>,
    ),
  ]);
  const region = (k: number) => {
    const lon = CONUS[0] + (k % LW) * 0.1;
    const lat = CONUS[3] - Math.floor(k / LW) * 0.1;
    return `${lon < -105 ? "w" : lon < -90 ? "c" : "e"}${lat < 37 ? "s" : "n"}`;
  };
  const out = new Float32Array(LW * LH);
  runs.forEach(([r], h) => {
    const lat = toLattice(r, 1);
    for (let k = 0; k < out.length; k++) {
      const f = h === 0 ? 1 : (factors[region(k)] ?? 1);
      const v = lat[k] * f;
      if (v > out[k]) out[k] = v;
    }
  });
  if (strikes) {
    // Strike density (strikes/km²/min × 1000) to total flashes per km² per 5 minutes: ground
    // networks see roughly a third of all flashes.
    const cell = cellOf(u7.grid);
    for (let k = 0; k < strikes.length; k++) {
      const c = strikes[k];
      if (c < 0) continue;
      const v = (LT_CLASSES[c].v * 3 * 5) / 1000;
      const lon = CONUS[0] + (k % LW) * 0.1;
      const lat = CONUS[3] - Math.floor(k / LW) * 0.1;
      const g = cell(lat, lon);
      let la = lat;
      let lo = lon;
      if (g >= 0) {
        const [ue, vn] = earthWind(u7.grid, lon, u7.values[g], v7.values[g]);
        la += (vn * 2400) / 111_320;
        lo += (ue * 2400) / (111_320 * Math.cos((lat * Math.PI) / 180));
      }
      for (const [dl, dn] of [
        [0, 0],
        [lat - la, lon - lo],
      ] as const) {
        const t = latticeCell(la + dl * 0.5, lo + dn * 0.5);
        if (t >= 0 && v > out[t]) out[t] = v;
      }
    }
    // Learn each region's observed-to-modeled ratio for the later hours (slowly).
    const obs: Record<string, number> = {};
    const mod: Record<string, number> = {};
    const nowLat = toLattice(atNow, 1);
    for (let k = 0; k < strikes.length; k++) {
      const r = region(k);
      if (strikes[k] >= 0) obs[r] = (obs[r] ?? 0) + 1;
      if (nowLat[k] >= 0.05) mod[r] = (mod[r] ?? 0) + 1;
    }
    const next: Record<string, number> = { ...factors };
    for (const r of ["ws", "wn", "cs", "cn", "es", "en"]) {
      const ratio = ((obs[r] ?? 0) + 20) / ((mod[r] ?? 0) + 20);
      next[r] = clamp(
        (factors[r] ?? 1) * 0.85 + clamp(ratio, 0.5, 2) * 0.15,
        0.5,
        2,
      );
    }
    await writeJson("calib/ltg.json", next).catch(() => undefined);
  }
  return {
    field: { grid: LATTICE, values: out },
    cycle,
    fh,
    note: strikes
      ? undefined
      : "Live lightning couldn't be read, so the first hour is the model's alone.",
  };
}

/**
 * Rain-Wrap Index (0–100) where this evening's supercells could form (SCP ≥ 1): how hidden a
 * tornado may be in rain. After Rasmussen and Straka (1998), weak storm-relative wind at anvil
 * level (250–300 mb) keeps the rain falling around the updraft (heavy-precipitation storms);
 * strong anvil-level flow carries it away (low-precipitation storms). Deep moisture and a low
 * cloud base add to it. Storm motion is the HRRR's own Bunkers right mover.
 */
async function rwrap(cycle: string): Promise<Computed> {
  const fh = hourFor(cycle, nextUtc(0, 1));
  // The heights of 300, 250 and 200 mb and the 200 mb wind are only in the pressure-level
  // file; with them the storm-relative wind is read 9–11 km above the ground (Thompson).
  const prs = MODELS.hrrr
    .url(cycle.slice(0, 8), cycle.slice(8), fh)
    .replace("wrfsfcf", "wrfprsf");
  const [[z30, z25, z20, u20, v20], sfc] = await Promise.all([
    Promise.all(
      [
        ":HGT:300 mb:",
        ":HGT:250 mb:",
        ":HGT:200 mb:",
        ":UGRD:200 mb:",
        ":VGRD:200 mb:",
      ].map((m) => record(prs, m)),
    ).catch(() => [null, null, null, null, null] as const),
    grab(cycle, fh, [
      ":CAPE:255-0 mb above ground:",
      ":CIN:255-0 mb above ground:",
      ":HLCY:3000-0 m above ground:",
      ":VUCSH:0-6000 m above ground:",
      ":VVCSH:0-6000 m above ground:",
      ":USTM:0-6000 m above ground:",
      ":VSTM:0-6000 m above ground:",
      ":UGRD:250 mb:",
      ":VGRD:250 mb:",
      ":UGRD:300 mb:",
      ":VGRD:300 mb:",
      ":PWAT:entire atmosphere",
      ":HGT:level of adiabatic condensation from sfc:",
      ":HGT:surface:",
    ]),
  ]);
  const [mu, mucin, srh, us, vs, ust, vst, u25, v25, u30, v30, pw, lcl, zs] =
    sfc;
  const deep = z30 && z25 && z20 && u20 && v20;
  const out = new Float32Array(mu.values.length);
  for (let i = 0; i < out.length; i++) {
    const sh = bulk(us.values[i], vs.values[i]);
    const c = mucin.values[i];
    const scp =
      (mu.values[i] / 1000) *
      (srh.values[i] / 50) *
      (sh < 10 ? 0 : sh > 20 ? 1 : sh / 20) *
      (c > -40 ? 1 : -40 / c);
    if (!(scp >= 1)) continue;
    let sr = Math.hypot(
      (u25.values[i] + u30.values[i]) / 2 - ust.values[i],
      (v25.values[i] + v30.values[i]) / 2 - vst.values[i],
    );
    if (deep) {
      // Mean storm-relative wind at 9, 10 and 11 km above ground, linear in height between
      // 300, 250 and 200 mb (held at the end levels outside them).
      const lv = [
        [z30.values[i], u30.values[i], v30.values[i]],
        [z25.values[i], u25.values[i], v25.values[i]],
        [z20.values[i], u20.values[i], v20.values[i]],
      ];
      let sum = 0;
      for (const agl of [9000, 10000, 11000]) {
        const z = zs.values[i] + agl;
        let k = 0;
        while (k < 1 && z > lv[k + 1][0]) k++;
        const f = clamp((z - lv[k][0]) / (lv[k + 1][0] - lv[k][0]));
        sum += Math.hypot(
          lv[k][1] + f * (lv[k + 1][1] - lv[k][1]) - ust.values[i],
          lv[k][2] + f * (lv[k + 1][2] - lv[k][2]) - vst.values[i],
        );
      }
      sr = sum / 3;
    }
    const wind = clamp((28 - sr) / 10);
    const wet = clamp((pw.values[i] - 20) / 20);
    const base = clamp((1500 - (lcl.values[i] - zs.values[i])) / 1000);
    out[i] = Math.max(1, 100 * (0.6 * wind + 0.3 * wet + 0.1 * base));
  }
  return {
    field: { grid: mu.grid, values: out },
    cycle,
    fh,
    note: deep
      ? undefined
      : "The HRRR's upper levels weren't readable, so anvil-level wind is the 250–300 mb mean.",
  };
}

/** NOHRSC snow depth classes as the map service colors them, with each class's lower bound (in). */
const NSA: [number, number, number, number][] = [
  [171, 193, 191, 0.39],
  [102, 193, 196, 2],
  [99, 169, 203, 3.9],
  [80, 121, 200, 9.8],
  [60, 63, 194, 20],
  [87, 32, 195, 39],
  [125, 1, 187, 59],
  [180, 4, 177, 98],
  [169, 19, 119, 197],
  [153, 43, 80, 295],
  [139, 69, 69, 394],
];

/**
 * NOAA NOHRSC's observed snow depth (its daily National Snow Analysis, which assimilates
 * station, airborne and satellite snow reports) on the 0.1° lattice, in meters: each cell the
 * deepest class lower bound in its four 0.05° pixels. Transparent is under 0.39".
 */
export async function nohrscDepth() {
  const q = new URLSearchParams({
    bbox: CONUS.join(","),
    bboxSR: "4326",
    imageSR: "4326",
    // The service only draws the raster at 0.083° a pixel or finer.
    size: `${LW * 2},${LH * 2}`,
    layers: "show:0",
    format: "png32",
    transparent: "true",
    f: "image",
  });
  const r = await fetch(
    `https://mapservices.weather.noaa.gov/raster/rest/services/snow/NOHRSC_Snow_Analysis/MapServer/export?${q}`,
    { signal: AbortSignal.timeout(25000), next: { revalidate: 3600 } },
  );
  if (!r.ok || !r.headers.get("content-type")?.includes("png"))
    throw new Error(`NOHRSC ${r.status}`);
  const { rgba } = decodePng(Buffer.from(await r.arrayBuffer()));
  const out = new Float32Array(LW * LH);
  const W2 = LW * 2;
  for (let j = 0; j < LH * 2; j++)
    for (let i = 0; i < W2; i++) {
      const k = (j * W2 + i) * 4;
      if (rgba[k + 3] < 128) continue;
      const c = NSA.find(
        ([R, G, B]) =>
          Math.abs(rgba[k] - R) +
            Math.abs(rgba[k + 1] - G) +
            Math.abs(rgba[k + 2] - B) <
          12,
      );
      if (!c) continue;
      const q2 = (j >> 1) * LW + (i >> 1);
      out[q2] = Math.max(out[q2], c[3] * 0.0254);
    }
  return out;
}

/**
 * Li and Pomeroy's (1997) 10 m wind at which dry snow starts to blow, by air temperature (°C):
 * about 8.6 m/s at −5 °C, lowest (7 m/s) near −27 °C.
 */
export const blowThreshold = (c: number) => 9.43 + 0.18 * c + 0.0033 * c * c;

/**
 * Blizzard Composite: hours of whiteout over the next two days, by the Weather Service's
 * blizzard test (gusts of 35 mph or more with snow cutting visibility to a quarter mile).
 * The newest run gives every 2 hours to 18; the newest 48-hour run every 3 hours after
 * that. Falling snow counts where the HRRR snows with visibility under half a mile; blowing
 * snow where at least 2" of snow lies, it is −5 °C or colder (dry, loose snow) and gusts reach
 * 40 mph. Time runs out at 35 seconds; the note then says how far it counted.
 */
async function blizz(cycle: string): Promise<Computed> {
  const start = Date.now();
  const t0 = cycleTime(cycle);
  const long = await longRun(cycle);
  const steps: { c: string; fh: number; at: number; dur: number }[] = [];
  for (let fh = 1; fh <= 17; fh += 2)
    steps.push({ c: cycle, fh, at: fh, dur: 2 });
  if (long) {
    const off = (t0 - cycleTime(long)) / 3600_000;
    for (let at = 20; at + off <= 48; at += 3)
      steps.push({ c: long, fh: at + off, at, dur: 3 });
  }
  const [[snodNear], obs, past] = await Promise.all([
    grab(cycle, 1, [":SNOD:surface:"]),
    nohrscDepth().catch(() => null),
    // The last day of HRRR analyses, for how old and how crusted the snow on the ground is.
    Promise.all(
      [24, 18, 12, 6].map((h) =>
        grab(ymdh(t0 - h * 3600_000), 0, [
          ":TMP:2 m above ground:",
          ":CSNOW:surface:",
        ]).catch(() => null),
      ),
    ),
  ]);
  const n = snodNear.values.length;
  const hours = new Float32Array(n);
  const first = new Float32Array(n).fill(NaN);
  const last = new Float32Array(n);
  // The longest unbroken stretch, for the Weather Service's three hour test (pick B1).
  const run = new Float32Array(n);
  const best = new Float32Array(n);
  const model0 = snodNear.values;
  // Snow on the ground starts from NOHRSC's observed depth where it has one; the model adds
  // what it snows after that.
  const ground = new Float32Array(model0);
  if (obs) {
    const loc = locator(snodNear.grid);
    const [w, h] = gridSize(snodNear.grid);
    ground.fill(NaN);
    for (let j = 0; j < LH; j++)
      for (let i = 0; i < LW; i++) {
        const [fi, fj] = loc(CONUS[3] - j * 0.1, CONUS[0] + i * 0.1);
        const x = Math.round(fi);
        const y = Math.round(fj);
        for (let b = Math.max(0, y - 2); b <= Math.min(h - 1, y + 2); b++)
          for (let a = Math.max(0, x - 2); a <= Math.min(w - 1, x + 2); a++) {
            const k = b * w + a;
            ground[k] = Math.max(
              Number.isFinite(ground[k]) ? ground[k] : 0,
              obs[j * LW + i],
            );
          }
      }
    for (let i = 0; i < n; i++)
      if (!Number.isFinite(ground[i])) ground[i] = model0[i];
  }
  // Snow state (Li and Pomeroy): 0 aged dry, 1 fresh (snowed in the last day), 2 crusted
  // (above +0.5 °C since it last snowed: thawed and refrozen, it doesn't drift).
  const state = new Uint8Array(n);
  for (const f of past) {
    if (!f) continue;
    const [t2, cs] = f;
    for (let i = 0; i < n; i++) {
      if (t2.values[i] > 273.65) state[i] = 2;
      if (cs.values[i] >= 0.5) state[i] = 1;
    }
  }
  let snod = model0;
  let through = 0;
  // On Vercel a request has 60 seconds; on GitHub Actions (post-launch cost guard) it runs whole.
  const LIMIT = process.env.VERCEL ? 35_000 : 600_000;
  for (let k = 0; k < steps.length; k += 3) {
    if (Date.now() - start > LIMIT) break;
    const batch = steps.slice(k, k + 3);
    const got = await Promise.all(
      batch.map((st) =>
        grab(st.c, st.fh, [
          ":GUST:surface:",
          ":VIS:surface:",
          ":CSNOW:surface:",
          ":TMP:2 m above ground:",
          ":UGRD:10 m above ground:",
          ":VGRD:10 m above ground:",
          ...(st.c === long && st.at === 20 ? [":SNOD:surface:"] : []),
        ]),
      ),
    );
    batch.forEach((st, b) => {
      const [g, v, cs, t2, u10, v10, sd] = got[b];
      if (sd) snod = sd.values;
      for (let i = 0; i < n; i++) {
        if (cs.values[i] >= 0.5) state[i] = 1;
        else if (t2.values[i] > 273.65) state[i] = 2;
        const mph = g.values[i] * 2.237;
        // All three together (owner's pick B1): 35 mph gusts, a quarter mile or less, and
        // loose snow, either falling or fresh (snowed within the last day). Blowing snow cuts
        // visibility to a quarter mile at about 1.5 times the wind that starts it moving;
        // aged and crusted snow are left out.
        const falling = cs.values[i] >= 0.5 && v.values[i] <= 402;
        const depth = ground[i] + Math.max(0, snod[i] - model0[i]);
        const wind = Math.hypot(u10.values[i], v10.values[i]);
        const ut = blowThreshold(t2.values[i] - 273.15);
        const blowing =
          depth >= 0.05 &&
          state[i] === 1 &&
          t2.values[i] <= 273.15 &&
          wind >= 1.5 * ut;
        if (mph < 35 || (!falling && !blowing)) {
          run[i] = 0;
          continue;
        }
        run[i] += st.dur;
        if (run[i] > best[i]) best[i] = run[i];
        hours[i] += st.dur;
        if (!(first[i] <= st.at)) first[i] = st.at - st.dur / 2;
        last[i] = st.at + st.dur / 2;
      }
      through = st.at + st.dur / 2;
    });
  }
  const loc = locator(snodNear.grid);
  const [w] = gridSize(snodNear.grid);
  const cell = (lat: number, lon: number) => {
    const [fi, fj] = loc(lat, lon);
    return Math.round(fj) * w + Math.round(fi);
  };
  return {
    field: { grid: snodNear.grid, values: hours },
    cycle,
    fh: 1,
    note:
      [
        through < 47
          ? `Counted through the next ${Math.round(through)} hours.`
          : "",
        obs
          ? ""
          : "NOHRSC's snow analysis wasn't readable, so snow on the ground is the model's.",
      ]
        .filter(Boolean)
        .join(" ") || undefined,
    flags: (spots) =>
      spots
        .filter((x) => x.value >= 3)
        .flatMap((x) => {
          const i = cell(x.lat, x.lon);
          if (!Number.isFinite(first[i]) || best[i] < 3) return [];
          const at = t0 + first[i] * 3600_000;
          return [
            {
              key: `${new Date(at).toISOString().slice(0, 10)}:${x.lat.toFixed(1)},${x.lon.toFixed(1)}`,
              at,
              lat: x.lat,
              lon: x.lon,
              label: `${x.place} (${x.value} h)`,
              window_min: Math.min(
                720,
                Math.round((last[i] - first[i] + 3) * 60),
              ),
              radius_km: 40,
            },
          ];
        }),
    confirm: nbmAgrees,
  };
}

/**
 * The National Blend of Models' bias corrected gusts and visibility for a blizzard flag's
 * window (owner's pick B2): a flag is kept only where the Blend also brings 30 mph gusts
 * with a mile or less at some hour of it. If the Blend can't be read the flags stand.
 */
async function nbmAgrees(flags: Flag[]): Promise<Flag[]> {
  const H = 3600_000;
  const pad = (x: number) => String(x).padStart(2, "0");
  let run = Math.floor(Date.now() / H) * H - 2 * H;
  const url = (r: number, fh: number) => {
    const d = new Date(r);
    const ymd = `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
    const hh = pad(d.getUTCHours());
    return `https://noaa-nbm-grib2-pds.s3.amazonaws.com/blend.${ymd}/${hh}/core/blend.t${hh}z.core.f${String(fh).padStart(3, "0")}.co.grib2`;
  };
  const hoursOf = (f: Flag, r: number) => {
    const out = new Set<number>();
    for (let t = f.at; t <= f.at + f.window_min * 60_000; t += 3 * H) {
      const fh = Math.round((t - r) / H);
      if (fh >= 1 && fh <= 36) out.add(fh);
    }
    return [...out];
  };
  const fields = new Map<number, [Field, Field]>();
  const read = async (r: number, fh: number) => {
    const [g, v] = await Promise.all([
      record(url(r, fh), ":GUST:10 m above ground:"),
      record(url(r, fh), ":VIS:surface:"),
    ]);
    fields.set(fh, [g, v]);
  };
  // The newest run with its files out (they appear about an hour after the run starts).
  const want = [...new Set(flags.flatMap((f) => hoursOf(f, run)))];
  if (!want.length) return flags;
  try {
    await read(run, want[0]);
  } catch {
    run -= H;
    try {
      await read(run, want[0]);
    } catch {
      return flags;
    }
  }
  fields.clear();
  await Promise.all(
    [...new Set(flags.flatMap((f) => hoursOf(f, run)))].map((fh) =>
      read(run, fh).catch(() => {}),
    ),
  );
  if (!fields.size) return flags;
  return flags.filter((f) =>
    hoursOf(f, run).some((fh) => {
      const got = fields.get(fh);
      if (!got) return false;
      const [g, v] = got;
      const cell = cellOf(g.grid);
      const ok = (lat: number, lon: number) => {
        const i = cell(lat, lon);
        return i >= 0 && g.values[i] * 2.237 >= 30 && v.values[i] <= 1609;
      };
      // The flag's point and a ring around it at half its radius.
      const r = f.radius_km / 2 / 111;
      return [
        [0, 0],
        [r, 0],
        [-r, 0],
        [0, r],
        [0, -r],
      ].some(([a, b]) =>
        ok(f.lat + a, f.lon + b / Math.cos((f.lat * Math.PI) / 180)),
      );
    }),
  );
}

export const LW = Math.round((CONUS[2] - CONUS[0]) / 0.1) + 1;
export const LH = Math.round((CONUS[3] - CONUS[1]) / 0.1) + 1;
/** The 0.1° CONUS lattice as a grid, north row first. */
export const LATTICE: LatLonGrid = {
  kind: "latlon",
  ni: LW,
  nj: LH,
  lat1: CONUS[3],
  lon1: CONUS[0],
  di: 0.1,
  dj: 0.1,
  southward: true,
};

/** A native field on the lattice, each cell the most of the native points within `r`. */
export function toLattice(f: Field, r = 2) {
  const loc = locator(f.grid);
  const [w, h] = gridSize(f.grid);
  const out = new Float32Array(LW * LH);
  for (let j = 0; j < LH; j++)
    for (let i = 0; i < LW; i++) {
      const [fi, fj] = loc(CONUS[3] - j * 0.1, CONUS[0] + i * 0.1);
      const x = Math.round(fi);
      const y = Math.round(fj);
      let m = -Infinity;
      for (let b = Math.max(0, y - r); b <= Math.min(h - 1, y + r); b++)
        for (let a = Math.max(0, x - r); a <= Math.min(w - 1, x + r); a++) {
          const v = f.values[b * w + a];
          if (v > m) m = v;
        }
      out[j * LW + i] = m;
    }
  return out;
}

/** The lattice field's maximum (or minimum) within `r` cells, separably. */
function spread(v: Float32Array, r: number, min = false) {
  const pick = min ? Math.min : Math.max;
  const tmp = new Float32Array(v.length);
  const out = new Float32Array(v.length);
  for (let j = 0; j < LH; j++)
    for (let i = 0; i < LW; i++) {
      let m = v[j * LW + i];
      for (let a = Math.max(0, i - r); a <= Math.min(LW - 1, i + r); a++)
        m = pick(m, v[j * LW + a]);
      tmp[j * LW + i] = m;
    }
  for (let j = 0; j < LH; j++)
    for (let i = 0; i < LW; i++) {
      let m = tmp[j * LW + i];
      for (let b = Math.max(0, j - r); b <= Math.min(LH - 1, j + r); b++)
        m = pick(m, tmp[b * LW + i]);
      out[j * LW + i] = m;
    }
  return out;
}

const ymdh = (t: number) =>
  new Date(t).toISOString().slice(0, 13).replace(/[-T]/g, "");

/**
 * The RRFS ensemble's (REFS, 14 members) chance of new storms by hour for First Storms: its
 * neighborhood chance of a 40 dBZ echo, less the most it had within 25 miles the hour before
 * (storms already there or moving in), added up over the six hours as independent tries.
 */
async function refsNew(base: number, R: number) {
  const cycle = await latestCycle("refs");
  if (!cycle) return null;
  const t = cycleTime(cycle);
  const fhs = Array.from({ length: 7 }, (_, h) =>
    Math.round((base + h * 3600_000 - t) / 3600_000),
  );
  if (fhs[0] < 1 || fhs[6] > 48) return null;
  const read = (fh: number) =>
    record(
      MODELS.refs.url(cycle.slice(0, 8), cycle.slice(8), fh, "prob"),
      ":REFC:entire atmosphere",
      "prob >40",
    ).then((f) => toLattice(f, 1));
  const p = await Promise.all(fhs.map((fh) => read(fh).catch(() => null)));
  if (p.some((f) => !f)) return null;
  const n = LW * LH;
  const none = new Float32Array(n).fill(1);
  const when = new Float32Array(n).fill(Infinity);
  for (let h = 1; h < 7; h++) {
    const before = spread(p[h - 1]!, R);
    for (let i = 0; i < n; i++) {
      const fresh = clamp((p[h]![i] - before[i]) / 100);
      none[i] *= 1 - fresh;
      if (fresh >= 0.1 && when[i] === Infinity) when[i] = h;
    }
  }
  const chance = new Float32Array(n);
  for (let i = 0; i < n; i++) chance[i] = 1 - none[i];
  return { chance, when, cycle };
}

/** GOES IR (band 14) at 0.05°, twice the lattice: the stored byte per pixel (higher is warmer,
 * ~0.6 K a step, 163 K at 0), 255 where there is no data. From nowCOAST's GOES mosaic. */
async function irPixels(time: string) {
  const q = new URLSearchParams({
    service: "WMS",
    version: "1.3.0",
    request: "GetMap",
    layers: "goes_longwave_imagery",
    styles: "goes-lir",
    crs: "CRS:84",
    bbox: CONUS.join(","),
    width: String(LW * 2),
    height: String(LH * 2),
    format: "image/png",
    time,
  });
  const r = await fetch(
    `https://nowcoast.noaa.gov/geoserver/satellite/ows?${q}`,
    {
      signal: AbortSignal.timeout(20000),
      next: { revalidate: 3600 },
    },
  );
  if (!r.ok || !r.headers.get("content-type")?.includes("png"))
    throw new Error(`GOES ${r.status}`);
  const { rgba } = decodePng(Buffer.from(await r.arrayBuffer()));
  // The style is a white-to-black ramp over the stored byte: white (0) is the coldest top.
  const px = new Uint8Array(LW * LH * 4).fill(255);
  for (let k = 0; k < px.length; k++)
    if (rgba[k * 4 + 3] >= 128) px[k] = Math.min(254, rgba[k * 4]);
  return px;
}

/** IR brightness temperature (K) of a stored byte. */
export const irKelvin = (b: number) => 163 + 0.655 * b;

/** Lattice-sized IR frame: each lattice cell's coldest of its four pixels (NaN with no data). */
async function irFrame(time: string) {
  const px = await irPixels(time);
  const out = new Float32Array(LW * LH).fill(NaN);
  const W2 = LW * 2;
  for (let j = 0; j < LH * 2; j++)
    for (let i = 0; i < W2; i++) {
      const v = px[j * W2 + i];
      if (v === 255) continue;
      const q2 = (j >> 1) * LW + (i >> 1);
      if (!(out[q2] <= v)) out[q2] = v;
    }
  return out;
}

/** The newest GOES IR frame times on nowCOAST (ISO, oldest first). */
async function irTimes() {
  const caps = await fetch(
    "https://nowcoast.noaa.gov/geoserver/satellite/ows?service=WMS&version=1.3.0&request=GetCapabilities",
    { signal: AbortSignal.timeout(20000), cache: "no-store" },
  ).then((r) => (r.ok ? r.text() : ""));
  const i = caps.indexOf("<Name>goes_longwave_imagery</Name>");
  const dim =
    i < 0 ? null : /<Dimension name="time"[^>]*>([^<]+)</.exec(caps.slice(i));
  return dim?.[1].split(",").map((x) => x.trim()) ?? [];
}

/**
 * Tonight's clouds as GOES sees them (Sunset's satellite upgrade): for each lattice cell, the
 * share of its four pixels with high tops (colder than 245 K), mid tops (245–265 K) and warmer
 * pixels, and those warmer pixels' mean temperature, to tell low cloud from clear ground
 * against the model's surface temperature.
 */
async function satClouds() {
  const now = (await irTimes()).at(-1);
  if (!now || Date.now() - Date.parse(now) > 40 * 60_000) return null;
  const px = await irPixels(now);
  const n = LW * LH;
  const high = new Uint8Array(n);
  const mid = new Uint8Array(n);
  const warm = new Uint8Array(n);
  const warmK = new Float32Array(n);
  const W2 = LW * 2;
  for (let j = 0; j < LH * 2; j++)
    for (let i = 0; i < W2; i++) {
      const v = px[j * W2 + i];
      if (v === 255) continue;
      const q = (j >> 1) * LW + (i >> 1);
      const k = irKelvin(v);
      if (k < 245) high[q]++;
      else if (k < 265) mid[q]++;
      else {
        warm[q]++;
        warmK[q] += k;
      }
    }
  for (let q = 0; q < n; q++) if (warm[q]) warmK[q] /= warm[q];
  return { high, mid, warm, warmK, at: Date.parse(now) };
}

/**
 * Towers growing on GOES now (First Storms' first hour): cloud tops 6 K or more colder than
 * any top within about 20 km 15 minutes earlier (so drifting cloud doesn't count), between
 * about 230 and 275 K (growing cumulus, not old anvils or
 * clear ground). Returns 0, 1 (cooling) or 2 (cooling 12 K+) per lattice cell.
 */
async function coolingTops() {
  const times = await irTimes();
  const now = times.at(-1);
  if (!now) return null;
  const then = [...times]
    .reverse()
    .find((x) => Date.parse(x) <= Date.parse(now) - 14 * 60_000);
  if (!then || Date.now() - Date.parse(now) > 40 * 60_000) return null;
  const [a, b] = await Promise.all([irFrame(then), irFrame(now)]);
  // Against the coldest top within ~20 km 15 minutes ago, so clouds drifting in don't count.
  for (let k = 0; k < a.length; k++) if (!(a[k] >= 0)) a[k] = 255;
  const before = spread(a, 2, true);
  const out = new Uint8Array(LW * LH);
  for (let k = 0; k < out.length; k++) {
    const d = before[k] - b[k];
    if (!(b[k] >= 95 && b[k] <= 168) || !(d >= 10)) continue;
    out[k] = d >= 20 ? 2 : 1;
  }
  return { cells: out, at: Date.parse(now) };
}

type Calib = { day: string; f: number[] };
/** First Storms' calibration bins (35–50%, 50–65%, 65%+). */
const FIRST_BINS = [35, 50, 65, 101];

/** Which calibration bin a value falls in (-1 below the first). */
export const binOf = (bins: number[], p: number) =>
  bins.findIndex((lo, k) => p >= lo && p < bins[k + 1]);

/**
 * How an engine's flagged values (the "(NN%)" or "(NN)" at the end of each flag's label)
 * have verified over the last 60 days, as a factor per bin: the observed share over the
 * forecast, pulled toward 1 until a bin has enough flags (shrinkage over 30) and kept within
 * 0.6–1.4. Worked out once a day and kept in private Storage (`calib/<engine>.json`).
 */
export async function calibBins(engine: string, bins: number[]) {
  const day = new Date().toISOString().slice(0, 10);
  const path = `calib/${engine}.json`;
  const kept = await readJson<Calib | null>(path, null);
  if (kept?.day === day && kept.f.length === bins.length - 1) return kept.f;
  const { data } = await supabaseAdmin()
    .from("engine_checks")
    .select("label, hit")
    .eq("engine", engine)
    .not("hit", "is", null)
    .gt("at", new Date(Date.now() - 60 * 86400_000).toISOString())
    .limit(5000);
  const sums = bins.slice(0, -1).map(() => ({ n: 0, hit: 0, p: 0 }));
  for (const r of data ?? []) {
    const p = Number(/\((\d+)%?\)\s*$/.exec(r.label ?? "")?.[1]);
    const b = binOf(bins, p);
    if (b < 0 || b >= sums.length) continue;
    sums[b].n++;
    sums[b].p += p / 100;
    if (r.hit) sums[b].hit++;
  }
  const f = sums.map(({ n, hit, p }) => {
    if (!n) return 1;
    const raw = (hit + 0.5) / (n + 1) / (p / n);
    return (
      Math.round(clamp(1 + (raw - 1) * (n / (n + 30)), 0.6, 1.4) * 100) / 100
    );
  });
  await writeJson(path, { day, f }).catch(() => undefined);
  return f;
}

/**
 * First Storms: the chance new storms start within about 25 miles over the next 6 hours,
 * from the last four HRRR runs together (a time-lagged ensemble). In each run a new storm is
 * a 35 dBZ echo with none within 25 miles the hour before; the chance is the share of runs
 * that start one nearby, weighed by whether the newest run has the cap weakening and the
 * surface winds converging, and only where there is instability to use (MUCAPE ≥ 100).
 */
async function first(cycle: string): Promise<Computed> {
  const t0 = cycleTime(cycle);
  const base = Math.floor(Date.now() / 3600_000) * 3600_000;
  const R = 4;
  const n = LW * LH;
  const votes = new Float32Array(n);
  const whenSum = new Float32Array(n);
  const whenN = new Float32Array(n);
  // Each of the newest three runs' start hours, for the agreement test on flags (pick F1).
  const recent: Float32Array[] = [];
  let runs = 0;
  for (let k = 0; k < 4; k++) {
    const c = ymdh(t0 - k * 3600_000);
    const hrs = Array.from({ length: 7 }, (_, h) =>
      Math.round((base + h * 3600_000 - cycleTime(c)) / 3600_000),
    );
    if (hrs.some((fh) => fh < 0 || fh > 18)) continue;
    const refl = await Promise.all(
      hrs.map((fh) =>
        grab(c, fh, [":REFC:entire atmosphere:"])
          .then(([f]) => toLattice(f))
          .catch(() => null),
      ),
    );
    if (refl.some((f) => !f)) continue;
    runs++;
    const when = new Float32Array(n).fill(Infinity);
    let near = spread(refl[0]!, R);
    for (let h = 1; h < 7; h++) {
      const f = refl[h]!;
      for (let i = 0; i < n; i++)
        if (f[i] >= 35 && near[i] < 35 && when[i] === Infinity) when[i] = h;
      near = spread(f, R);
    }
    const soon = spread(when, R, true);
    if (k < 3) recent.push(soon);
    for (let i = 0; i < n; i++)
      if (soon[i] < Infinity) {
        votes[i]++;
        whenSum[i] += soon[i];
        whenN[i]++;
      }
  }
  if (!runs) throw new Error("No HRRR runs cover the next 6 hours");
  // More members (post-launch A6): the RRFS ensemble's 14, the satellite's first hour, and
  // the calibration from how flagged chances verified.
  const [refs, sat, calib, storms] = await Promise.all([
    refsNew(base, R).catch(() => null),
    coolingTops().catch(() => null),
    calibBins("first", FIRST_BINS).catch(() => [1, 1, 1]),
    import("./probsevere")
      .then(async (m) => {
        const name = (await m.fileNames()).at(-1);
        return name ? m.cells(await m.file(name)) : [];
      })
      .catch(() => []),
  ]);
  // Satellite towers count only away from storms radar already has (40 km).
  const taken = new Uint8Array(n);
  for (const c of storms) {
    const q = latticeCell(c.lat, c.lon);
    if (q < 0) continue;
    const ci = q % LW;
    const cj = (q - ci) / LW;
    for (let b = Math.max(0, cj - 4); b <= Math.min(LH - 1, cj + 4); b++)
      for (let a = Math.max(0, ci - 5); a <= Math.min(LW - 1, ci + 5); a++)
        taken[b * LW + a] = 1;
  }
  const tower = new Float32Array(n);
  if (sat)
    for (let i = 0; i < n; i++)
      if (sat.cells[i] && !taken[i]) tower[i] = sat.cells[i];
  const towers = spread(tower, 2);
  const members = runs + (refs ? 14 : 0);
  const fh = hourFor(cycle, base + 3 * 3600_000);
  const [[cape, u10, v10, land], [cinNow], [cinLater]] = await Promise.all([
    grab(cycle, fh, [
      ":CAPE:255-0 mb above ground:",
      ":UGRD:10 m above ground:",
      ":VGRD:10 m above ground:",
      ":LAND:surface:",
    ]),
    grab(cycle, hourFor(cycle, base + 3600_000), [
      ":CIN:90-0 mb above ground:",
    ]),
    grab(cycle, hourFor(cycle, base + 4 * 3600_000), [
      ":CIN:90-0 mb above ground:",
    ]),
  ]);
  const g = cape.grid;
  const [w, h] = gridSize(g);
  const dx = g.kind === "lambert" ? g.dx : 3000;
  const div = new Float32Array(w * h);
  for (let j = 1; j < h - 1; j++)
    for (let i = 1; i < w - 1; i++) {
      const k = j * w + i;
      div[k] =
        (u10.values[k + 1] - u10.values[k - 1]) / (2 * dx) +
        (v10.values[k + w] - v10.values[k - w]) / (2 * dx);
    }
  const conv = smooth(div, w, h, 6);
  const loc = locator(g);
  const prob = new Float32Array(n);
  const time = new Float32Array(n);
  const factors = new Uint8Array(n);
  for (let j = 0; j < LH; j++)
    for (let i = 0; i < LW; i++) {
      const q = j * LW + i;
      if (!votes[q] && !(refs && refs.chance[q] >= 0.05) && !towers[q])
        continue;
      const [fi, fj] = loc(CONUS[3] - j * 0.1, CONUS[0] + i * 0.1);
      const x = Math.round(fi);
      const y = Math.round(fj);
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const k = y * w + x;
      // Over land only: storms over open water start daily and matter to no one chasing.
      if (!(cape.values[k] >= 100) || land.values[k] < 0.5) continue;
      const weaker = cinLater.values[k] - cinNow.values[k] >= 10;
      const none = cinLater.values[k] > -25;
      const cap = weaker || none;
      const meet = conv[k] < -1e-5;
      factors[q] =
        (weaker ? 1 : 0) + (meet ? 2 : 0) + (!weaker && none ? 4 : 0);
      const share = (votes[q] + (refs ? 14 * refs.chance[q] : 0)) / members;
      let p =
        100 * share * (0.75 + 0.125 * (cap ? 1 : 0) + 0.125 * (meet ? 1 : 0));
      // A tower already growing makes the first hour near-certain where it is.
      if (towers[q]) {
        p = Math.max(p, towers[q] >= 2 ? 80 : 60);
        factors[q] |= 8;
      }
      prob[q] = p;
      let wSum = whenSum[q];
      let wN = whenN[q];
      if (refs && refs.when[q] < Infinity) {
        wSum += refs.when[q] * 2;
        wN += 2;
      }
      if (towers[q]) {
        wSum += 0.5 * 4;
        wN += 4;
      }
      whenSum[q] = wSum;
      whenN[q] = wN;
      // Earlier is higher, so the nested timing areas put the soonest on top.
      if (prob[q] >= 15 && wN) time[q] = 7 - wSum / wN;
    }
  // Neighborhood odds, smoothed over about 40 km the way SPC's guidance is, then calibrated.
  const smoothed = smooth(smooth(prob, LW, LH, 2), LW, LH, 2);
  for (let q = 0; q < n; q++) {
    const p = Math.max(smoothed[q], towers[q] ? prob[q] * 0.9 : 0);
    const b = binOf(FIRST_BINS, p);
    prob[q] = clamp(p * (calib[Math.max(0, b)] ?? 1), 0, 100);
  }
  const at = (lat: number, lon: number) => {
    const i = Math.round((lon - CONUS[0]) / 0.1);
    const j = Math.round((CONUS[3] - lat) / 0.1);
    return i >= 0 && j >= 0 && i < LW && j < LH ? j * LW + i : -1;
  };
  return {
    field: { grid: LATTICE, values: prob },
    cycle,
    fh,
    alt: { field: { grid: LATTICE, values: time }, levels: [1, 3, 5] },
    nearMiles: 40,
    note:
      [
        runs < 4 ? `${runs} of the last 4 HRRR runs reach 6 hours ahead.` : "",
        refs ? "" : "The RRFS ensemble isn't in yet, so this is HRRR only.",
        sat
          ? ""
          : "Satellite isn't answering, so the first hour is model only.",
      ]
        .filter(Boolean)
        .join(" ") || undefined,
    detail: (lat, lon) => {
      const q = at(lat, lon);
      if (q < 0 || !whenN[q]) return undefined;
      const why = [
        factors[q] & 1 ? "cap weakening" : "",
        factors[q] & 4 ? "little or no cap" : "",
        factors[q] & 2 ? "winds converging" : "",
        factors[q] & 8 ? "towers growing on satellite" : "",
      ].filter(Boolean);
      const ens = refs ? ` + RRFS ${Math.round(refs.chance[q] * 100)}%` : "";
      return `${votes[q]} of ${runs} HRRR runs${ens}${why.length ? ` · ${why.join(", ")}` : ""}`;
    },
    when: (lat, lon) => {
      const q = at(lat, lon);
      return q < 0 || !whenN[q]
        ? undefined
        : base + Math.round(whenSum[q] / whenN[q]) * 3600_000;
    },
    // Owner's pick F1: a flag only where at least two of the last three HRRR runs start
    // storms there within two hours of each other, and its window is their agreed time
    // with 90 minutes either side instead of the whole six hours.
    flags: (spots) =>
      spots
        .filter((x) => x.value >= 35)
        .flatMap((x) => {
          const q = at(x.lat, x.lon);
          if (q < 0) return [];
          const hrs = recent.map((r) => r[q]).filter((h) => h < Infinity);
          if (hrs.length < 2) return [];
          hrs.sort((a, b) => a - b);
          // The closest pair (or trio) of runs that agree.
          let pair: number[] | null = null;
          for (let i = 0; i + 1 < hrs.length; i++)
            if (hrs[i + 1] - hrs[i] <= 2) {
              pair =
                i + 2 < hrs.length && hrs[i + 2] - hrs[i] <= 2
                  ? hrs.slice(i, i + 3)
                  : hrs.slice(i, i + 2);
              break;
            }
          if (!pair) return [];
          const mid = pair.reduce((a, b) => a + b, 0) / pair.length;
          return [
            {
              key: `${cycle}:${x.lat.toFixed(1)},${x.lon.toFixed(1)}`,
              at: base + Math.max(0, mid - 1.5) * 3600_000,
              lat: x.lat,
              lon: x.lon,
              label: `${x.place} (${Math.round(x.value)}%, ${pair.length} of 3 runs)`,
              window_min: 180,
              radius_km: 40,
            },
          ];
        }),
  };
}

/** An engine's factor weights tuned from members' reports (lib/engines/tune.ts), or none. */
export async function tuned(id: string): Promise<Weights> {
  const { data } = await supabaseAdmin()
    .from("app_config")
    .select("value")
    .eq("key", "engine_weights")
    .maybeSingle();
  return ((data?.value ?? {}) as Record<string, Weights>)[id] ?? {};
}

const GLOW_FIELDS = [
  ":LCDC:low cloud layer:",
  ":MCDC:middle cloud layer:",
  ":HCDC:high cloud layer:",
  ":AOTK:entire atmosphere",
  ":TMP:2 m above ground:",
  ":DPT:2 m above ground:",
  ":COLMD:entire atmosphere",
];
const PATH_KM = [60, 120, 200, 300, 400];

/** A point `km` away on a compass bearing (flat-earth, fine at these distances). */
const toward = (lat: number, lon: number, az: number, km: number) => {
  const r = (az * Math.PI) / 180;
  return [
    lat + (km * Math.cos(r)) / 111.32,
    lon + (km * Math.sin(r)) / (111.32 * Math.cos((lat * Math.PI) / 180)),
  ];
};

/** The run (newest, or the newest 48-hour one) and hour that cover a valid time, or null. */
async function runFor(cycle: string, at: number, long?: string | null) {
  const fh = Math.round((at - cycleTime(cycle)) / 3600_000);
  if (fh >= 0 && fh <= 18) return { run: cycle, fh };
  if (!long) return null;
  const lf = Math.round((at - cycleTime(long)) / 3600_000);
  return lf >= 0 && lf <= 48 ? { run: long, fh: lf } : null;
}

/** The glow inputs at one place and time, from the HRRR (members' sunset ratings). */
export async function glowAt(lat: number, lon: number, at: number) {
  const cycle = await latestCycle("hrrr");
  if (!cycle) return null;
  const r = await runFor(cycle, at, await longRun(cycle));
  if (!r) return null;
  const [f, [pr]] = await Promise.all([
    grab(r.run, r.fh, GLOW_FIELDS),
    r.fh >= 2
      ? grab(r.run, r.fh - 2, [":PRATE:surface:"])
      : Promise.resolve([null]),
  ]);
  const loc = locator(f[0].grid);
  const [w, h] = gridSize(f[0].grid);
  const idx = (la: number, lo: number) => {
    const [fi, fj] = loc(la, lo);
    const x = Math.round(fi);
    const y = Math.round(fj);
    return x < 0 || y < 0 || x >= w || y >= h ? -1 : y * w + x;
  };
  const az = sunPosition(new Date(at), lat, lon).azimuth;
  return glowInputs(f, pr, idx, lat, lon, az);
}

type Sat = NonNullable<Awaited<ReturnType<typeof satClouds>>>;

function glowInputs(
  f: Field[],
  pr: Field | null,
  idx: (lat: number, lon: number) => number,
  lat: number,
  lon: number,
  az: number,
  sat?: { s: Sat; w: number },
): GlowInputs | null {
  const [low, mid, high, aot, t2, d2, colmd] = f;
  const k = idx(lat, lon);
  if (k < 0) return null;
  // HRRR-Smoke's column smoke (kg/m²) as an optical depth (about 4.5 m² per gram at 550 nm).
  const smoke = (q: number) =>
    colmd && Number.isFinite(colmd.values[q])
      ? colmd.values[q] * 4500
      : aot.values[q];
  // Layer cover (%) from the model, leaning toward what GOES sees now as sunset nears.
  const layers = (la: number, lo: number, q: number) => {
    const m = { low: low.values[q], mid: mid.values[q], high: high.values[q] };
    if (!sat || sat.w <= 0) return m;
    const c = latticeCell(la, lo);
    const tot = c < 0 ? 0 : sat.s.high[c] + sat.s.mid[c] + sat.s.warm[c];
    if (!tot) return m;
    const lowPx =
      sat.s.warm[c] && sat.s.warmK[c] < t2.values[q] - 8 ? sat.s.warm[c] : 0;
    const o = {
      low: (100 * lowPx) / tot,
      mid: (100 * sat.s.mid[c]) / tot,
      high: (100 * sat.s.high[c]) / tot,
    };
    const w = sat.w;
    return {
      low: (1 - w) * m.low + w * o.low,
      mid: (1 - w) * m.mid + w * o.mid,
      high: (1 - w) * m.high + w * o.high,
    };
  };
  const here = layers(lat, lon, k);
  const smokes = [smoke(k)];
  const path = PATH_KM.flatMap((km) => {
    const [la, lo] = toward(lat, lon, az, km);
    const q = idx(la, lo);
    if (q < 0) return [];
    smokes.push(smoke(q));
    const l = layers(la, lo, q);
    return [Math.max(l.low, l.mid)];
  });
  return {
    low: here.low,
    mid: here.mid,
    high: here.high,
    path,
    // Smoke over you and toward the sun both color the light.
    aot: smokes.reduce((a, b) => a + b, 0) / smokes.length,
    rh: (100 * es(d2.values[k] - 273.15)) / es(t2.values[k] - 273.15),
    rained: (pr?.values[k] ?? 0) * 3600 > 0.1,
  };
}

/**
 * Sunset (and Sunrise) Quality: at each place's own next sunset, the HRRR's clouds overhead
 * and along the line toward the sun, smoke and humidity, scored by lib/engines/outdoor.ts.
 * Places are grouped by the hour of their sunset; each hour's fields are read once.
 */
async function glowMap(
  cycle: string,
  kind: "sunset" | "sunrise",
  w: Weights,
  long: string | null,
  deadline: number,
) {
  const now = Date.now() - 20 * 60_000;
  // Each 1° cell's event time and the sun's bearing then.
  const CW = 61;
  const CH = 28;
  const ev = new Float64Array(CW * CH).fill(NaN);
  const az = new Float32Array(CW * CH);
  for (let j = 0; j < CH; j++)
    for (let i = 0; i < CW; i++) {
      const lat = CONUS[1] + j;
      const lon = CONUS[0] + i;
      const t = nextSunEvent(kind, lat, lon, new Date(now));
      if (!t) continue;
      ev[j * CW + i] = t.getTime();
      az[j * CW + i] = sunPosition(t, lat, lon).azimuth;
    }
  const cellOf = (lat: number, lon: number) =>
    Math.min(CH - 1, Math.max(0, Math.round(lat - CONUS[1]))) * CW +
    Math.min(CW - 1, Math.max(0, Math.round(lon - CONUS[0])));
  const out = new Float32Array(LW * LH).fill(NaN);
  const parts = new Map<number, ReturnType<typeof glowFactors>>();
  const hours = [
    ...new Set(
      [...ev].filter(Number.isFinite).map((t) => Math.round(t / 3600_000)),
    ),
  ].sort((a, b) => a - b);
  let done = 0;
  // Within three hours GOES's clouds count, more the nearer the sun gets to the horizon.
  const sat =
    hours.length && hours[0] * 3600_000 - Date.now() < 3 * 3600_000
      ? await satClouds().catch(() => null)
      : null;
  let satUsed = false;
  for (const hr of hours) {
    if (Date.now() > deadline) break;
    const lead = hr * 3600_000 - (sat?.at ?? 0);
    const lean = sat ? clamp(1 - lead / (3 * 3600_000)) : 0;
    if (lean > 0) satUsed = true;
    const r = await runFor(cycle, hr * 3600_000, long);
    if (!r) continue;
    const [f, [pr]] = await Promise.all([
      grab(r.run, r.fh, GLOW_FIELDS),
      r.fh >= 2
        ? grab(r.run, r.fh - 2, [":PRATE:surface:"])
        : Promise.resolve([null]),
    ]);
    const loc = locator(f[0].grid);
    const [gw, gh] = gridSize(f[0].grid);
    const idx = (la: number, lo: number) => {
      const [fi, fj] = loc(la, lo);
      const x = Math.round(fi);
      const y = Math.round(fj);
      return x < 0 || y < 0 || x >= gw || y >= gh ? -1 : y * gw + x;
    };
    for (let j = 0; j < LH; j++)
      for (let i = 0; i < LW; i++) {
        const lat = CONUS[3] - j * 0.1;
        const lon = CONUS[0] + i * 0.1;
        const c = cellOf(lat, lon);
        if (Math.round(ev[c] / 3600_000) !== hr) continue;
        const x = glowInputs(
          f,
          pr,
          idx,
          lat,
          lon,
          az[c],
          sat && lean > 0 ? { s: sat, w: lean } : undefined,
        );
        if (!x) continue;
        const fac = glowFactors(x);
        out[j * LW + i] = glowScore(fac, w);
        parts.set(j * LW + i, fac);
      }
    done++;
  }
  return { out, ev, cellOf, parts, done, of: hours.length, satUsed };
}

async function sunset(cycle: string): Promise<Computed> {
  const start = Date.now();
  const [w, long] = await Promise.all([tuned("sunset"), longRun(cycle)]);
  const set = await glowMap(cycle, "sunset", w, long, start + 30_000);
  const rise = await glowMap(cycle, "sunrise", w, long, start + 42_000);
  const say = (fac: ReturnType<typeof glowFactors> | undefined) => {
    if (!fac) return "";
    const bits = [
      fac.canvas >= 0.7
        ? "clouds overhead to catch the light"
        : fac.canvas < 0.3
          ? "too few clouds for color"
          : "",
      fac.horizon >= 0.75 ? "clear toward the sun" : "",
      fac.smoke > 1.05 ? "a little smoke for deeper reds" : "",
      fac.smoke < 0.8 ? "heavy smoke" : "",
      fac.rain > 1 ? "fresh air after rain" : "",
    ].filter(Boolean);
    return bits.join(", ");
  };
  const at = (lat: number, lon: number) => {
    const i = Math.round((lon - CONUS[0]) / 0.1);
    const j = Math.round((CONUS[3] - lat) / 0.1);
    return j * LW + i;
  };
  return {
    field: { grid: LATTICE, values: set.out },
    cycle,
    fh: 1,
    alt: {
      field: { grid: LATTICE, values: rise.out },
      levels: [20, 40, 60, 80],
    },
    nearMiles: 60,
    note:
      [
        set.done < set.of || rise.done < rise.of
          ? "Part of the country is still to come; the map fills in on the next run."
          : "",
        set.satUsed
          ? "Sunsets in the next three hours lean on what GOES sees now."
          : "",
      ]
        .filter(Boolean)
        .join(" ") || undefined,
    detail: (lat, lon) => say(set.parts.get(at(lat, lon))) || undefined,
    when: (lat, lon) => set.ev[set.cellOf(lat, lon)] || undefined,
    altDetail: (lat, lon) => say(rise.parts.get(at(lat, lon))) || undefined,
    altWhen: (lat, lon) => rise.ev[rise.cellOf(lat, lon)] || undefined,
  };
}

const COMPUTE: Record<FieldId, (cycle: string) => Promise<Computed>> = {
  llj,
  nst,
  pyro,
  tctor,
  stp,
  scp,
  dcp,
  ltg,
  rwrap,
  blizz,
  ice,
  lake,
  mode,
  hodo,
  first,
  sunset,
  bound,
  longtrack,
  night,
  structure,
};

export type Spot = {
  lat: number;
  lon: number;
  value: number;
  place: string;
  water?: boolean;
  note?: string;
  at?: number;
};

/** The strongest separate spots on a 0.25° lattice, named by the nearest town. */
function spots(c: Computed, min: number, n = 6): Spot[] {
  const [W, S, E, N] = CONUS;
  const loc = locator(c.field.grid);
  const [w, h] = gridSize(c.field.grid);
  const land = c.extra?.land as Float32Array | undefined;
  const all: Spot[] = [];
  for (let lat = S; lat <= N; lat += 0.25)
    for (let lon = W; lon <= E; lon += 0.25) {
      if (c.keep && !c.keep(lat, lon)) continue;
      const [fi, fj] = loc(lat, lon);
      const i = Math.round(fi);
      const j = Math.round(fj);
      if (i < 0 || j < 0 || i >= w || j >= h) continue;
      const v = c.field.values[j * w + i];
      if (v >= min)
        all.push({
          lat,
          lon,
          value: v,
          place: "",
          water: land ? land[j * w + i] < 0.5 : undefined,
        });
    }
  all.sort((a, b) => b.value - a.value);
  places ??= parsePlaces(PLACES);
  const rows = places;
  const pickd: Spot[] = [];
  for (const s of all) {
    if (pickd.some((p) => distKm(p.lat, p.lon, s.lat, s.lon) < 250)) continue;
    // Over 100 miles from any U.S. town is Canada, Mexico or open sea: not listed.
    const near = nearestPlace(rows, s.lat, s.lon, 2000);
    if (!near || near.miles > (c.nearMiles ?? 100)) continue;
    pickd.push({
      ...s,
      value: Math.round(s.value * 10) / 10,
      place: `${near.miles < 5 ? "" : `${Math.round(near.miles)} mi from `}${near.hit.name}, ${near.hit.st}`,
      note: c.detail?.(s.lat, s.lon),
      at: c.when?.(s.lat, s.lon),
    });
    if (pickd.length >= n) break;
  }
  return pickd;
}

const STEP = 0.1;

/**
 * The field as nested band areas, SPC-style: sampled on a 0.1° lattice (outside `keep`
 * counts as nothing), softened once so the edges read as areas, then contoured per band.
 */
function areasOf(c: Computed, levels: number[]) {
  const [W, S, E, N] = CONUS;
  const loc = locator(c.field.grid);
  const [gw, gh] = gridSize(c.field.grid);
  const w = Math.round((E - W) / STEP) + 1;
  const h = Math.round((N - S) / STEP) + 1;
  const v = new Float32Array(w * h).fill(NaN);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const lat = N - j * STEP;
      const lon = W + i * STEP;
      if (c.keep && !c.keep(lat, lon)) continue;
      const [fi, fj] = loc(lat, lon);
      const x = Math.round(fi);
      const y = Math.round(fj);
      if (x < 0 || y < 0 || x >= gw || y >= gh) continue;
      const q = c.field.values[y * gw + x];
      if (Number.isFinite(q)) v[j * w + i] = q;
    }
  // Hot-Dry-Windy follows the terrain cell by cell; a second pass keeps its areas readable.
  const passes = c.rough ? 2 : 1;
  // Softening alone shaves small peaks below their band, so a spot the list shows at Elevated
  // drew gray or not at all; the higher of raw and softened keeps every listed spot's color.
  const soft = soften(v, w, h, passes);
  for (let k = 0; k < soft.length; k++)
    if (Number.isFinite(v[k]) && !(soft[k] >= v[k])) soft[k] = v[k];
  return latticeAreas(soft, w, h, W, N, STEP, levels, 0.5);
}

/**
 * The evening-parameter engines' top spots at their second band or higher, checked against
 * the evening's storm reports (post-launch A1 "skill-scores"): from 3 hours before the valid
 * time to 6 after, within the radius. One flag per evening per whole-degree square, so each
 * new HRRR run doesn't count the same setup again.
 */
const EVENING: Partial<Record<FieldId, number>> = {
  stp: 80,
  scp: 80,
  dcp: 100,
  nst: 60,
  tctor: 80,
};
export function eveningFlags(
  id: FieldId,
  valid: number,
  top: Spot[],
  min: number,
): Flag[] {
  const radius = EVENING[id];
  if (!radius) return [];
  const day = new Date(valid).toISOString().slice(0, 10);
  return top
    .filter((x) => x.value >= min)
    .map((x) => ({
      key: `${day}:${Math.round(x.lat)},${Math.round(x.lon)}`,
      at: valid - 3 * 3600_000,
      lat: x.lat,
      lon: x.lon,
      label: `${x.place} (${id.toUpperCase()} ${x.value})`,
      window_min: 540,
      radius_km: radius,
    }));
}

/** Whether any cell of `f` within `km` of a point passes `ok`. */
function anyNear(
  f: Field,
  lat: number,
  lon: number,
  km: number,
  ok: (v: number) => boolean,
) {
  const [w, h] = gridSize(f.grid);
  const [fi, fj] = locator(f.grid)(lat, lon);
  const step = f.grid.kind === "lambert" ? f.grid.dx / 1000 : f.grid.dj * 111;
  const r = Math.max(1, Math.ceil(km / step));
  const i0 = Math.round(fi);
  const j0 = Math.round(fj);
  for (let b = -r; b <= r; b++)
    for (let a = -r; a <= r; a++) {
      if (a * a + b * b > r * r) continue;
      const x = i0 + a;
      const y = j0 + b;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      if (ok(f.values[y * w + x])) return true;
    }
  return false;
}

/**
 * Owner's pick P1: the evening parameter engines flag only where the HRRR actually makes
 * storms nearby during the flag's window: updraft helicity of 75 m²/s² or more (a rotating
 * updraft, for STP and SCP) or 45 dBZ storms (NST and DCP), every two hours of the window
 * the run reaches.
 */
const STORMS_IN: Partial<Record<FieldId, { match: string; min: number }>> = {
  stp: { match: ":MXUPHL:5000-2000 m above ground:", min: 75 },
  scp: { match: ":MXUPHL:5000-2000 m above ground:", min: 75 },
  nst: { match: ":REFC:entire atmosphere:", min: 45 },
  dcp: { match: ":REFC:entire atmosphere:", min: 45 },
};

async function confirmFlags(
  id: FieldId,
  cycle: string,
  c: Computed,
  flags: Flag[],
  min: number,
): Promise<Flag[]> {
  let out = flags;
  if (c.confirm) out = await c.confirm(out).catch(() => out);
  const test = STORMS_IN[id];
  if (!test || !out.length) return out;
  // Owner's pick P3: two of the last three HRRR runs must agree on the spot. STP and SCP
  // carry that already (the chance from the last three runs); DCP and NST are run again
  // from the two runs before this one.
  if (c.alt && (id === "stp" || id === "scp")) {
    const alt = c.alt.field;
    out = out.filter((f) => anyNear(alt, f.lat, f.lon, 25, (v) => v >= 60));
  } else {
    const t0 = cycleTime(cycle);
    const older = (
      await Promise.all(
        [1, 2].map((k) =>
          COMPUTE[id](ymdh(t0 - k * 3600_000)).catch(() => null),
        ),
      )
    ).filter((x): x is Computed => x !== null);
    if (older.length)
      out = out.filter(
        (f) =>
          1 +
            older.filter((o) =>
              anyNear(o.field, f.lat, f.lon, 25, (v) => v >= min),
            ).length >=
          2,
      );
  }
  if (!out.length) return out;
  const t0 = cycleTime(cycle);
  const hoursOf = (f: Flag) => {
    const hrs: number[] = [];
    for (let t = f.at; t <= f.at + f.window_min * 60_000; t += 2 * 3600_000) {
      const fh = Math.round((t - t0) / 3600_000);
      if (fh >= 1 && fh <= 18) hrs.push(fh);
    }
    return hrs;
  };
  const fields = new Map<number, Field>();
  await Promise.all(
    [...new Set(out.flatMap(hoursOf))].map((fh) =>
      grab(cycle, fh, [test.match])
        .then(([f]) => void fields.set(fh, f))
        .catch(() => {}),
    ),
  );
  // Model files missing: nothing to judge by, so the flags stand.
  if (!fields.size) return out;
  return out.filter((f) =>
    hoursOf(f).some((fh) => {
      const fld = fields.get(fh);
      return (
        !!fld && anyNear(fld, f.lat, f.lon, f.radius_km, (v) => v >= test.min)
      );
    }),
  );
}

/** One engine's map (nested band areas over CONUS) and what to list beside it. */
export async function fieldEngine(id: FieldId) {
  const cycle = await latestCycle("hrrr");
  if (!cycle) throw new Error("No HRRR run is available");
  const c = await COMPUTE[id](cycle);
  const bands = FIELD_BANDS[id];
  // Storm Mode lists its places by supercell chance (its map is a category, not a number).
  const top =
    id === "pyro" || id === "bound"
      ? []
      : c.listBy
        ? spots({ ...c, field: c.listBy.field }, c.listBy.min)
        : id === "mode" && c.alt
          ? spots(
              {
                ...c,
                field: c.alt.field,
                detail: c.altDetail,
                when: c.altWhen,
              },
              c.alt.levels[0],
            )
          : spots(c, bands.levels[0]);
  const flags: Flag[] = c.flags
    ? c.flags(top)
    : eveningFlags(
        id,
        cycleTime(cycle) + c.fh * 3600_000,
        top,
        bands.levels[1] ?? bands.levels[0],
      );
  // On Vercel (60 seconds a request) the checks get 20 of them; a run that can't finish them
  // logs nothing this hour and the next run tries again, so a map never fails for them.
  const checked = flags.length
    ? await Promise.race([
        confirmFlags(id, cycle, c, flags, bands.levels[1] ?? bands.levels[0]),
        new Promise<Flag[]>((ok) =>
          setTimeout(() => ok([]), process.env.VERCEL ? 20_000 : 600_000),
        ),
      ]).catch(() => [] as Flag[])
    : flags;
  if (checked.length) await logFlags(id, checked).catch(() => {});
  return {
    id,
    cycle,
    fh: c.fh,
    valid: new Date(cycleTime(cycle) + c.fh * 3600_000).toISOString(),
    bounds: CONUS,
    areas: areasOf(c, bands.levels),
    alt: c.alt ? areasOf({ ...c, field: c.alt.field }, c.alt.levels) : null,
    altSpots:
      c.alt && c.altDetail
        ? spots(
            { ...c, field: c.alt.field, detail: c.altDetail, when: c.altWhen },
            c.alt.levels[0],
          )
        : null,
    spots: top,
    fires: (c.extra?.fires as unknown[]) ?? undefined,
    storms: (c.extra?.storms as unknown[]) ?? undefined,
    points: (c.extra?.points as unknown[]) ?? undefined,
    note: c.note ?? null,
  };
}

/** Admin color preview: today's band areas, and the fires (PyroCb) with their chances. */
export async function fieldPreview(id: FieldId) {
  const cycle = await latestCycle("hrrr");
  if (!cycle) return { areas: null, fires: [] };
  const c = await COMPUTE[id](cycle);
  const fires = (c.extra?.fires ?? []) as {
    lat: number;
    lon: number;
    chance: number;
  }[];
  return {
    areas: areasOf(c, FIELD_BANDS[id].levels),
    alt: c.alt ? areasOf({ ...c, field: c.alt.field }, c.alt.levels) : null,
    fires,
    points: (c.extra?.points ?? []) as {
      lat: number;
      lon: number;
      score: number;
    }[],
  };
}
