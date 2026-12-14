import "server-only";
import { gridSize, latLonOf, locator, type Field } from "@/lib/models/grib2";
import { cycleTime, grab, type Computed } from "./fields";

/**
 * Winter road and lake engines (Upgrade A6): Black Ice Risk and Lake Effect Snow Bands. Both
 * read the newest HRRR run every 2 hours out to 17 hours (9 steps), the same byte-range reader
 * as the other engines, and keep each place's worst hour with its cause.
 */
const H = 3600_000;
const STEPS = [1, 3, 5, 7, 9, 11, 13, 15, 17];
const FRZ = 273.15;
const ymdh = (t: number) =>
  new Date(t).toISOString().slice(0, 13).replace(/[-T]/g, "");
const clamp = (x: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
const fahr = (k: number) => Math.round(((k - FRZ) * 9) / 5 + 32);
// On Vercel a request has 60 seconds; on GitHub Actions the run has minutes.
const LIMIT = () => (process.env.VERCEL ? 35_000 : 600_000);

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

/* ── Black Ice Risk ── */

export const ICE_CAUSES = [
  "",
  "Freezing rain glazing roads",
  "Wet roads refreezing",
  "Snowmelt refreezing on roads",
  "Freezing fog coating roads",
  "Frost on road surfaces",
] as const;

/**
 * Black Ice Risk, 0 to 100: where roads can glaze over in the next 17 hours. Road surfaces
 * follow the model's skin temperature (bridges and overpasses run a degree or two colder).
 * Ice needs water and a surface at or below freezing: freezing rain (the worst), rain or
 * snowmelt that refreezes when the surface drops below 32 °F within six hours (drying air and
 * wind lower it), freezing fog, and frost where the dew point reaches the surface on calm,
 * clear nights. Snow falling at the time is left out: that is snow-covered road, not black ice.
 */
export async function ice(cycle: string): Promise<Computed> {
  const begin = Date.now();
  const t0 = cycleTime(cycle);
  // The last six hours of analyses, for roads already wet when the run starts.
  const past = await Promise.all(
    [6, 4, 2].map((h) =>
      grab(ymdh(t0 - h * H), 0, [
        ":CRAIN:surface:",
        ":PRATE:surface:",
        ":TMP:surface:",
        ":SNOD:surface:",
      ]).catch(() => null),
    ),
  );
  const [land] = await grab(cycle, 1, [":LAND:surface:"]);
  const n = land.values.length;
  const score = new Float32Array(n);
  const cause = new Uint8Array(n);
  const when = new Float64Array(n);
  const surf = new Float32Array(n);
  const bridge = new Uint8Array(n);
  // Hours since the road was last wet (rain, or snow melting on a road above freezing).
  const wetAge = new Float32Array(n).fill(99);
  const melt = new Uint8Array(n);
  past.forEach((f, p) => {
    if (!f) return;
    const [cr, pr, ts, sd] = f;
    const age = [6, 4, 2][p];
    for (let i = 0; i < n; i++) {
      const rain = cr.values[i] >= 0.5 && pr.values[i] > 2e-5;
      const thaw = sd.values[i] > 0.005 && ts.values[i] > FRZ + 0.5;
      if (rain || thaw) {
        wetAge[i] = Math.min(wetAge[i], age);
        melt[i] = rain ? 0 : 1;
      }
    }
  });
  let last = 0;
  for (let k = 0; k < STEPS.length; k += 3) {
    if (Date.now() - begin > LIMIT()) break;
    const batch = STEPS.slice(k, k + 3);
    const got = await Promise.all(
      batch.map((fh) =>
        grab(cycle, fh, [
          ":TMP:surface:",
          ":TMP:2 m above ground:",
          ":DPT:2 m above ground:",
          ":CFRZR:surface:",
          ":CRAIN:surface:",
          ":CSNOW:surface:",
          ":PRATE:surface:",
          ":UGRD:10 m above ground:",
          ":VGRD:10 m above ground:",
          ":VIS:surface:",
          ":TCDC:entire atmosphere:",
          ":SNOD:surface:",
        ]),
      ),
    );
    batch.forEach((fh, b) => {
      const [ts, t2, td, fz, cr, cs, pr, u, v, vis, cc, sd] = got[b];
      const dur = fh === 1 ? 1 : 2;
      const t = t0 + fh * H;
      for (let i = 0; i < n; i++) {
        wetAge[i] += dur;
        if (land.values[i] < 0.5) continue;
        const s = ts.values[i];
        const precip = pr.values[i] > 2e-5;
        const snowing = cs.values[i] >= 0.5 && precip;
        if (cr.values[i] >= 0.5 && precip) {
          wetAge[i] = 0;
          melt[i] = 0;
        } else if (sd.values[i] > 0.005 && s > FRZ + 0.5) {
          wetAge[i] = 0;
          melt[i] = 1;
        }
        const wind = Math.hypot(u.values[i], v.values[i]);
        const spread = t2.values[i] - td.values[i];
        let val = 0;
        let why = 0;
        let onBridge = 0;
        // Bridges and overpasses lose heat from below as well, about 1.5 °C colder.
        const roadCold = s <= FRZ;
        const bridgeCold = !roadCold && s <= FRZ + 1.5;
        if (fz.values[i] >= 0.5 && precip && s <= FRZ + 1) {
          val = 90 + clamp((pr.values[i] * 3600) / 2.5) * 10;
          why = 1;
        } else if ((roadCold || bridgeCold) && !snowing && wetAge[i] <= 6) {
          // Drying (dry air and wind) takes water off the road before it freezes.
          const dry =
            clamp((spread - 2) / 6) * 0.5 + clamp((wind - 4) / 8) * 0.3;
          val =
            (62 + clamp((FRZ - s) / 4) * 23) *
            (1 - dry) *
            (1 - (wetAge[i] / 6) * 0.35);
          why = melt[i] ? 3 : 2;
          onBridge = bridgeCold ? 1 : 0;
        } else if (
          (roadCold || bridgeCold) &&
          !precip &&
          vis.values[i] < 800 &&
          t2.values[i] <= FRZ + 0.5
        ) {
          val = 55 + clamp((800 - vis.values[i]) / 800) * 15;
          why = 4;
          onBridge = bridgeCold ? 1 : 0;
        } else if (
          (roadCold || bridgeCold) &&
          !precip &&
          td.values[i] >= s - 0.3 &&
          wind < 3 &&
          cc.values[i] < 40
        ) {
          val = 30 + clamp((td.values[i] - s) / 2) * 15;
          why = 5;
          onBridge = bridgeCold ? 1 : 0;
        }
        if (onBridge) val *= 0.5;
        if (val > score[i]) {
          score[i] = val;
          cause[i] = why;
          when[i] = t;
          surf[i] = s;
          bridge[i] = onBridge;
        }
      }
      last = fh;
    });
  }
  const cell = cellOf(land.grid);
  return {
    field: { grid: land.grid, values: score },
    cycle,
    fh: 1,
    extra: { land: land.values },
    nearMiles: 50,
    keep: (lat, lon) => {
      const i = cell(lat, lon);
      return i >= 0 && land.values[i] >= 0.5;
    },
    note: last < 17 ? `Counted through the next ${last} hours.` : undefined,
    when: (lat, lon) => {
      const i = cell(lat, lon);
      return i >= 0 && when[i] ? when[i] : undefined;
    },
    detail: (lat, lon) => {
      const i = cell(lat, lon);
      if (i < 0 || !cause[i]) return undefined;
      return `${ICE_CAUSES[cause[i]]}${bridge[i] ? " (bridges and overpasses)" : ""} · road surface ${fahr(surf[i])}°F`;
    },
  };
}

/* ── Lake Effect Snow Bands ── */

/** The lakes that make lake effect snow, as boxes (checked in this order). */
const LAKES: { name: string; box: [number, number, number, number] }[] = [
  { name: "Lake Superior", box: [-92.3, 46.4, -84.3, 49.1] },
  { name: "Lake Michigan", box: [-88.1, 41.6, -84.75, 46.1] },
  { name: "Lake Huron", box: [-84.75, 43.0, -79.6, 46.4] },
  { name: "Lake Erie", box: [-83.6, 41.3, -78.8, 42.95] },
  { name: "Lake Ontario", box: [-79.95, 43.15, -76.0, 44.3] },
  { name: "the Great Salt Lake", box: [-113.1, 40.65, -111.85, 41.7] },
  { name: "Lake Champlain", box: [-73.5, 43.5, -73.15, 45.1] },
];
/** Where lake effect snow can fall: downwind shores of those lakes. */
const SHORES: [number, number, number, number][] = [
  [-95, 40, -72.5, 50],
  [-114.2, 39.6, -110.4, 42.6],
];
const inBox = (b: [number, number, number, number], lat: number, lon: number) =>
  lon >= b[0] && lon <= b[2] && lat >= b[1] && lat <= b[3];

/**
 * Lake Effect Snow Bands: inches of lake effect snow over the next 17 hours, and the peak rate.
 * From each shore cell the 850 mb wind is followed upwind up to 300 km across the open (ice
 * free) water, the fetch, starting within 90 km of the shore point. Lake effect is on where the fetch is at least 40 km, the lake is at
 * least 13 °C warmer than the 850 mb air (the classic threshold of Niziol and others) and the
 * wind is steady; there the HRRR's own snowfall, which draws the bands, is counted (10 to 1
 * to 20 to 1 snow, fluffier in colder air).
 */
export async function lake(cycle: string): Promise<Computed> {
  const begin = Date.now();
  const t0 = cycleTime(cycle);
  const [land, ice0] = await grab(cycle, 1, [
    ":LAND:surface:",
    ":ICEC:surface:",
  ]);
  const grid = land.grid;
  const [w, h] = gridSize(grid);
  const n = w * h;
  const ll = latLonOf(grid);
  // Each water cell's lake (1 based), and the shore cells to work out.
  const lakeOf = new Uint8Array(n);
  const shore: number[] = [];
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i;
      const [lat, lon] = ll(i, j);
      if (land.values[k] < 0.5) {
        const id = LAKES.findIndex((l) => inBox(l.box, lat, lon));
        if (id >= 0) lakeOf[k] = id + 1;
      } else if (SHORES.some((b) => inBox(b, lat, lon))) shore.push(k);
    }
  // Grid spacing (km): the HRRR's 3 km Lambert grid.
  const dx = grid.kind === "lambert" ? grid.dx / 1000 : 3;
  const total = new Float32Array(n);
  const peak = new Float32Array(n);
  const peakAt = new Float64Array(n);
  const from = new Uint8Array(n);
  const delta = new Float32Array(n);
  let last = 0;
  for (let k = 0; k < STEPS.length; k += 3) {
    if (Date.now() - begin > LIMIT()) break;
    const batch = STEPS.slice(k, k + 3);
    const got = await Promise.all(
      batch.map((fh) =>
        grab(cycle, fh, [
          ":TMP:surface:",
          ":TMP:850 mb:",
          ":UGRD:850 mb:",
          ":VGRD:850 mb:",
          ":CSNOW:surface:",
          ":PRATE:surface:",
        ]),
      ),
    );
    batch.forEach((fh, b) => {
      const [ts, t8, u8, v8, cs, pr] = got[b];
      const dur = fh === 1 ? 1 : 2;
      const t = t0 + fh * H;
      for (const c of shore) {
        if (cs.values[c] < 0.5 || pr.values[c] <= 1e-5) continue;
        const u = u8.values[c];
        const v = v8.values[c];
        const sp = Math.hypot(u, v);
        if (sp < 4) continue;
        // Upwind, one grid cell a step (grid-relative winds: +v points to +j).
        const sx = -u / sp;
        const sy = -v / sp;
        let x = c % w;
        let y = (c - x) / w;
        let fetch = 0;
        let sum = 0;
        let cnt = 0;
        let which = 0;
        let inland = 0;
        for (let s = 0; s < 300 / dx; s++) {
          x += sx;
          y += sy;
          const xi = Math.round(x);
          const yi = Math.round(y);
          if (xi < 0 || yi < 0 || xi >= w || yi >= h) break;
          const q = yi * w + xi;
          const l = lakeOf[q];
          if (!l || ice0.values[q] >= 0.5) {
            // Bands reach about 90 km inland at most; farther is snow from the storm itself.
            if (!cnt && (inland += dx) > 90) break;
            continue;
          }
          fetch += dx;
          sum += ts.values[q];
          cnt++;
          if (!which) which = l;
        }
        if (fetch < 40 || !cnt) continue;
        const dT = sum / cnt - t8.values[c];
        if (dT < 13) continue;
        // Liquid rate (mm/h) to snow (in/h) at 10:1 to 20:1, fluffier the colder the 850 mb air.
        const slr = 10 + clamp((FRZ - 5 - t8.values[c]) / 12) * 10;
        const rate = ((pr.values[c] * 3600) / 25.4) * slr;
        total[c] += rate * dur;
        if (rate > peak[c]) {
          peak[c] = rate;
          peakAt[c] = t;
          from[c] = which;
          delta[c] = dT;
        }
      }
      last = fh;
    });
  }
  const cell = cellOf(grid);
  const near = (lat: number, lon: number) => {
    const i = cell(lat, lon);
    return i >= 0 && peak[i] > 0 ? i : -1;
  };
  return {
    field: { grid, values: total },
    cycle,
    fh: 1,
    extra: { land: land.values },
    nearMiles: 60,
    note:
      [
        shore.length && !total.some((x) => x >= 1)
          ? "No lake effect snow bands in the next 17 hours."
          : "",
        last < 17 ? `Counted through the next ${last} hours.` : "",
      ]
        .filter(Boolean)
        .join(" ") || undefined,
    keep: (lat, lon) => {
      const i = cell(lat, lon);
      return i >= 0 && land.values[i] >= 0.5;
    },
    when: (lat, lon) => {
      const i = near(lat, lon);
      return i >= 0 ? peakAt[i] : undefined;
    },
    detail: (lat, lon) => {
      const i = near(lat, lon);
      if (i < 0) return undefined;
      return `Off ${LAKES[from[i] - 1]?.name ?? "the lake"} · up to ${peak[i].toFixed(1)} in an hour · lake ${Math.round(delta[i])} °C warmer than the air a mile up`;
    },
  };
}
