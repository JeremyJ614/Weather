/**
 * The high resolution models behind the Storm Chasing Outlook (Upgrade A13). Open-Meteo answers
 * HRRR and RRFS (both 3 km, NOAA) and its blended default side by side; each field comes back
 * per model (`cape_ncep_hrrr_conus`). The scan scores the HRRR and RRFS mean where they answer
 * and the blend only where neither does, and keeps how well the two agree. Convective initiation
 * is a neighborhood probability: of every model, nearby point and hour either side, how many
 * make a storm (rain with instability), blended with what the cap and lift allow.
 */
export const HIRES = ["ncep_hrrr_conus", "ncep_rrfs_conus"] as const;
export const BLEND = "best_match";
export const MODEL_NAMES: Record<string, string> = {
  ncep_hrrr_conus: "HRRR",
  ncep_rrfs_conus: "RRFS",
  best_match: "Blend",
};

type Series = Record<string, (number | null)[]>;
export type Merged = {
  hourly: Series & { time: string[] };
  /** Per hour: the high resolution models that answered. */
  used: string[][];
  /** Per hour: HRRR and RRFS agreement (0 to 100), when both answered. */
  agree: (number | null)[];
  /** Per hour and model: rain (mm) and CAPE, for the initiation neighborhood. */
  cells: Record<string, { rain: (number | null)[]; cape: (number | null)[] }>;
};

const num = (x: unknown): x is number =>
  typeof x === "number" && Number.isFinite(x);
const RAD = Math.PI / 180;

/** One field for one model: the suffixed series, or the plain one for a single model reply. */
function series(h: Series, k: string, m: string) {
  return h[`${k}_${m}`] ?? (m === BLEND ? h[k] : undefined);
}

/** Folds the per model reply into the plain fields the scorer reads. */
export function mergeModels(
  h: Series & { time: string[] },
  vars: string[],
): Merged {
  const n = h.time.length;
  const out = { time: h.time } as Series & { time: string[] };
  const used: string[][] = Array.from({ length: n }, () => []);
  const winds = new Set(
    vars.filter((v) => v.startsWith("wind_speed_")).map((v) => v.slice(11)),
  );
  for (const v of vars) {
    if (v.startsWith("wind_direction_")) continue;
    const lvl = v.startsWith("wind_speed_") ? v.slice(11) : null;
    const col: (number | null)[] = new Array(n).fill(null);
    const dir: (number | null)[] = new Array(n).fill(null);
    for (let j = 0; j < n; j++) {
      let sum = 0;
      let u = 0;
      let w = 0;
      let c = 0;
      for (const m of HIRES) {
        const x = series(h, v, m)?.[j];
        if (!num(x)) continue;
        if (lvl) {
          const d = series(h, `wind_direction_${lvl}`, m)?.[j];
          if (!num(d)) continue;
          u += x * Math.sin(d * RAD);
          w += x * Math.cos(d * RAD);
        } else sum += x;
        c++;
        if (v === "cape" && !used[j].includes(m)) used[j].push(m);
      }
      if (c) {
        if (lvl) {
          col[j] = Math.hypot(u / c, w / c);
          dir[j] = (((Math.atan2(u / c, w / c) / RAD) % 360) + 360) % 360;
        } else col[j] = sum / c;
        continue;
      }
      const x = series(h, v, BLEND)?.[j];
      col[j] = num(x) ? x : null;
      if (lvl) {
        const d = series(h, `wind_direction_${lvl}`, BLEND)?.[j];
        dir[j] = num(d) ? d : null;
      }
    }
    out[v] = col;
    if (lvl && winds.has(lvl)) out[`wind_direction_${lvl}`] = dir;
  }
  const agree = Array.from({ length: n }, (_, j) => {
    const a = HIRES.map((m) => ({
      cape: series(h, "cape", m)?.[j],
      w: series(h, "wind_speed_500hPa", m)?.[j],
    }));
    if (!a.every((x) => num(x.cape) && num(x.w))) return null;
    const [p, q] = a as { cape: number; w: number }[];
    const capeOk =
      1 - Math.abs(p.cape - q.cape) / Math.max(p.cape, q.cape, 800);
    const windOk = 1 - Math.abs(p.w - q.w) / Math.max(p.w, q.w, 10);
    return Math.round(
      Math.max(0, Math.min(1, 0.6 * capeOk + 0.4 * windOk)) * 100,
    );
  });
  const cells = Object.fromEntries(
    HIRES.map((m) => [
      m,
      {
        rain: series(h, "precipitation", m) ?? new Array(n).fill(null),
        cape: series(h, "cape", m) ?? new Array(n).fill(null),
      },
    ]),
  );
  return { hourly: out, used, agree, cells };
}

/** A member makes a storm: a wet hour with the instability for thunder. */
const storm = (rain: number | null, cape: number | null) =>
  num(rain) && rain >= 1 && (!num(cape) || cape >= 200);

