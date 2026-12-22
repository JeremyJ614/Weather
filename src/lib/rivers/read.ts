import type { Flow, Gauge, GaugeInfo, Hydro, Level } from "./data";

/** Reading the river gauges: levels, trends, rivers and what a height means. Safe on the client. */

export const ORDER: Level[] = [
  "normal",
  "action",
  "minor",
  "moderate",
  "major",
];
export const rankOf = (l: Level | null | undefined) =>
  l ? ORDER.indexOf(l) : 0;
export const floods = (l: Level | null | undefined) => rankOf(l) >= 2;

type Limits = Pick<Gauge, "action" | "flood" | "moderate" | "major">;

/** A gauge's own levels that have a height, lowest first. */
export const limits = (g: Limits) =>
  (
    [
      ["action", g.action],
      ["minor", g.flood],
      ["moderate", g.moderate],
      ["major", g.major],
    ] as [Level, number | null][]
  )
    .filter((x): x is [Level, number] => x[1] != null)
    .map(([k, v]) => ({ k, v }));

/** The level a height reaches on a gauge's own scale; null when it has none. */
export function levelAt(g: Limits, v: number): Level | null {
  const list = limits(g);
  return list.length
    ? ([...list].reverse().find((m) => v >= m.v)?.k ?? "normal")
    : null;
}

/** "11.2", and no more than one decimal. */
export const ft = (v: number) => (Math.round(v * 10) / 10).toString();

/**
 * How high the water stands in the cross-section, 0 (channel bottom) to 1 (rooftops). The drawing
 * has one bank top, one road and one house: a gauge's own action, flood, moderate and major
 * heights land on them, and anything between is in proportion.
 */
export const MARKS: Record<Exclude<Level, "normal">, number> = {
  action: 0.36,
  minor: 0.48,
  moderate: 0.64,
  major: 0.79,
};
export function waterline(g: Limits, v: number, low?: number | null): number {
  const pts = limits(g).map((m) => ({
    v: m.v,
    y: MARKS[m.k as keyof typeof MARKS],
  }));
  if (!pts.length) return 0.22;
  const climb = Math.max(1, pts.at(-1)!.v - pts[0].v);
  const floor = Math.min(low ?? Infinity, pts[0].v - climb * 2);
  pts.unshift({ v: Math.min(floor, pts[0].v - 0.5), y: 0.1 });
  pts.push({ v: pts.at(-1)!.v + climb, y: 1 });
  if (v <= pts[0].v) return pts[0].y;
  for (let i = 1; i < pts.length; i++)
    if (v <= pts[i].v) {
      const a = pts[i - 1];
      const b = pts[i];
      return a.y + ((b.y - a.y) * (v - a.v)) / Math.max(1e-6, b.v - a.v);
    }
  return 1;
}

/** The change over the last `hours`, from readings that go back that far. */
export function change(obs: Hydro, hours: number): number | null {
  const last = obs.at(-1);
  if (!last) return null;
  const t = Date.parse(last.t) - hours * 3600_000;
  const back = [...obs].reverse().find((p) => Date.parse(p.t) <= t);
  // A gap in the record is not a trend: the older reading must be close to the hour asked for.
  if (!back || t - Date.parse(back.t) > hours * 1800_000) return null;
  return Math.round((last.v - back.v) * 100) / 100;
}

export type Trend = "rising" | "falling" | "steady";
export const trendOf = (d: number | null, hours = 6): Trend | null =>
  d == null
    ? null
    : Math.abs(d) < 0.05 * Math.sqrt(hours)
      ? "steady"
      : d > 0
        ? "rising"
        : "falling";

/** Where the forecast takes a gauge from here. */
export function heading(g: Flow): Trend | null {
  if (!g.crest || g.stage == null) return null;
  return g.crest.stage > g.stage + 0.15 ? "rising" : "falling";
}

const miles = (a: Gauge, b: Gauge) => {
  const r = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * r) / 2) ** 2 +
    Math.cos(a.lat * r) *
      Math.cos(b.lat * r) *
      Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 7917.6 * Math.asin(Math.sqrt(h));
};

