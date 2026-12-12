import type { Gauge, Hydro } from "@/lib/rivers/data";

/** A time and a stage (feet) for one gauge. */
export type Pt = { t: number; v: number };

/** One river gauge's line in time (the last days observed, then the official forecast) and its crest. */
export type Wave = {
  id: string;
  name: string;
  river: string;
  state: string;
  units: string;
  flood: number;
  action: number | null;
  moderate: number | null;
  major: number | null;
  seq: Pt[];
  /** The stage now (the last observed). */
  now: number;
  /** The highest stage in the line, and when. */
  crest: Pt;
  cat: string;
  /** True when the crest is already behind us. */
  past: boolean;
};

type Marks = Pick<Gauge, "action" | "flood" | "moderate" | "major">;

/** The category a stage reaches on one gauge's own marks. */
export function categoryOf(g: Marks, v: number): string {
  if (g.major != null && v >= g.major) return "major";
  if (g.moderate != null && v >= g.moderate) return "moderate";
  if (g.flood != null && v >= g.flood) return "minor";
  if (g.action != null && v >= g.action) return "action";
  return "normal";
}

/** From calm to severe; a gauge's place in this list ranks how bad it is. */
export const CATS = ["normal", "action", "minor", "moderate", "major"];
export const catRank = (c: string) => Math.max(0, CATS.indexOf(c));

/**
 * One line in time: the observed readings, then the forecast from where the observed ends (a
 * forecast point that lands before the last observed reading is dropped, so the line never
 * doubles back), in order.
 */
export function mergeSeq(observed: Hydro, forecast: Hydro): Pt[] {
  const pt = (x: { t: string; v: number }): Pt => ({
    t: Date.parse(x.t),
    v: x.v,
  });
  const obs = observed
    .map(pt)
    .filter((p) => Number.isFinite(p.t) && Number.isFinite(p.v));
  obs.sort((a, b) => a.t - b.t);
  const last = obs.length ? obs[obs.length - 1].t : -Infinity;
  const fc = forecast
    .map(pt)
    .filter((p) => Number.isFinite(p.t) && Number.isFinite(p.v) && p.t > last);
  fc.sort((a, b) => a.t - b.t);
  const out: Pt[] = [];
  for (const p of [...obs, ...fc])
    if (!out.length || p.t > out[out.length - 1].t) out.push(p);
  return out;
}

/** The stage on a line at a moment (straight between readings), or null outside the line. */
export function sampleAt(seq: Pt[], t: number): number | null {
  if (seq.length < 2 || t < seq[0].t || t > seq[seq.length - 1].t) return null;
  let lo = 0;
  let hi = seq.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (seq[mid].t <= t) lo = mid;
    else hi = mid;
  }
  const a = seq[lo];
  const b = seq[hi];
  return b.t === a.t ? b.v : a.v + ((b.v - a.v) * (t - a.t)) / (b.t - a.t);
}

/** A gauge's wave, or null when it has no flood stage or too few readings to draw. */
export function buildWave(
  g: Gauge,
  h: { observed: Hydro; forecast: Hydro; units?: string },
  now: number,
): Wave | null {
  if (g.flood == null || g.flood <= 0) return null;
  const seq = mergeSeq(h.observed, h.forecast);
  if (seq.length < 2) return null;
  let crest = seq[0];
  for (const p of seq) if (p.v > crest.v) crest = p;
  const seen = seq.filter((p) => p.t <= now);
  const cur = (seen.length ? seen[seen.length - 1] : seq[0]).v;
  return {
    id: g.id,
    name: g.name,
    river: g.river,
    state: g.state,
    units: h.units || g.units || "ft",
    flood: g.flood,
    action: g.action,
    moderate: g.moderate,
    major: g.major,
    seq,
    now: cur,
    crest,
    cat: categoryOf(g, crest.v),
    past: crest.t < now - 3_600_000,
  };
}

/** The span of time the picture covers: every line, kept to four days back and ten days ahead. */
export function waveDomain(ws: Wave[], now: number): [number, number] {
  let a = Infinity;
  let b = -Infinity;
  for (const w of ws) {
    a = Math.min(a, w.seq[0].t);
    b = Math.max(b, w.seq[w.seq.length - 1].t);
  }
  if (!Number.isFinite(a) || !Number.isFinite(b))
    return [now - 72 * 3_600_000, now + 72 * 3_600_000];
  a = Math.max(a, now - 4 * 86_400_000);
  b = Math.min(b, now + 10 * 86_400_000);
  // Always at least a day ahead of now, so there is a forecast side to draw.
  b = Math.max(b, now + 86_400_000);
  return [a, Math.max(b, a + 86_400_000)];
}

/** Earliest crest first (the wave as it travels), the bigger one first on a tie. */
export function crestOrder(ws: Wave[]): Wave[] {
  return [...ws].sort(
    (a, b) =>
      a.crest.t - b.crest.t || b.crest.v / b.flood - a.crest.v / a.flood,
  );
}

/** The worst category any crest reaches, and how many gauges reach flood stage (minor or worse). */
export function worstOf(ws: Wave[]) {
  let cat = "normal";
  let flooding = 0;
  for (const w of ws) {
    if (catRank(w.cat) > catRank(cat)) cat = w.cat;
    if (catRank(w.cat) >= catRank("minor")) flooding++;
  }
  return { cat, flooding };
}
