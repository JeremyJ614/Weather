import { FIGHTERS, type FighterKey } from "./showdown-core";

/** One model's high for one city on one day, and how far off it was (forecast minus measured). */
export type Miss = {
  day: string;
  model: string;
  town: string;
  hi: number | null;
  hi_err: number | null;
};
type Per<T> = Record<FighterKey, T>;
export type Standings = {
  /** The finished days, newest first. */
  days: string[];
  /** Best first: the smallest average miss, then the most cities won. */
  order: FighterKey[];
  models: Per<{
    avg: number;
    wins: number;
    bust: { name: string; miss: number };
  }>;
  /** By city: the measured high (newest day), each model's miss and its size, and who was closest. */
  towns: Map<
    string,
    { real: number; miss: Per<number>; size: Per<number>; won: FighterKey[] }
  >;
};
const NAMES: Record<string, string> = {
  DFW: "Dallas",
  IAH: "Houston",
  IAD: "Washington",
  LGA: "New York",
  MSP: "Minneapolis",
  ORD: "Chicago",
  MCI: "Kansas City",
  SEA: "Seattle",
  PDX: "Portland",
  SFO: "San Francisco",
  LAX: "Los Angeles",
  PHX: "Phoenix",
  LAS: "Las Vegas",
  SLC: "Salt Lake City",
  DEN: "Denver",
  ABQ: "Albuquerque",
  OKC: "Oklahoma City",
  STL: "St. Louis",
  BNA: "Nashville",
  ATL: "Atlanta",
  MIA: "Miami",
  CLT: "Charlotte",
  BOS: "Boston",
  DTW: "Detroit",
  OMA: "Omaha",
};

/**
 * The battle's result over the newest `span` finished days. Only cities where every model has a
 * score count, so nobody wins by sitting out.
 */
export function standings(rows: Miss[], span: number): Standings | null {
  const keys = FIGHTERS.map((f) => f.key) as FighterKey[];
  const by = new Map<string, Map<string, Miss>>();
  for (const r of rows) {
    if (r.hi == null || r.hi_err == null) continue;
    const k = `${r.day}|${r.town}`;
    if (!by.has(k)) by.set(k, new Map());
    by.get(k)!.set(r.model, r);
  }
  const full = [...by].filter(([, m]) => keys.every((k) => m.has(k)));
  const count = new Map<string, number>();
  for (const [k] of full)
    count.set(k.slice(0, 10), (count.get(k.slice(0, 10)) ?? 0) + 1);
  const days = [...count]
    .filter(([, n]) => n >= 10)
    .map(([d]) => d)
    .sort()
    .reverse()
    .slice(0, span);
  if (!days.length) return null;
  const towns: Standings["towns"] = new Map();
  const of = <T>(f: (k: FighterKey) => T) =>
    Object.fromEntries(keys.map((k) => [k, f(k)])) as Per<T>;
  const bust = of(() => ({ name: "", miss: 0 }));
  const list = new Map<string, Map<string, Miss>[]>();
  for (const [k, m] of full) {
    if (!days.includes(k.slice(0, 10))) continue;
    const t = k.slice(11);
    list.set(t, [...(list.get(t) ?? []), m]);
  }
  for (const [t, ms] of list) {
    ms.sort((a, b) => (a.get("gfs")!.day < b.get("gfs")!.day ? 1 : -1));
    const mean = (f: (m: Miss) => number) =>
      of((k) => ms.reduce((a, m) => a + f(m.get(k)!), 0) / ms.length);
    const size = mean((m) => Math.abs(m.hi_err!));
    const low = Math.min(...keys.map((k) => size[k]));
    const g = ms[0].get("gfs")!;
    towns.set(t, {
      real: g.hi! - g.hi_err!,
      miss: mean((m) => m.hi_err!),
      size,
      won: keys.filter((k) => size[k] <= low + 1e-9),
    });
    for (const m of ms)
      for (const k of keys)
        if (Math.abs(m.get(k)!.hi_err!) > Math.abs(bust[k].miss))
          bust[k] = { name: NAMES[t] ?? t, miss: m.get(k)!.hi_err! };
  }
  const all = [...towns.values()];
  const models = of((k) => ({
    avg: all.reduce((a, t) => a + t.size[k], 0) / all.length,
    wins: all.filter((t) => t.won.includes(k)).length,
    bust: bust[k],
  }));
  const order = [...keys].sort(
    (a, b) => models[a].avg - models[b].avg || models[b].wins - models[a].wins,
  );
  return { days, order, models, towns };
}
