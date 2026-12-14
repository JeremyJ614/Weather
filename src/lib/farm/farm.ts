/**
 * Farm & Garden Weather (Upgrade A4, pick z01-27): growing degree days, soil temperature and
 * moisture, frost and freeze nights, spray windows (wind, rain and inversions) and field
 * workability. Pure functions over an Open-Meteo answer, so the page and the tests share them.
 */

export type FarmHour = {
  t: string; // local "YYYY-MM-DDTHH:MM"
  temp: number;
  temp80: number | null;
  rh: number;
  wind: number;
  gust: number;
  pop: number;
  rain: number;
  cloud: number;
  soil0: number | null;
  soil6: number | null;
  soil18: number | null;
  soil54: number | null;
  m1: number | null; // m³/m³, 0 to 1 cm
  m3: number | null; // 1 to 3 cm
  m9: number | null; // 3 to 9 cm
  m27: number | null; // 9 to 27 cm
  m81: number | null; // 27 to 81 cm
};
export type FarmDay = {
  date: string;
  max: number;
  min: number;
  rain: number;
  et0: number;
  sunrise: string;
  sunset: string;
};
export type Farm = {
  hours: FarmHour[];
  days: FarmDay[];
  nowIdx: number;
  today: string;
};

type Series = Record<string, (number | string | null)[] | undefined>;
export type MeteoAnswer = {
  utc_offset_seconds?: number;
  hourly?: Series & { time?: string[] };
  daily?: Series & { time?: string[] };
};

export const HOURLY = [
  "temperature_2m",
  "temperature_80m",
  "relative_humidity_2m",
  "wind_speed_10m",
  "wind_gusts_10m",
  "precipitation_probability",
  "precipitation",
  "cloud_cover",
  "soil_temperature_0cm",
  "soil_temperature_6cm",
  "soil_temperature_18cm",
  "soil_temperature_54cm",
  "soil_moisture_0_to_1cm",
  "soil_moisture_1_to_3cm",
  "soil_moisture_3_to_9cm",
  "soil_moisture_9_to_27cm",
  "soil_moisture_27_to_81cm",
] as const;
export const DAILY = [
  "temperature_2m_max",
  "temperature_2m_min",
  "precipitation_sum",
  "et0_fao_evapotranspiration",
  "sunrise",
  "sunset",
] as const;

export function farmUrl(lat: number, lon: number) {
  return (
    `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}` +
    `&hourly=${HOURLY.join(",")}&daily=${DAILY.join(",")}&past_days=7&forecast_days=8&timezone=auto` +
    `&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch`
  );
}

const num = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) ? v : null;
/** The answer as hours and days; `now` picks the current local hour. */
export function parseFarm(a: MeteoAnswer, now = Date.now()): Farm | null {
  const h = a.hourly,
    d = a.daily;
  if (!h?.time?.length || !d?.time?.length) return null;
  const col = (k: string, i: number) => num(h[k]?.[i]);
  const hours: FarmHour[] = h.time
    .map((t, i) => ({
      t,
      temp: col("temperature_2m", i) ?? NaN,
      temp80: col("temperature_80m", i),
      rh: col("relative_humidity_2m", i) ?? 50,
      wind: col("wind_speed_10m", i) ?? 0,
      gust: col("wind_gusts_10m", i) ?? col("wind_speed_10m", i) ?? 0,
      pop: col("precipitation_probability", i) ?? 0,
      rain: col("precipitation", i) ?? 0,
      cloud: col("cloud_cover", i) ?? 0,
      soil0: col("soil_temperature_0cm", i),
      soil6: col("soil_temperature_6cm", i),
      soil18: col("soil_temperature_18cm", i),
      soil54: col("soil_temperature_54cm", i),
      m1: col("soil_moisture_0_to_1cm", i),
      m3: col("soil_moisture_1_to_3cm", i),
      m9: col("soil_moisture_3_to_9cm", i),
      m27: col("soil_moisture_9_to_27cm", i),
      m81: col("soil_moisture_27_to_81cm", i),
    }))
    .filter((x) => Number.isFinite(x.temp));
  const dn = (k: string, i: number) => num(d[k]?.[i]);
  const days: FarmDay[] = d.time
    .map((date, i) => ({
      date,
      max: dn("temperature_2m_max", i) ?? NaN,
      min: dn("temperature_2m_min", i) ?? NaN,
      rain: dn("precipitation_sum", i) ?? 0,
      et0: dn("et0_fao_evapotranspiration", i) ?? 0,
      sunrise: String(d.sunrise?.[i] ?? ""),
      sunset: String(d.sunset?.[i] ?? ""),
    }))
    .filter((x) => Number.isFinite(x.max) && Number.isFinite(x.min));
  const local = new Date(now + (a.utc_offset_seconds ?? 0) * 1000)
    .toISOString()
    .slice(0, 13);
  const nowIdx = Math.max(
    0,
    hours.findIndex((x) => x.t.slice(0, 13) >= local),
  );
  return { hours, days, nowIdx, today: local.slice(0, 10) };
}

