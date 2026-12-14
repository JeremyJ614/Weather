import "server-only";
import { gridSize, locator, type Field } from "@/lib/models/grib2";
import {
  HODO_KINDS,
  HODO_TEXT,
  hodoShape,
  type HodoPoint,
} from "@/lib/soundings/hodoShape";
import { eveningTimes, fhAt, grab, nextUtc, type Computed } from "./fields";

const KT = 1.943844;

/**
 * Hodograph Shape Classifier (Upgrade A8): this evening's (about 7 p.m. Central) hodograph at
 * every HRRR point where storms can grow (most unstable CAPE 250 J/kg or more), from the 10 m,
 * 80 m, 925, 850, 700 and 500 mb winds at their heights above the ground, read by the same
 * classifier as the 3D Soundings page. HRRR winds are relative to its grid, which only rotates
 * a hodograph, so its shape and turning are unchanged. Places are listed by 0 to 1 km helicity
 * where the shape favors tornadoes.
 */
export async function hodo(cycle: string): Promise<Computed> {
  const times = eveningTimes(cycle);
  if (!times.length) throw new Error("This HRRR run doesn't reach the evening");
  const at = times.includes(nextUtc(0, 1)) ? nextUtc(0, 1) : times[0];
  const fh = fhAt(cycle, at);
  const [
    zs,
    mu,
    hl1,
    u10,
    v10,
    u80,
    v80,
    u925,
    v925,
    u850,
    v850,
    u700,
    v700,
    u500,
    v500,
    z1000,
    z850,
    z700,
    z500,
  ] = await grab(cycle, fh, [
    ":HGT:surface:",
    ":CAPE:255-0 mb above ground:",
    ":HLCY:1000-0 m above ground:",
    ":UGRD:10 m above ground:",
    ":VGRD:10 m above ground:",
    ":UGRD:80 m above ground:",
    ":VGRD:80 m above ground:",
    ":UGRD:925 mb:",
    ":VGRD:925 mb:",
    ":UGRD:850 mb:",
    ":VGRD:850 mb:",
    ":UGRD:700 mb:",
    ":VGRD:700 mb:",
    ":UGRD:500 mb:",
    ":VGRD:500 mb:",
    ":HGT:1000 mb:",
    ":HGT:850 mb:",
    ":HGT:700 mb:",
    ":HGT:500 mb:",
  ]);
  const n = zs.values.length;
  const code = new Float32Array(n);
  const rank = new Float32Array(n);
  const turn = new Float32Array(n);
  const low = new Float32Array(n);
  const shear = new Float32Array(n);
  const pts: HodoPoint[] = [];
  for (let i = 0; i < n; i++) {
    if (mu.values[i] < 250) continue;
    const g = zs.values[i];
    pts.length = 0;
    pts.push({ z: 10, u: u10.values[i] * KT, v: v10.values[i] * KT });
    pts.push({ z: 80, u: u80.values[i] * KT, v: v80.values[i] * KT });
    // 925 mb carries no height in this file: it sits about halfway between 1000 and 850 mb.
    const levels: [number, Float32Array, Float32Array][] = [
      [(z1000.values[i] + z850.values[i]) / 2, u925.values, v925.values],
      [z850.values[i], u850.values, v850.values],
      [z700.values[i], u700.values, v700.values],
      [z500.values[i], u500.values, v500.values],
    ];
    // A level below the ground (mountains) is the model's extrapolation, not wind.
    for (const [z, u, v] of levels)
      if (z - g > 150) pts.push({ z: z - g, u: u[i] * KT, v: v[i] * KT });
    const mean = pts.reduce(
      (a, p) => ({ u: a.u + p.u / pts.length, v: a.v + p.v / pts.length }),
      { u: 0, v: 0 },
    );
    const h = hodoShape(pts, { srh1: hl1.values[i], mean });
    if (!h) continue;
    code[i] = HODO_KINDS.indexOf(h.kind) + 1;
    turn[i] = h.turn6;
    low[i] = h.turn3;
    shear[i] = h.shear6;
    if (h.kind === "tornado") rank[i] = hl1.values[i];
  }
  const loc = locator(zs.grid);
  const [w, hgt] = gridSize(zs.grid);
  // The map shows regions, not single points: each point takes the most common shape within
  // about 10 km (the list and its details keep the point's own reading).
  const shown = new Float32Array(n);
  const R = 3;
  const count = new Uint16Array(HODO_KINDS.length + 1);
  for (let j = 0; j < hgt; j++)
    for (let x = 0; x < w; x++) {
      const k = j * w + x;
      if (!code[k]) continue;
      count.fill(0);
      for (let b = Math.max(0, j - R); b <= Math.min(hgt - 1, j + R); b++)
        for (let a = Math.max(0, x - R); a <= Math.min(w - 1, x + R); a++)
          count[code[b * w + a]]++;
      let m = code[k];
      for (let q = 1; q < count.length; q++) if (count[q] > count[m]) m = q;
      shown[k] = m;
    }
  const cell = (lat: number, lon: number) => {
    const [fi, fj] = loc(lat, lon);
    const x = Math.round(fi);
    const y = Math.round(fj);
    return x < 0 || y < 0 || x >= w || y >= hgt ? -1 : y * w + x;
  };
  const rankField: Field = { grid: zs.grid, values: rank };
  return {
    field: { grid: zs.grid, values: shown },
    cycle,
    fh,
    nearMiles: 50,
    listBy: { field: rankField, min: 150 },
    note: code.some((x) => x > 0)
      ? undefined
      : "No storm fuel anywhere in the lower 48 this evening, so there is nothing to classify.",
    when: () => at,
    detail: (lat, lon) => {
      const i = cell(lat, lon);
      if (i < 0 || !code[i]) return undefined;
      const kind = HODO_KINDS[code[i] - 1];
      const t = HODO_TEXT[kind];
      const tr = kind === "tornado" ? low[i] : turn[i];
      const deg = Math.round(Math.abs(tr) / 5) * 5;
      return `${t.title} · ${Math.round(shear[i])} kt of shear, turning ${deg}° ${tr >= 0 ? "clockwise" : "counterclockwise"}${kind === "tornado" ? " in the lowest 3 km" : ""} · 0 to 1 km helicity ${Math.round(hl1.values[i])} m²/s²`;
    },
  };
}