/**
 * The initiation chance at one point and hour (0 to 100) and how much of the neighborhood the
 * models fill with storms (0 to 1). `near` are the merged replies of this point and its
 * neighbors (within about 25 miles); `shift` moves an hour index onto a neighbor's clock (a
 * neighbor across a time zone line).
 */
export function initiationAt(
  near: { m: Merged; shift: number }[],
  j: number,
  air: { cin: number; li: number; w700?: number; cape: number },
): { ci: number; cover: number } | null {
  let members = 0;
  let hits = 0;
  let wetPoints = 0;
  for (const { m: p, shift } of near) {
    let wet = false;
    for (const m of HIRES) {
      const c = p.cells[m];
      for (const k of [j - 1 + shift, j + shift, j + 1 + shift]) {
        const r = c?.rain[k];
        if (r === undefined || r === null) continue;
        members++;
        if (storm(r, c.cape[k])) {
          hits++;
          wet = true;
        }
      }
    }
    if (wet) wetPoints++;
  }
  if (!members) return null;
  const nbhd = hits / members;
  // What the air allows: a weak cap, a negative lifted index and rising air at 700 mb.
  const cap =
    air.cin >= -25 ? 1 : air.cin >= -75 ? 0.65 : air.cin >= -150 ? 0.3 : 0.08;
  const buoy =
    air.cape >= 250 ? Math.min(1, Math.max(0, (2 - air.li) / 8)) : 0.05;
  const lift =
    air.w700 == null
      ? 0.5
      : air.w700 > 0.02
        ? 0.85
        : air.w700 > -0.02
          ? 0.5
          : 0.25;
  const ingredients = cap * (0.55 * buoy + 0.45 * lift);
  // Any storm in the neighborhood counts strongly; the air decides the rest.
  const anyStorm = Math.min(1, nbhd * 2.5);
  const ci = Math.round(
    100 * Math.min(0.97, 0.6 * anyStorm + 0.4 * ingredients),
  );
  return { ci, cover: Math.round((wetPoints / near.length) * 100) / 100 };
}

/**
 * The finer scan around the best coarse points: a 3 by 3 block at `step` degrees around each,
 * skipping its middle (already scanned) and any point already in the list.
 */
export function refine(
  best: { lat: number; lon: number }[],
  have: { lat: number; lon: number }[],
  step = 0.25,
) {
  const key = (lat: number, lon: number) =>
    `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const seen = new Set(have.map((p) => key(p.lat, p.lon)));
  const out: { lat: number; lon: number }[] = [];
  for (const b of best)
    for (const dy of [-1, 0, 1])
      for (const dx of [-1, 0, 1]) {
        if (!dx && !dy) continue;
        const lat = Math.round((b.lat + dy * step) * 100) / 100;
        const lon = Math.round((b.lon + dx * step) * 100) / 100;
        const k = key(lat, lon);
        if (seen.has(k)) continue;
        seen.add(k);
        out.push({ lat, lon });
      }
  return out;
}

/**
 * The angle (0 to 90 degrees) between the deep layer shear and the nearest boundary (a front or
 * dry line), read from the dew point pattern around the point (Upgrade A13, z12 05). Shear along
 * a boundary (small angle) pushes storms into lines; shear across it keeps them discrete. Null
 * when the neighbors are too few or the dew point barely changes (no boundary to speak of).
 * `pts` are x east and y north in km from the point, with the dew point (deg C).
 */
export function shearToBoundary(
  pts: { x: number; y: number; dew: number }[],
  shear: [number, number],
): number | null {
  if (pts.length < 4 || Math.hypot(...shear) < 1) return null;
  // Least squares plane through the dew points: dew = a + b x + c y.
  const n = pts.length;
  const mx = pts.reduce((a, p) => a + p.x, 0) / n;
  const my = pts.reduce((a, p) => a + p.y, 0) / n;
  const md = pts.reduce((a, p) => a + p.dew, 0) / n;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  let sxd = 0;
  let syd = 0;
  for (const p of pts) {
    const x = p.x - mx;
    const y = p.y - my;
    const d = p.dew - md;
    sxx += x * x;
    syy += y * y;
    sxy += x * y;
    sxd += x * d;
    syd += y * d;
  }
  const det = sxx * syy - sxy * sxy;
  if (Math.abs(det) < 1e-6) return null;
  const b = (sxd * syy - syd * sxy) / det;
  const c = (syd * sxx - sxd * sxy) / det;
  // Under 2 deg C over 50 km is no boundary.
  if (Math.hypot(b, c) * 50 < 2) return null;
  // The boundary runs across the gradient.
  const [bx, by] = [-c, b];
  const cos =
    Math.abs(bx * shear[0] + by * shear[1]) /
    (Math.hypot(bx, by) * Math.hypot(...shear));
  return Math.round((Math.acos(Math.min(1, cos)) * 180) / Math.PI);
}
