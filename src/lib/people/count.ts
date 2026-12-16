/**
 * People Under Warnings (W3-2), the pure part: how many people live inside tornado, severe
 * thunderstorm and flash flood warning polygons right now. Population comes from the 2020
 * Census tract population centers, summed into a 0.05 degree grid (about 5 km) and bundled once
 * (src/data/pop-grid.json), so a count is a point in polygon pass over about 35,000 cells.
 */
import grid from "@/data/pop-grid.json";
import cityList from "@/data/us-cities.json";
import type { Geometry } from "@/lib/map/geo";

export type Kind = "tor" | "svr" | "ffw";
export const KINDS: { id: Kind; event: string; label: string }[] = [
  { id: "tor", event: "Tornado Warning", label: "Tornado" },
  {
    id: "svr",
    event: "Severe Thunderstorm Warning",
    label: "Severe Thunderstorm",
  },
  { id: "ffw", event: "Flash Flood Warning", label: "Flash Flood" },
];
export const kindOf = (event: string): Kind | null =>
  KINDS.find((k) => k.event === event)?.id ?? null;

type Ring = number[][];
type Poly = Ring[];
type Cells = { lat: Float32Array; lon: Float32Array; pop: Uint32Array };

let cells: Cells | null = null;
/** The grid, decoded once: rows of [lat index, lon index, pop, lon step, pop, ...]. */
export function popCells(): Cells {
  if (cells) return cells;
  const g = grid as { step: number; rows: number[][] };
  let n = 0;
  for (const r of g.rows) n += (r.length - 1) / 2;
  const lat = new Float32Array(n);
  const lon = new Float32Array(n);
  const pop = new Uint32Array(n);
  let i = 0;
  for (const r of g.rows) {
    let o = 0;
    for (let j = 1; j < r.length; j += 2) {
      o = j === 1 ? r[j] : o + r[j];
      lat[i] = r[0] * g.step;
      lon[i] = o * g.step;
      pop[i] = r[j + 1];
      i++;
    }
  }
  return (cells = { lat, lon, pop });
}

/** [lat, lon, population, name, state] for every US city of 15,000 or more. */
export const CITIES = cityList as [number, number, number, string, string][];

export function polysOf(g: Geometry): Poly[] {
  const c = (g as { coordinates?: unknown }).coordinates;
  if (g.type === "Polygon") return [c as Poly];
  if (g.type === "MultiPolygon") return c as Poly[];
  return [];
}

function inRing(x: number, y: number, ring: Ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)
      inside = !inside;
  }
  return inside;
}

export function inPolys(x: number, y: number, polys: Poly[]) {
  return polys.some(
    (p) =>
      p.length > 0 &&
      inRing(x, y, p[0]) &&
      !p.slice(1).some((h) => inRing(x, y, h)),
  );
}

function boxOf(polys: Poly[]) {
  let w = 180,
    s = 90,
    e = -180,
    n = -90;
  for (const p of polys)
    for (const [x, y] of p[0] ?? []) {
      if (x < w) w = x;
      if (x > e) e = x;
      if (y < s) s = y;
      if (y > n) n = y;
    }
  return [w, s, e, n];
}

/** Grid cells inside the polygons. Small storm warnings get at least the cell under their middle. */
export function cellsIn(polys: Poly[], c: Cells = popCells()): number[] {
  const [w, s, e, n] = boxOf(polys);
  const out: number[] = [];
  for (let i = 0; i < c.pop.length; i++) {
    const y = c.lat[i];
    if (y < s - 0.03 || y > n + 0.03) continue;
    const x = c.lon[i];
    if (x < w - 0.03 || x > e + 0.03) continue;
    if (inPolys(x, y, polys)) out.push(i);
  }
  return out;
}

export type Warn = { id: string; event: string; geometry: Geometry };
export type Count = {
  total: number;
  kinds: Record<Kind, { people: number; warnings: number }>;
  warnings: { id: string; kind: Kind; people: number }[];
  cities: { name: string; st: string; pop: number; kind: Kind }[];
};