export type River<G extends Gauge = Gauge> = {
  key: string;
  name: string;
  states: string[];
  /** Its gauges, worst first; the first one speaks for the river. */
  gauges: G[];
};

/**
 * Gauges gathered into rivers, in the order given (worst first), so one long river in flood is one
 * river and not the whole list. Rivers that share a name in different parts of the country stay
 * apart.
 */
export function byRiver<G extends Gauge>(list: G[]): River<G>[] {
  const out: River<G>[] = [];
  for (const g of list) {
    const key = (g.river || g.name).toLowerCase().replace(/[^a-z0-9]+/g, " ");
    const at = out.find(
      (r) => r.key === key && r.gauges.some((x) => miles(x, g) < 130),
    );
    if (at) {
      at.gauges.push(g);
      if (g.state && !at.states.includes(g.state)) at.states.push(g.state);
    } else
      out.push({
        key,
        name: g.river || g.name,
        states: g.state ? [g.state] : [],
        gauges: [g],
      });
  }
  return out;
}

/** The states with flooding, most gauges first, with how many at each level. */
export function byState(list: Gauge[]) {
  const m = new Map<string, Record<Level, number>>();
  for (const g of list) {
    if (!g.state || g.level === "normal") continue;
    const s =
      m.get(g.state) ??
      ({ normal: 0, action: 0, minor: 0, moderate: 0, major: 0 } as Record<
        Level,
        number
      >);
    s[g.level]++;
    m.set(g.state, s);
  }
  const worth = (s: Record<Level, number>) =>
    s.major * 1000 + s.moderate * 100 + s.minor * 10 + s.action;
  return [...m]
    .map(([state, n]) => ({
      state,
      n,
      flooding: n.minor + n.moderate + n.major,
      all: n.action + n.minor + n.moderate + n.major,
    }))
    .sort((a, b) => worth(b.n) - worth(a.n));
}

/** What floods at this height: the heights already reached (highest first) and the next one up. */
export function ladder(info: GaugeInfo | null | undefined, stage: number) {
  const list = info?.impacts ?? [];
  return {
    reached: list.filter((i) => i.stage <= stage).reverse(),
    next: list.find((i) => i.stage > stage) ?? null,
  };
}

/** Where a height would stand among the record crests ("3rd highest"); null when it wouldn't. */
export function place(info: GaugeInfo | null | undefined, stage: number) {
  if (!info || info.kept < 5) return null;
  const n = info.records.filter((r) => r.stage > stage).length + 1;
  return n <= 10 ? n : null;
}
export const nth = (n: number) =>
  `${n}${n % 100 > 10 && n % 100 < 14 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** The country's rivers in two sentences. */
export function verdict(list: Flow[], stateName: (s: string) => string) {
  const now = list.filter((g) => floods(g.level));
  const major = now.filter((g) => g.level === "major").length;
  const states = new Set(now.map((g) => g.state).filter(Boolean)).size;
  const high = list.filter((g) => g.level === "action").length;
  const next = list.filter(
    (g) => !floods(g.level) && floods(g.crest?.level),
  ).length;
  const w = now[0];
  const head = !now.length
    ? "No river is flooding right now"
    : major
      ? `Major flooding at ${plural(major, "gauge")}`
      : `${plural(now.length, "gauge")} in flood`;
  const over =
    w?.stage != null && w.flood != null && w.stage > w.flood
      ? `, ${ft(w.stage - w.flood)} ${w.units} over flood stage`
      : "";
  const body = w
    ? `${plural(now.length, "gauge is", "gauges are")} in flood across ${plural(states, "state")}. The worst is the ${w.river || w.name}${w.river && w.name !== w.river ? ` at ${w.name}` : ""}, ${stateName(w.state)}${over}.`
    : high
      ? `${plural(high, "gauge is", "gauges are")} running high, just under flood stage.`
      : "Every gauge in the country is below the height that starts to cause trouble.";
  const ahead = next
    ? `${plural(next, "more place is", "more places are")} forecast to flood in the days ahead.`
    : now.length
      ? "No new flooding is in the forecast."
      : "";
  return {
    head,
    body,
    ahead,
    level: (w?.level ?? (high ? "action" : "normal")) as Level,
  };
}
