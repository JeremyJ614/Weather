/**
 * SSWX AI Outlook (W2-26): our own machine learning severe weather outlook. The models train
 * on GitHub Actions (scripts/ml_outlook.py, .github/workflows/ml-train.yml); each morning the
 * daily data job runs them on the newest GFS and keeps `ml/outlook.json` and `ml/verify.json`
 * on the data branch. This file reads those and turns the grids into SPC style areas.
 * Experimental and not official, and every place that shows it says so.
 */
import { contours } from "@/lib/map/contour";
import { dataFetch, latest } from "@/lib/data/branch";
import { probLevel } from "@/lib/colors/spc";

export type MlHazard = "torn" | "hail" | "wind";
export type MlView = "cat" | MlHazard;
export const ML_HAZARDS: MlHazard[] = ["torn", "hail", "wind"];

export type MlDriver = [group: string, share: number];
export type MlPeak = {
  pct: number;
  lat: number;
  lon: number;
  mlcape: number;
  srh3: number;
  shear: number;
  pwat: number;
};
export type MlDay = {
  day: number;
  from: string;
  to: string;
  cat: number[];
  torn: number[];
  hail: number[];
  wind: number[];
  drivers: Record<MlHazard, MlDriver[]>;
  peak: Record<MlHazard, MlPeak>;
};
export type MlOutlook = {
  built: string;
  run: string;
  grid: { lat0: number; lon0: number; w: number; h: number; step: number };
  trained: { on: string; from: string; to: string };
  skill: Record<string, number | null>;
  days: MlDay[];
};
export type MlScore = {
  reports: number;
  boxes: number;
  sswx: number;
  spc: number | null;
  hit_sswx: number;
  hit_spc: number | null;
};
export type MlVerifyDay = { day: string } & Partial<Record<MlHazard, MlScore>>;
export type MlVerify = { built: string; days: MlVerifyDay[] };

export const HAZARD_NAME: Record<MlView, string> = {
  cat: "Overview",
  torn: "Tornado",
  hail: "Hail",
  wind: "Damaging wind",
};

/** The probability where each of SPC's five likelihood colors starts (tornado bands differ). */
export const STEP_PCT: Record<MlHazard, number[]> = {
  torn: [2, 5, 10, 15, 30],
  hail: [5, 15, 30, 45, 60],
  wind: [5, 15, 30, 45, 60],
};
export const CAT_NAME = [
  "",
  "Marginal",
  "Slight",
  "Enhanced",
  "Moderate",
  "High",
];

/** The highest SPC style level (1 to 5) a probability reaches, or 0 under the first. */
export const stepOf = (hz: MlHazard, pct: number) =>
  pct < STEP_PCT[hz][0] ? 0 : probLevel(hz, pct);

/** Doubles a grid's resolution `k` times with bilinear blending, so its areas come out smooth. */
export function upsample(v: ArrayLike<number>, w: number, h: number, k = 3) {
  const W = (w - 1) * k + 1;
  const H = (h - 1) * k + 1;
  const out = new Float32Array(W * H);
  for (let j = 0; j < H; j++) {
    const y = j / k;
    const y0 = Math.min(h - 2, Math.floor(y));
    const fy = y - y0;
    for (let i = 0; i < W; i++) {
      const x = i / k;
      const x0 = Math.min(w - 2, Math.floor(x));
      const fx = x - x0;
      const a = v[y0 * w + x0];
      const b = v[y0 * w + x0 + 1];
      const c = v[(y0 + 1) * w + x0];
      const d = v[(y0 + 1) * w + x0 + 1];
      out[j * W + i] =
        a * (1 - fx) * (1 - fy) +
        b * fx * (1 - fy) +
        c * (1 - fx) * fy +
        d * fx * fy;
    }
  }
  return { v: out, w: W, h: H, k };
}

export type MlArea = {
  level: number;
  geometry: { type: "MultiPolygon"; coordinates: number[][][][] };
};

/**
 * The grid as SPC style areas, lowest level first: each area is where the value reaches a
 * threshold, as a MultiPolygon in longitude and latitude.
 */
export function areasOf(
  grid: ArrayLike<number>,
  meta: MlOutlook["grid"],
  thresholds: number[],
): MlArea[] {
  const up = upsample(grid, meta.w, meta.h);
  const out: MlArea[] = [];
  thresholds.forEach((t, i) => {
    // Just under the line, so a box that sits right on it is inside.
    const polys = contours(up.v, up.w, up.h, t - 0.01, {
      minArea: 2,
      tol: 0.3,
    });
    if (!polys.length) return;
    out.push({
      level: i + 1,
      geometry: {
        type: "MultiPolygon",
        coordinates: polys.map((p) =>
          p.map((ring) =>
            ring.map(([x, y]) => [
              meta.lon0 + ((x - 0.5) / up.k) * meta.step,
              meta.lat0 + ((y - 0.5) / up.k) * meta.step,
            ]),
          ),
        ),
      },
    });
  });
  return out;
}

/** The view's areas: the categorical risk (levels 1 to 5) or a hazard's five likelihood steps. */
export function viewAreas(o: MlOutlook, d: MlDay, view: MlView) {
  return view === "cat"
    ? areasOf(d.cat, o.grid, [1, 2, 3, 4, 5])
    : areasOf(d[view], o.grid, STEP_PCT[view]);
}

/** The highest value of the view anywhere: the category, or the hazard's top percent. */
export const topOf = (d: MlDay, view: MlView) =>
  Math.max(0, ...(view === "cat" ? d.cat : d[view]));

/** Totals of the scoreboard: per hazard, the days scored and the mean Brier score of each. */
export function scoreboard(v: MlVerify, last = 30) {
  const days = v.days.slice(-last);
  return ML_HAZARDS.map((hz) => {
    const both = days.filter((d) => d[hz] && d[hz]!.spc != null);
    const n = both.length;
    const mean = (f: (s: MlScore) => number) =>
      n ? both.reduce((a, d) => a + f(d[hz]!), 0) / n : null;
    const wins = both.filter((d) => d[hz]!.sswx < d[hz]!.spc!).length;
    const ties = both.filter((d) => d[hz]!.sswx === d[hz]!.spc!).length;
    return {
      hz,
      n,
      sswx: mean((s) => s.sswx),
      spc: mean((s) => s.spc!),
      wins,
      ties,
      reports: both.reduce((a, d) => a + d[hz]!.reports, 0),
    };
  });
}

/** "Tue, Dec 16" for an outlook day's 12Z start. */
export const dayName = (from: string) =>
  new Date(`${from.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

export type MlData = { o: MlOutlook; v: MlVerify | null };
let memo: Promise<MlData | null> | null = null;

/** The newest outlook and scoreboard from the data branch, or null before the first run. */
export function loadMl(): Promise<MlData | null> {
  memo ??= latest()
    .then(async (l) => {
      if (!l?.ml) return null;
      const [o, v] = await Promise.all([
        dataFetch(l, "ml/outlook.json").then(
          (r) => r.json() as Promise<MlOutlook>,
        ),
        dataFetch(l, "ml/verify.json")
          .then((r) => r.json() as Promise<MlVerify>)
          .catch(() => null),
      ]);
      return o?.days?.length ? { o, v } : null;
    })
    .catch(() => null);
  memo.then((x) => {
    if (!x) memo = null;
  });
  return memo;
}
