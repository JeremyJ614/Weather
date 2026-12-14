import "server-only";
import { gridSize, locator, type Field } from "@/lib/models/grib2";
import { PROB_BANDS } from "./colors";
import { eveningTimes, fhAt, grab, smooth, type Computed } from "./fields";

/**
 * Storm Mode Forecast (Upgrade A7, pick z03-03): for this evening (21Z, 00Z and 03Z of the
 * newest HRRR run), the odds that storms are discrete supercells, a squall line, multicell
 * clusters or pulse storms. Each comes from the ingredients forecasters weigh: deep layer
 * shear and its angle to the boundary storms start on, instability, downdraft strength (an
 * estimated DCAPE) and how widely the model fills with storms.
 */
export const MODES = [
  "Pulse storms",
  "Multicells",
  "Squall line",
  "Discrete supercells",
] as const;
const KT = 1.943844;
const ramp = (x: number, lo: number, hi: number) =>
  Math.max(0, Math.min(1, (x - lo) / (hi - lo)));
const tri = (x: number, lo: number, mid: number, hi: number) =>
  x <= lo || x >= hi
    ? 0
    : x < mid
      ? (x - lo) / (mid - lo)
      : (hi - x) / (hi - mid);

/** The four weights (pulse, multicell, line, supercell) for one place and hour, summing to 1. */
export function modeOdds(a: {
  shear: number; // 0 to 6 km bulk shear, m/s
  across: number; // share of the shear crossing the boundary, 0 (along) to 1 (across)
  cape: number; // J/kg
  dcape: number; // J/kg
  cover: number; // share of the area nearby the model fills with storms, 0 to 1
  srh1: number; // 0 to 1 km helicity, m²/s²
  uh: number; // 2 to 5 km updraft helicity, m²/s²
}) {
  const capeF = 0.4 + 0.6 * ramp(a.cape, 250, 1500);
  // Weak instability with strong shear (the cool season's "high shear, low CAPE") rarely keeps
  // storms discrete: it favors lines and messy clusters.
  const hslc = a.cape < 800 && a.shear >= 18;
  const sup =
    ramp(a.shear, 12, 22) *
    (0.35 + 0.65 * ramp(a.across, 0.3, 0.85)) *
    (0.1 + 0.9 * ramp(a.cape, 300, 1500)) *
    (1 + 0.25 * ramp(a.srh1, 100, 250)) *
    (a.uh >= 75 ? 1.35 : 1);
  const line =
    ramp(a.shear, 8, 18) *
    (0.3 + 0.7 * ramp(1 - a.across, 0.3, 0.8)) *
    (0.4 + 0.6 * ramp(a.dcape, 400, 1100)) *
    (0.5 + 0.5 * ramp(a.cover, 0.08, 0.3)) *
    (hslc ? 1.5 : 1);
  // Storms merging into clusters is always possible once shear organizes them at all.
  const multi =
    Math.max(tri(a.shear, 5, 13, 21), 0.18 * ramp(a.shear, 5, 10)) * capeF;
  const pulse =
    (1 - ramp(a.shear, 7, 13)) * (0.6 + 0.4 * ramp(a.cape, 250, 1500));
  // Flattened, with a small floor: the model can't tell modes apart as sharply as raw
  // ingredients suggest (storm mode forecasts are right about two times in three).
  const w = [pulse, multi, line, sup].map((x) => Math.pow(x, 0.75) + 0.02);
  const sum = w.reduce((x, y) => x + y, 0);
  return w.map((x) => x / sum);
}

/** A rough DCAPE (J/kg) from mid level dryness, the 700 to 500 mb lapse rate and surface dryness. */
export const dcapeOf = (dep700: number, lapse: number, dep2: number) =>
  Math.max(
    0,
    Math.min(2000, 40 * dep700 + 45 * Math.max(0, lapse - 14) + 15 * dep2),
  );