/* ── Growing degree days ── */
export type Crop = {
  id: string;
  name: string;
  base: number;
  cap: number;
  start: string;
  stages?: [number, string][];
};
/** Common crops with their base and upper cutoff (°F); season start is a month and day. */
export const CROPS: Crop[] = [
  {
    id: "corn",
    name: "Corn",
    base: 50,
    cap: 86,
    start: "04-20",
    stages: [
      [120, "Emerged (VE)"],
      [475, "Six leaves (V6)"],
      [740, "Ten leaves (V10)"],
      [1400, "Tassel and silk (VT, R1)"],
      [2190, "Dent (R5)"],
      [2700, "Black layer, mature (R6)"],
    ],
  },
  {
    id: "soy",
    name: "Soybeans",
    base: 50,
    cap: 86,
    start: "05-05",
    stages: [
      [130, "Emerged (VE)"],
      [1000, "Flowering (R1)"],
      [2500, "Mature (R7)"],
    ],
  },
  {
    id: "wheat",
    name: "Winter wheat (spring growth)",
    base: 32,
    cap: 95,
    start: "01-01",
    stages: [
      [750, "Greening and tillers"],
      [1150, "Jointing"],
      [1600, "Heading"],
      [2400, "Ripe"],
    ],
  },
  {
    id: "cotton",
    name: "Cotton (DD60)",
    base: 60,
    cap: 95,
    start: "05-01",
    stages: [
      [60, "Emerged"],
      [550, "First square"],
      [1100, "First flower"],
      [2200, "First open boll"],
    ],
  },
  {
    id: "alfalfa",
    name: "Alfalfa",
    base: 41,
    cap: 95,
    start: "03-01",
    stages: [[750, "First cutting"]],
  },
  { id: "garden", name: "Vegetable garden", base: 50, cap: 86, start: "04-15" },
];
const clamp = (v: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, v));
/** Degree days for one day: highs held under the cap, lows lifted to the base (the modified method). */
export const gdd = (max: number, min: number, base: number, cap: number) => {
  const hi = clamp(max, base, cap),
    lo = clamp(min, base, cap);
  return Math.max(0, (hi + lo) / 2 - base);
};
/** The season so far and ahead: a running total by day, from the start date. */
export function gddSeason(
  days: { date: string; max: number; min: number }[],
  c: Crop,
  start: string,
) {
  let sum = 0;
  return days
    .filter((d) => d.date >= start)
    .map((d) => ({
      date: d.date,
      add: gdd(d.max, d.min, c.base, c.cap),
      total: (sum += gdd(d.max, d.min, c.base, c.cap)),
    }));
}

