/**
 * Nowcast (Fix list #43 spec §9.3): the next 48 hours from four models side by side, what each
 * says about rain timing, totals, gusts and temperature, and how far apart they are. Shared by
 * the Nowcast tab and the "Why the models disagree" route. Open-Meteo, free.
 * The spec's NAM 3 km returns nothing from Open-Meteo, so the NWS's own blend (NBM) stands in.
 */
export const NC_MODELS = [
  { id: "gfs_hrrr", label: "HRRR", key: "nowcast:hrrr", def: "#ff7a45" },
  { id: "ncep_nbm_conus", label: "NBM", key: "nowcast:nbm", def: "#59e0c2" },
  { id: "gfs_global", label: "GFS", key: "nowcast:gfs", def: "#5ac8fa" },
  { id: "ecmwf_ifs025", label: "ECMWF", key: "nowcast:ecmwf", def: "#f5c86b" },
] as const;
export type NcModelId = (typeof NC_MODELS)[number]["id"];

export const ncUrl = (lat: number, lon: number) =>
  `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&hourly=temperature_2m,precipitation,wind_gusts_10m,precipitation_probability&models=${NC_MODELS.map((m) => m.id).join(",")}&forecast_hours=48&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch&timezone=auto`;

export const trendUrl = (lat: number, lon: number) =>
  `https://previous-runs-api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&hourly=temperature_2m,precipitation,temperature_2m_previous_day1,precipitation_previous_day1,temperature_2m_previous_day2,precipitation_previous_day2&forecast_days=3&temperature_unit=fahrenheit&precipitation_unit=inch&timezone=auto`;

type V = (number | null)[];
export type NcSeries = {
  time: string[];
  models: Record<NcModelId, { temp: V; rain: V; gust: V; pop: V }>;
};

export function parseNc(j: { hourly: Record<string, V | string[]> }): NcSeries {
  const h = j.hourly;
  const pick = (v: string, m: string) => (h[`${v}_${m}`] as V) ?? [];
  const models = Object.fromEntries(
    NC_MODELS.map((m) => [
      m.id,
      {
        temp: pick("temperature_2m", m.id),
        rain: pick("precipitation", m.id),
        gust: pick("wind_gusts_10m", m.id),
        pop: pick("precipitation_probability", m.id),
      },
    ]),
  ) as NcSeries["models"];
  return { time: h.time as string[], models };
}

export type NcSummary = {
  id: NcModelId;
  label: string;
  /** Hours from now when rain (0.01 in an hour or more) starts and stops; null when dry. */
  start: number | null;
  end: number | null;
  total: number;
  maxGust: number | null;
  high: number | null;
  low: number | null;
  /** Hours this model covers (the HRRR's shorter runs reach 18). */
  hours: number;
};

const nums = (a: V) => a.filter((v): v is number => v != null);

export function summarize(s: NcSeries): NcSummary[] {
  return NC_MODELS.map((m) => {
    const d = s.models[m.id];
    const hours = d.temp.filter((v) => v != null).length;
    const wet = d.rain.map((v) => (v ?? 0) >= 0.01);
    const start = wet.indexOf(true);
    const end = start < 0 ? -1 : wet.lastIndexOf(true);
    const t = nums(d.temp);
    const g = nums(d.gust);
    return {
      id: m.id,
      label: m.label,
      start: start < 0 ? null : start,
      end: end < 0 ? null : end + 1,
      total: Math.round(nums(d.rain).reduce((a, b) => a + b, 0) * 100) / 100,
      maxGust: g.length ? Math.round(Math.max(...g)) : null,
      high: t.length ? Math.round(Math.max(...t)) : null,
      low: t.length ? Math.round(Math.min(...t)) : null,
      hours,
    };
  }).filter((x) => x.hours > 0);
}

/**
 * 0 to 100 from how far apart the models are: the average temperature spread (°F), how many
 * hours apart they start the rain, and how different their totals are.
 */
export function confidence(s: NcSeries, sums: NcSummary[]) {
  const ids = sums.map((x) => x.id);
  let spread = 0;
  let n = 0;
  for (let i = 0; i < s.time.length; i++) {
    const v = ids
      .map((id) => s.models[id].temp[i])
      .filter((x): x is number => x != null);
    if (v.length < 2) continue;
    spread += Math.max(...v) - Math.min(...v);
    n++;
  }
  const temp = n ? spread / n : 0;
  const wet = sums.filter((x) => x.total >= 0.05);
  const starts = wet.map((x) => x.start!).filter((x) => x != null);
  const timing =
    starts.length > 1 ? Math.max(...starts) - Math.min(...starts) : 0;
  // Some models wet and others dry is the biggest disagreement of all.
  const split = wet.length > 0 && wet.length < sums.length;
  const totals = sums.map((x) => x.total);
  const ratio =
    wet.length > 0
      ? (Math.max(...totals) + 0.02) / (Math.min(...totals) + 0.02)
      : 1;
  const score = Math.round(
    Math.max(
      0,
      Math.min(
        100,
        100 -
          Math.min(40, temp * 7) -
          Math.min(25, timing * 2.5) -
          (split ? 20 : Math.min(20, (ratio - 1) * 6)),
      ),
    ),
  );
  return {
    score,
    label: score >= 67 ? "High" : score >= 40 ? "Medium" : "Low",
    temp: Math.round(temp * 10) / 10,
    timing,
    split,
  } as const;
}

/** "Starts in 3 h, ends in 9 h, 0.42 in" for the opinion prompt and the table. */
export function line(x: NcSummary) {
  return x.start == null
    ? `${x.label}: dry; high ${x.high}°F, low ${x.low}°F, gusts to ${x.maxGust} mph (covers ${x.hours} h)`
    : `${x.label}: rain from +${x.start} h to +${x.end} h, ${x.total.toFixed(2)} in; high ${x.high}°F, low ${x.low}°F, gusts to ${x.maxGust} mph (covers ${x.hours} h)`;
}