export async function mode(cycle: string): Promise<Computed> {
  const times = eveningTimes(cycle);
  if (!times.length) throw new Error("This HRRR run doesn't reach the evening");
  let grid: Field["grid"] | null = null;
  let acc: Float32Array[] = [];
  let weight: Float32Array | null = null;
  // The hour with the most storms, and that hour's ingredients, for the list's detail line.
  let best: Float32Array | null = null;
  let bestAt: Float64Array | null = null;
  let shearAt: Float32Array | null = null;
  let acrossAt: Float32Array | null = null;
  let dcapeAt: Float32Array | null = null;
  // One hour at a time: 15 full grids for one hour is already about 115 MB.
  for (const t of times) {
    const [ml, mlcin, mu, us, vs, refc, uh, hl1, t2, td2, t7, td7, t5] =
      await grab(cycle, fhAt(cycle, t), [
        ":CAPE:90-0 mb above ground:",
        ":CIN:90-0 mb above ground:",
        ":CAPE:255-0 mb above ground:",
        ":VUCSH:0-6000 m above ground:",
        ":VVCSH:0-6000 m above ground:",
        ":REFC:entire atmosphere:",
        ":MXUPHL:5000-2000 m above ground:",
        ":HLCY:1000-0 m above ground:",
        ":TMP:2 m above ground:",
        ":DPT:2 m above ground:",
        ":TMP:700 mb:",
        ":DPT:700 mb:",
        ":TMP:500 mb:",
      ]);
    grid ??= ml.grid;
    const [w, h] = gridSize(ml.grid);
    const n = w * h;
    if (!weight) {
      acc = [0, 1, 2, 3].map(() => new Float32Array(n));
      weight = new Float32Array(n);
      best = new Float32Array(n).fill(-1);
      bestAt = new Float64Array(n);
      shearAt = new Float32Array(n);
      acrossAt = new Float32Array(n);
      dcapeAt = new Float32Array(n);
    }
    // Storm cover: the share of cells within about 25 km at 40 dBZ or more.
    const wet = new Float32Array(n);
    for (let i = 0; i < n; i++) wet[i] = refc.values[i] >= 40 ? 1 : 0;
    const cover = smooth(wet, w, h, 8);
    // Boundaries: the smoothed surface dew point's gradient (grid units, like the winds).
    const td = smooth(td2.values, w, h, 5);
    const dx = ml.grid.kind === "lambert" ? ml.grid.dx / 1000 : 3;
    const D = 4;
    for (let j = D; j < h - D; j++)
      for (let i = D; i < w - D; i++) {
        const k = j * w + i;
        const cape = Math.max(ml.values[k], 0.7 * mu.values[k]);
        if (mu.values[k] < 250) continue;
        const storms =
          cover[k] >= 0.01 || (cape >= 750 && mlcin.values[k] >= -25);
        if (!storms) continue;
        const gx = (td[k + D] - td[k - D]) / (2 * D * dx);
        const gy = (td[k + D * w] - td[k - D * w]) / (2 * D * dx);
        const gm = Math.hypot(gx, gy);
        const u = us.values[k];
        const v = vs.values[k];
        const sh = Math.hypot(u, v);
        // A dew point edge of 3 °C per 100 km or more counts as a boundary.
        const across =
          gm >= 0.03 && sh >= 5
            ? Math.abs((u * gx + v * gy) / (gm * sh))
            : 0.55;
        const dc = dcapeOf(
          t7.values[k] - td7.values[k],
          t7.values[k] - t5.values[k],
          t2.values[k] - td2.values[k],
        );
        const p = modeOdds({
          shear: sh,
          across,
          cape,
          dcape: dc,
          cover: cover[k],
          srh1: hl1.values[k],
          uh: uh.values[k],
        });
        // Hours the model actually storms count more.
        const sl = 0.3 + 0.7 * Math.min(1, cover[k] * 8);
        for (let m = 0; m < 4; m++) acc[m][k] += p[m] * sl;
        weight[k] += sl;
        if (cover[k] > best![k]) {
          best![k] = cover[k];
          bestAt![k] = t;
          shearAt![k] = sh;
          acrossAt![k] = across;
          dcapeAt![k] = dc;
        }
      }
  }
  const n = weight!.length;
  const code = new Float32Array(n);
  const sup = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    const wt = weight![k];
    if (!wt) continue;
    let m = 0;
    for (let q = 1; q < 4; q++) if (acc[q][k] > acc[m][k]) m = q;
    code[k] = m + 1;
    sup[k] = (100 * acc[3][k]) / wt;
  }
  const loc = locator(grid!);
  const [w, h] = gridSize(grid!);
  const cell = (lat: number, lon: number) => {
    const [fi, fj] = loc(lat, lon);
    const x = Math.round(fi);
    const y = Math.round(fj);
    return x < 0 || y < 0 || x >= w || y >= h ? -1 : y * w + x;
  };
  const detail = (lat: number, lon: number) => {
    const k = cell(lat, lon);
    if (k < 0 || !weight![k]) return undefined;
    const pct = acc.map((a) => Math.round((100 * a[k]) / weight![k]));
    const a = acrossAt![k];
    const edge =
      a > 0.7
        ? ", crossing the boundary"
        : a < 0.4
          ? ", along the boundary"
          : "";
    return `${MODES[code[k] - 1]} most likely · supercells ${pct[3]}%, line ${pct[2]}%, multicells ${pct[1]}%, pulse ${pct[0]}% · deep shear ${Math.round(shearAt![k] * KT)} kt${edge} · downdrafts about ${Math.round(dcapeAt![k] / 50) * 50} J/kg`;
  };
  const when = (lat: number, lon: number) => {
    const k = cell(lat, lon);
    return k >= 0 && bestAt![k] ? bestAt![k] : undefined;
  };
  const mid = times[Math.min(1, times.length - 1)];
  return {
    field: { grid: grid!, values: code },
    cycle,
    fh: fhAt(cycle, mid),
    nearMiles: 50,
    note: code.some((x) => x > 0)
      ? undefined
      : "No storms are expected anywhere in the lower 48 this evening.",
    alt: { field: { grid: grid!, values: sup }, levels: PROB_BANDS.levels },
    altDetail: detail,
    altWhen: when,
    detail,
    when,
  };
}
