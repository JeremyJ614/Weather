/**
 * Warming Stripes Story (Jay's Social Corner, list W4): one stripe per year, colored by how far
 * that year's average temperature sits from the city's own 1971 to 2000 average. Data only:
 * NOAA's annual averages (`stripes.json`, rebuilt each January by `scripts/build-stripes.ts`).
 * Pure, so it is tested.
 */
export type StripeCity = {
  id: string;
  name: string;
  st: string;
  lat: number;
  lon: number;
  pop: number;
  /** Annual average °F from `first`, null where the year has too many missing days. */
  t: (number | null)[];
};
export type StripeData = {
  built: string;
  first: number;
  last: number;
  cities: StripeCity[];
};

/** Steps in the diverging color scale (blue cooler, red warmer). */
export const STEPS = 16;

const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / (v.length || 1);

/** A city's own average over the reference years. */
export function baseline(
  city: StripeCity,
  first: number,
  from = 1971,
  to = 2000,
) {
  const v = city.t.filter(
    (x, i): x is number => x != null && first + i >= from && first + i <= to,
  );
  return v.length ? mean(v) : null;
}

/** How far a stripe can swing before it is the darkest color: 2.6 spreads of the 1901 to 2000 years, at least 1.5 °F. */
export function spread(city: StripeCity, first: number) {
  const v = city.t.filter(
    (x, i): x is number => x != null && first + i >= 1901 && first + i <= 2000,
  );
  if (v.length < 10) return 3;
  const m = mean(v);
  const sd = Math.sqrt(mean(v.map((x) => (x - m) ** 2)));
  return Math.max(1.5, 2.6 * sd);
}

/** Which of the `n` colors a year gets, 0 the coolest. */
export function stripeIndex(anomaly: number, scale: number, n = STEPS) {
  const k = Math.floor(((anomaly / scale + 1) / 2) * n);
  return Math.min(n - 1, Math.max(0, k));
}

/** The coolest and warmest years on record. */
export function extremes(city: StripeCity, first: number) {
  let cool: { year: number; f: number } | null = null;
  let warm: { year: number; f: number } | null = null;
  city.t.forEach((f, i) => {
    if (f == null) return;
    if (!cool || f < cool.f) cool = { year: first + i, f };
    if (!warm || f > warm.f) warm = { year: first + i, f };
  });
  return cool && warm
    ? {
        cool: cool as { year: number; f: number },
        warm: warm as { year: number; f: number },
      }
    : null;
}

/** The listed city nearest a place, with the miles between. */
export function nearestCity(cities: StripeCity[], lat: number, lon: number) {
  const k = Math.cos((lat * Math.PI) / 180);
  let best = cities[0];
  let bd = Infinity;
  for (const c of cities) {
    const d = (c.lat - lat) ** 2 + ((c.lon - lon) * k) ** 2;
    if (d < bd) {
      bd = d;
      best = c;
    }
  }
  return { city: best, miles: Math.sqrt(bd) * 69.1 };
}

/** The cities on the national grid: the featured one, then the biggest others. */
export function gridCities(
  cities: StripeCity[],
  featured: StripeCity,
  count = 24,
) {
  const rest = cities
    .filter((c) => c.id !== featured.id)
    .sort((a, b) => b.pop - a.pop)
    .slice(0, count - 1);
  return [featured, ...rest].sort((a, b) => b.lat - a.lat);
}

/** A listed city by name, "Phoenix" or "Phoenix, AZ" (null when none matches). */
export function findCity(cities: StripeCity[], q: string) {
  const [name = "", st = ""] = q
    .toLowerCase()
    .split(",")
    .map((x) => x.trim());
  if (name.length < 2) return null;
  const inSt = (c: StripeCity) => !st || c.st.toLowerCase() === st;
  return (
    cities.find((c) => c.name.toLowerCase() === name && inSt(c)) ??
    cities.find((c) => c.name.toLowerCase().startsWith(name) && inSt(c)) ??
    null
  );
}

/** Each decade's average against `base`, for decades with at least five good years. */
export function decadeMeans(city: StripeCity, first: number, base: number) {
  const by = new Map<number, number[]>();
  city.t.forEach((f, i) => {
    if (f == null) return;
    const d = Math.floor((first + i) / 10) * 10;
    by.set(d, [...(by.get(d) ?? []), f]);
  });
  return [...by.entries()]
    .filter(([, v]) => v.length >= 5)
    .sort((a, b) => a[0] - b[0])
    .map(([start, v]) => ({ start, years: v.length, anomaly: mean(v) - base }));
}

/** The average of each year and the `win - 1` before it (null until five good years are in). */
export function runningMean(t: (number | null)[], win = 10) {
  return t.map((_, i) => {
    const v = t
      .slice(Math.max(0, i - win + 1), i + 1)
      .filter((x): x is number => x != null);
    return v.length >= Math.min(win, 5) ? mean(v) : null;
  });
}
