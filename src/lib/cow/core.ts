/**
 * Warning Scorecard (W1-19), the pure part: turns one year of IEM Cow tornado warning
 * verification (warnings plus tornado reports) into small per office and per county sums.
 */
export type Sum = [
  events: number,
  verified: number,
  reports: number,
  warned: number,
  leadSum: number,
];
export type Save = {
  date: string;
  city: string;
  county: string;
  state: string;
  wfo: string;
  lead: number;
  lat: number;
  lon: number;
};
export type CountySum = {
  n: number;
  w: number;
  lead: number;
  lat: number;
  lon: number;
};
export type YearSum = {
  year: number;
  built: string;
  nat: Sum;
  offices: Record<string, Sum>;
  /** Mean warning center per office (for the dot map). */
  where: Record<string, [number, number]>;
  counties: Record<string, CountySum>;
  saves: Save[];
};

type F = { properties: Record<string, unknown> };
const num = (v: unknown) =>
  typeof v === "number" && isFinite(v) ? v : Number(v) || 0;
const str = (v: unknown) => (typeof v === "string" ? v : "");
const empty = (): Sum => [0, 0, 0, 0, 0];

export function summarize(
  year: number,
  events: F[],
  reports: F[],
  now = new Date(),
): YearSum {
  const nat = empty();
  const offices: Record<string, Sum> = {};
  const geo: Record<string, [number, number, number]> = {};
  for (const e of events) {
    const p = e.properties;
    const wfo = str(p.wfo);
    if (!wfo) continue;
    const s = (offices[wfo] ??= empty());
    const v = p.verify === true || p.verify === 1 ? 1 : 0;
    s[0]++;
    s[1] += v;
    nat[0]++;
    nat[1] += v;
    const lat = num(p.lat0);
    const lon = num(p.lon0);
    if (lat && lon) {
      const g = (geo[wfo] ??= [0, 0, 0]);
      g[0] += lat;
      g[1] += lon;
      g[2]++;
    }
  }
  const counties: Record<string, CountySum> = {};
  const saves: Save[] = [];
  for (const r of reports) {
    const p = r.properties;
    const wfo = str(p.wfo);
    const warned = p.warned === true || p.warned === 1;
    const lead = Math.max(0, num(p.leadtime));
    const s = (offices[wfo] ??= empty());
    s[2]++;
    nat[2]++;
    if (warned) {
      s[3]++;
      s[4] += lead;
      nat[3]++;
      nat[4] += lead;
    }
    const key = `${str(p.county)}|${str(p.state)}`;
    if (key !== "|") {
      const c = (counties[key] ??= { n: 0, w: 0, lead: 0, lat: 0, lon: 0 });
      c.n++;
      c.lat += num(p.lat0);
      c.lon += num(p.lon0);
      if (warned) {
        c.w++;
        c.lead += lead;
      }
    }
    if (warned && lead >= 30)
      saves.push({
        date: str(p.valid).slice(0, 10),
        city: str(p.city),
        county: str(p.county),
        state: str(p.state),
        wfo,
        lead,
        lat: +num(p.lat0).toFixed(3),
        lon: +num(p.lon0).toFixed(3),
      });
  }
  const where: Record<string, [number, number]> = {};
  for (const [k, g] of Object.entries(geo))
    where[k] = [+(g[0] / g[2]).toFixed(2), +(g[1] / g[2]).toFixed(2)];
  // One save per storm day and office, the longest lead.
  const best = new Map<string, Save>();
  for (const s of saves) {
    const k = `${s.date}${s.wfo}`;
    if ((best.get(k)?.lead ?? -1) < s.lead) best.set(k, s);
  }
  return {
    year,
    built: now.toISOString(),
    nat,
    offices,
    where,
    counties,
    saves: [...best.values()].sort((a, b) => b.lead - a.lead).slice(0, 12),
  };
}

export const pod = (s: Sum) => (s[2] ? s[3] / s[2] : null);
export const far = (s: Sum) => (s[0] ? (s[0] - s[1]) / s[0] : null);
export const lead = (s: Sum) => (s[3] ? s[4] / s[3] : null);
export function add(a: Sum, b: Sum): Sum {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2], a[3] + b[3], a[4] + b[4]];
}

export type Scorecard = {
  built: string;
  first: number;
  last: number;
  /** National POD, FAR and lead time by year. */
  trend: { year: number; s: Sum }[];
  /** Per office: every year's sums plus where its warnings center. */
  offices: Record<string, { at: [number, number]; years: Record<number, Sum> }>;
  /** County → [reports, warned, mean lead, lat, lon], every year together. */
  counties: Record<string, [number, number, number, number, number]>;
  saves: Save[];
};

export function combine(years: YearSum[]): Scorecard {
  const sorted = [...years].sort((a, b) => a.year - b.year);
  const offices: Scorecard["offices"] = {};
  const cs: Record<string, CountySum> = {};
  for (const y of sorted) {
    for (const [wfo, s] of Object.entries(y.offices)) {
      const o = (offices[wfo] ??= { at: [0, 0], years: {} });
      o.years[y.year] = s;
      if (y.where[wfo]) o.at = y.where[wfo];
    }
    for (const [k, c] of Object.entries(y.counties)) {
      const t = (cs[k] ??= { n: 0, w: 0, lead: 0, lat: 0, lon: 0 });
      t.n += c.n;
      t.w += c.w;
      t.lead += c.lead;
      t.lat += c.lat;
      t.lon += c.lon;
    }
  }
  for (const k of Object.keys(offices))
    if (!offices[k].at[0]) delete offices[k];
  const counties: Scorecard["counties"] = {};
  for (const [k, c] of Object.entries(cs))
    counties[k] = [
      c.n,
      c.w,
      c.w ? +(c.lead / c.w).toFixed(1) : 0,
      +(c.lat / c.n).toFixed(2),
      +(c.lon / c.n).toFixed(2),
    ];
  return {
    built: new Date().toISOString(),
    first: sorted[0]?.year ?? 0,
    last: sorted.at(-1)?.year ?? 0,
    trend: sorted.map((y) => ({ year: y.year, s: y.nat })),
    offices,
    counties,
    saves: sorted
      .flatMap((y) => y.saves)
      .sort((a, b) => b.lead - a.lead)
      .slice(0, 12),
  };
}

/** Sum an office over a span of years (small offices read better over several). */
export function span(
  years: Record<number, Sum>,
  from: number,
  to: number,
): Sum {
  let t = empty();
  for (let y = from; y <= to; y++) if (years[y]) t = add(t, years[y]);
  return t;
}