/* ── Frost and freeze ── */
export type FrostLevel = "none" | "frost" | "freeze" | "hard";
export const FROST_LABEL: Record<FrostLevel, string> = {
  none: "No frost",
  frost: "Frost possible",
  freeze: "Freeze",
  hard: "Hard freeze",
};
export const FROST_ADVICE: Record<FrostLevel, string> = {
  none: "Nothing to cover.",
  frost:
    "Cover tender plants (tomatoes, peppers, beans, flowers) before sunset.",
  freeze:
    "Cover or bring in tender plants; drain hoses and protect young fruit blossoms.",
  hard: "Kills most tender plants and can damage hardy ones. Harvest what you can and protect pipes and young trees.",
};
/** Each night's low and its frost risk: clear, calm nights frost above freezing. */
export function frostNights(f: Farm, n = 7) {
  const out: {
    date: string;
    low: number;
    at: string;
    wind: number;
    cloud: number;
    level: FrostLevel;
  }[] = [];
  const dates = [...new Set(f.hours.map((h) => h.t.slice(0, 10)))].filter(
    (d) => d >= f.today,
  );
  for (const date of dates.slice(0, n)) {
    const nx = next(date);
    const night = f.hours.filter(
      (h) =>
        (h.t.slice(0, 10) === date && h.t.slice(11, 13) >= "18") ||
        (h.t.slice(0, 10) === nx && h.t.slice(11, 13) <= "09"),
    );
    if (night.length < 10) continue;
    const low = night.reduce((a, b) => (b.temp < a.temp ? b : a));
    const level: FrostLevel =
      low.temp <= 28
        ? "hard"
        : low.temp <= 32
          ? "freeze"
          : low.temp <= 34 ||
              (low.temp <= 37 && low.wind <= 5 && low.cloud <= 40)
            ? "frost"
            : "none";
    out.push({
      date,
      low: Math.round(low.temp),
      at: low.t,
      wind: Math.round(low.wind),
      cloud: Math.round(low.cloud),
      level,
    });
  }
  return out;
}
const next = (d: string) =>
  new Date(Date.parse(`${d}T12:00:00Z`) + 864e5).toISOString().slice(0, 10);

/* ── Spray windows ── */
export type Spray = "good" | "caution" | "no";
/** One hour for spraying: wind for drift, rain to wash off, an inversion to float it, heat and dry air. */
export function sprayHour(
  hs: FarmHour[],
  i: number,
): { rate: Spray; why: string[] } {
  const h = hs[i],
    why: string[] = [];
  let rate: Spray = "good";
  const worse = (r: Spray, w: string) => {
    why.push(w);
    if (r === "no" || (r === "caution" && rate === "good")) rate = r;
  };
  const ahead = hs.slice(i, i + 4);
  if (
    ahead.slice(0, 3).some((x) => x.rain >= 0.01) ||
    ahead.some((x) => x.pop >= 50)
  )
    worse("no", "Rain soon would wash it off");
  else if (ahead.some((x) => x.pop >= 30))
    worse("caution", "A chance of rain soon");
  const inversion = h.temp80 != null && h.temp80 - h.temp >= 1 && h.wind < 5;
  if (inversion)
    worse("no", "Temperature inversion: spray can hang and drift sideways");
  if (h.wind > 15 || h.gust > 20)
    worse(
      "no",
      `Too windy (${Math.round(h.wind)} mph, gusts ${Math.round(h.gust)})`,
    );
  else if (h.wind > 10)
    worse("caution", `Breezy (${Math.round(h.wind)} mph): watch drift`);
  else if (h.wind < 2 && !inversion)
    worse("caution", "Dead calm: fine droplets can hang in the air");
  if (h.temp >= 90)
    worse("caution", "Hot: some products give off vapor and drift");
  else if (h.temp < 40) worse("caution", "Cold: many products work poorly");
  if (h.rh < 30)
    worse("caution", "Dry air: droplets evaporate before they land");
  return { rate, why };
}
/** Runs of good hours, at least two long, from now on. */
export function sprayWindows(f: Farm, hours = 72) {
  const hs = f.hours,
    out: { from: string; to: string; n: number }[] = [];
  let start = -1;
  for (let i = f.nowIdx; i <= Math.min(hs.length, f.nowIdx + hours); i++) {
    const ok =
      i < hs.length && i < f.nowIdx + hours && sprayHour(hs, i).rate === "good";
    if (ok && start < 0) start = i;
    if (!ok && start >= 0) {
      if (i - start >= 2)
        out.push({ from: hs[start].t, to: hs[i - 1].t, n: i - start });
      start = -1;
    }
  }
  return out;
}