/** Totals per kind (a person under two tornado warnings counts once), overall and per warning. */
export function countPeople(list: Warn[], c: Cells = popCells()): Count {
  const per = {
    tor: new Set<number>(),
    svr: new Set<number>(),
    ffw: new Set<number>(),
  };
  const kinds = {} as Count["kinds"];
  for (const k of KINDS) kinds[k.id] = { people: 0, warnings: 0 };
  const warnings: Count["warnings"] = [];
  const all = new Set<number>();
  const shapes: { kind: Kind; polys: Poly[] }[] = [];
  for (const w of list) {
    const kind = kindOf(w.event);
    if (!kind) continue;
    const polys = polysOf(w.geometry);
    const ids = cellsIn(polys, c);
    let people = 0;
    for (const i of ids) {
      people += c.pop[i];
      per[kind].add(i);
      all.add(i);
    }
    kinds[kind].warnings++;
    warnings.push({ id: w.id, kind, people });
    shapes.push({ kind, polys });
  }
  for (const k of KINDS)
    for (const i of per[k.id]) kinds[k.id].people += c.pop[i];
  let total = 0;
  for (const i of all) total += c.pop[i];
  const rank: Record<Kind, number> = { tor: 0, svr: 2, ffw: 1 };
  const cities: Count["cities"] = [];
  for (const [y, x, pop, name, st] of CITIES) {
    let best: Kind | null = null;
    for (const s of shapes)
      if (
        (best === null || rank[s.kind] < rank[best]) &&
        inPolys(x, y, s.polys)
      )
        best = s.kind;
    if (best) cities.push({ name, st, pop, kind: best });
    if (cities.length >= 5) break;
  }
  return {
    total,
    kinds,
    warnings: warnings.sort((a, b) => b.people - a.people),
    cities,
  };
}

export type Sample = {
  t: number;
  total: number;
  tor: number;
  svr: number;
  ffw: number;
};

/** Keeps one sample every 10 minutes for 3 hours; the change is against the one nearest an hour ago. */
export function addSample(hist: Sample[], s: Sample): Sample[] {
  const keep = hist.filter((h) => s.t - h.t < 3 * 3600_000);
  const last = keep.at(-1);
  return last && s.t - last.t < 600_000 ? keep : [...keep, s];
}

export function hourAgo(hist: Sample[], now: number): Sample | null {
  let best: Sample | null = null;
  for (const h of hist)
    if (
      now - h.t >= 45 * 60_000 &&
      (!best ||
        Math.abs(now - h.t - 3600_000) < Math.abs(now - best.t - 3600_000))
    )
      best = h;
  return best;
}

export type EventCount = {
  total: number;
  /** Each warning type with people inside, biggest first. */
  groups: { event: string; people: number; warnings: number }[];
  cities: { name: string; st: string; pop: number; event: string }[];
  people: Map<string, number>;
};

/**
 * Every kind of NWS warning at once (owner fix list, 2026-12-16): winter storm, blizzard,
 * flood, high wind, freeze and the rest, so the video has a real number on quiet severe days.
 * The worse of two overlapping warnings names a city (the order in `rank`, most serious first).
 */
export function countByEvent(
  list: Warn[],
  rank: (event: string) => number,
  c: Cells = popCells(),
): EventCount {
  const per = new Map<string, Set<number>>();
  const count = new Map<string, number>();
  const people = new Map<string, number>();
  const all = new Set<number>();
  const shapes: { event: string; polys: Poly[] }[] = [];
  for (const w of list) {
    const polys = polysOf(w.geometry);
    if (!polys.length) continue;
    const ids = cellsIn(polys, c);
    let n = 0;
    const set = per.get(w.event) ?? new Set<number>();
    for (const i of ids) {
      n += c.pop[i];
      set.add(i);
      all.add(i);
    }
    per.set(w.event, set);
    count.set(w.event, (count.get(w.event) ?? 0) + 1);
    people.set(w.id, n);
    shapes.push({ event: w.event, polys });
  }
  let total = 0;
  for (const i of all) total += c.pop[i];
  const groups = [...per].map(([event, set]) => {
    let p = 0;
    for (const i of set) p += c.pop[i];
    return { event, people: p, warnings: count.get(event) ?? 0 };
  });
  groups.sort((a, b) => b.people - a.people || rank(a.event) - rank(b.event));
  const cities: EventCount["cities"] = [];
  for (const [y, x, pop, name, st] of CITIES) {
    let best: string | null = null;
    for (const s of shapes)
      if (
        (best === null || rank(s.event) < rank(best)) &&
        inPolys(x, y, s.polys)
      )
        best = s.event;
    if (best) cities.push({ name, st, pop, event: best });
    if (cities.length >= 5) break;
  }
  return { total, groups, cities, people };
}