/* ── Soil ── */
export type Wet = "very-dry" | "dry" | "good" | "wet" | "saturated";
export const WET_LABEL: Record<Wet, string> = {
  "very-dry": "Very dry",
  dry: "Dry",
  good: "Good moisture",
  wet: "Wet",
  saturated: "Saturated",
};
/** Volumetric water (m³/m³) in words, for a loam soil. */
export const wetness = (m: number): Wet =>
  m < 0.12
    ? "very-dry"
    : m < 0.2
      ? "dry"
      : m < 0.32
        ? "good"
        : m < 0.4
          ? "wet"
          : "saturated";
/** Planting soil temperatures (°F at seed depth) for common crops. */
export const PLANT_TEMPS: [string, number][] = [
  ["Lettuce, peas, spinach", 40],
  ["Oats and spring wheat", 40],
  ["Potatoes", 45],
  ["Corn", 50],
  ["Soybeans", 54],
  ["Beans and cucumbers", 60],
  ["Tomatoes and peppers", 60],
  ["Squash and melons", 65],
  ["Cotton", 65],
];

/* ── Field workability ── */
export type Work = "frozen" | "too-wet" | "marginal" | "workable";
export const WORK_LABEL: Record<Work, string> = {
  frozen: "Frozen",
  "too-wet": "Too wet",
  marginal: "Marginal",
  workable: "Workable",
};
/** Whether a field can carry equipment that day: top soil water, the day's rain and frozen ground. */
export function workDays(f: Farm) {
  return f.days.map((d, i) => {
    const hs = f.hours.filter((h) => h.t.startsWith(d.date));
    const top = hs
      .map((h) => avg([h.m1, h.m3, h.m9]))
      .filter((x): x is number => x != null);
    const wet = top.length ? top.reduce((a, b) => a + b, 0) / top.length : null;
    const frozen = hs.some((h) => h.soil6 != null && h.soil6 <= 31);
    const before = f.days[i - 1]?.rain ?? 0;
    const w: Work = frozen
      ? "frozen"
      : (wet != null && wet >= 0.4) || d.rain >= 0.5 || before >= 1
        ? "too-wet"
        : (wet != null && wet >= 0.34) || d.rain >= 0.2 || before >= 0.5
          ? "marginal"
          : "workable";
    return { date: d.date, work: w, wet, rain: d.rain };
  });
}
const avg = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x != null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};

/** Rain against what the crop uses (reference evapotranspiration) over the last and next week. */
export function waterBalance(f: Farm) {
  const past = f.days.filter((d) => d.date < f.today).slice(-7),
    ahead = f.days.filter((d) => d.date >= f.today).slice(0, 7);
  const sum = (xs: FarmDay[], k: "rain" | "et0") =>
    xs.reduce((a, d) => a + d[k], 0);
  const p = { rain: sum(past, "rain"), use: sum(past, "et0") },
    a = { rain: sum(ahead, "rain"), use: sum(ahead, "et0") };
  const soon = ahead.slice(0, 3).reduce((s, d) => s + d.rain, 0);
  const water = p.rain - p.use < -0.5 && soon < 0.25;
  return { past: p, ahead: a, soon, water };
}
