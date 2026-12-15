/**
 * Outbreak Size Forecast (W2-15), the pure part. SPC's tornado outlook already holds the
 * day's ingredients (shear, instability, moisture and how storms will organize): the areas
 * it covers at each tornado chance say how big a day can get. This finds the past days whose
 * morning outlook looked most like today's (2005 to SPC's last finished year, about 4,300
 * days for Day 1 and 1,000 for Day 2) and turns what those days really produced into a spread
 * of 13 outcomes. Tested by leaving each day out: about a third closer than climatology.
 */
export type Areas = {
  /** Thousand km² inside at least 2, 5, 10, 15, 30, 45 and 60% tornado chance. */
  a: [number, number, number, number, number, number, number];
  /** Hatched (or CIG) area, thousand km². */
  sig: number;
  /** Month 1 to 12. */
  month: number;
};
export type Table = {
  cols: string[];
  rows: number[][];
  zero: { days: number; mean: number; p90: number; max: number };
};

/** How much each band counts in the match: the big chances matter most. */
const W = [0.4, 0.8, 1.3, 1.6, 1.8, 1.8, 1.8, 1.5];
const K = 40;

/** The 13 outcomes the engine spreads its chance across. */
export const BINS: { lo: number; hi: number; label: string }[] = [
  { lo: 0, hi: 0, label: "None" },
  { lo: 1, hi: 2, label: "1–2" },
  { lo: 3, hi: 5, label: "3–5" },
  { lo: 6, hi: 9, label: "6–9" },
  { lo: 10, hi: 14, label: "10–14" },
  { lo: 15, hi: 19, label: "15–19" },
  { lo: 20, hi: 29, label: "20–29" },
  { lo: 30, hi: 39, label: "30–39" },
  { lo: 40, hi: 49, label: "40–49" },
  { lo: 50, hi: 74, label: "50–74" },
  { lo: 75, hi: 99, label: "75–99" },
  { lo: 100, hi: 149, label: "100–149" },
  { lo: 150, hi: Infinity, label: "150+" },
];

const vec = (a: number[], sig: number) =>
  [...a, sig].map((x, i) => Math.log1p(Math.max(0, x)) * W[i]);

export type Analog = {
  date: string;
  n: number;
  ef2: number;
  max: number;
  /** 0 to 100, how alike the outlooks were. */
  match: number;
  lat: number;
  lon: number;
  a: number[];
  sig: number;
};
export type Outlook = {
  bins: number[];
  /** Likely range (middle half) and possible range (10th to 90th percentile). */
  likely: [number, number];
  possible: [number, number];
  median: number;
  chance: { "10": number; "20": number; "50": number; strong: number };
  analogs: Analog[];
  /** How the day compares with the past days that had any tornado area at all. */
  rank: number;
};

function ncdf(x: number) {
  // Abramowitz and Stegun 7.1.26
  const t = 1 / (1 + 0.3275911 * Math.abs(x / Math.SQRT2));
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) *
      t +
      0.254829592) *
      t *
      Math.exp(-(x * x) / 2);
  return x >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

const dateOf = (n: number) => {
  const s = String(n);
  return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
};

export function forecast(t: Table, x: Areas): Outlook | null {
  if (x.a[0] <= 0) return null;
  const f = vec(x.a, x.sig);
  const scored = t.rows.map((r) => {
    const g = vec(r.slice(1, 8), r[8]);
    const m = Math.floor(r[0] / 100) % 100;
    const dm = Math.min(Math.abs(m - x.month), 12 - Math.abs(m - x.month));
    const d =
      Math.sqrt(f.reduce((s, v, i) => s + (v - g[i]) ** 2, 0)) + 0.08 * dm;
    return { r, d };
  });
  scored.sort((a, b) => a.d - b.d);
  const near = scored.slice(0, K);
  const ws = near.map((s) => 1 / (s.d + 0.25));
  const tot = ws.reduce((a, b) => a + b, 0);
  // Smooth each analog's count on a log scale so close outcomes share the chance.
  const bw = 0.22;
  const edge = (c: number) => Math.log1p(c);
  const bins = BINS.map((b) => {
    const lo = b.lo === 0 ? -Infinity : edge(b.lo - 0.5);
    const hi = b.hi === Infinity ? Infinity : edge(b.hi + 0.5);
    let p = 0;
    near.forEach((s, i) => {
      const mu = Math.log1p(s.r[12]);
      p +=
        ws[i] *
        (ncdf((hi - mu) / bw) - (lo === -Infinity ? 0 : ncdf((lo - mu) / bw)));
    });
    return p / tot;
  });
  const sum = bins.reduce((a, b) => a + b, 0);
  for (let i = 0; i < bins.length; i++) bins[i] /= sum;
  const sorted = near
    .map((s, i) => [s.r[12], ws[i] / tot] as const)
    .sort((a, b) => a[0] - b[0]);
  const q = (p: number) => {
    let acc = 0;
    for (const [n, w] of sorted) {
      acc += w;
      if (acc >= p) return n;
    }
    return sorted.at(-1)![0];
  };
  const over = (k: number) =>
    near.reduce((a, s, i) => a + (s.r[12] >= k ? ws[i] : 0), 0) / tot;
  const strong =
    near.reduce((a, s, i) => a + (s.r[13] >= 1 ? ws[i] : 0), 0) / tot;
  const size = f.reduce((a, b) => a + b, 0);
  const below = t.rows.filter(
    (r) => vec(r.slice(1, 8), r[8]).reduce((a, b) => a + b, 0) < size,
  ).length;
  const d0 = near[0].d;
  return {
    bins,
    likely: [q(0.25), q(0.75)],
    possible: [q(0.1), q(0.9)],
    median: q(0.5),
    chance: { "10": over(10), "20": over(20), "50": over(50), strong },
    analogs: near.slice(0, 3).map((s) => ({
      date: dateOf(s.r[0]),
      n: s.r[12],
      ef2: s.r[13],
      max: s.r[14],
      match: Math.round(100 * Math.exp(-(s.d - d0 * 0.5) / 1.2)),
      lat: s.r[10],
      lon: s.r[11],
      a: s.r.slice(1, 8),
      sig: s.r[8],
    })),
    rank: Math.round((100 * below) / t.rows.length),
  };
}

/** What pushed the number up: the parts of the outlook that stand out against past days. */
export function why(x: Areas, o: Outlook): string[] {
  const out: string[] = [];
  const top = [2, 5, 10, 15, 30, 45, 60].filter((_, i) => x.a[i] > 0).at(-1)!;
  out.push(
    `SPC's highest tornado chance today is ${top}%, covering about ${Math.round(x.a[[2, 5, 10, 15, 30, 45, 60].indexOf(top)] * 386)} square miles.`,
  );
  if (x.a[0] > 600)
    out.push(
      "The 2% area is huge, so storms have room to form across many states.",
    );
  else if (x.a[0] < 120)
    out.push(
      "The tornado area is small, which keeps the total low even if storms go.",
    );
  if (x.sig > 0)
    out.push(
      `A strong tornado area (${Math.round(x.sig * 386).toLocaleString()} square miles) is drawn, which past days tie to bigger totals.`,
    );
  if (o.rank >= 90)
    out.push(`This outlook is bigger than ${o.rank}% of past tornado days.`);
  if ([3, 4, 5, 6].includes(x.month) && x.a[2] > 0)
    out.push(
      "Spring setups with a 10% area tend to produce more tornadoes than the same area in other months.",
    );
  if ([7, 8, 9, 12, 1].includes(x.month))
    out.push(
      "This time of year, similar outlooks usually produce fewer tornadoes than in spring.",
    );
  return out;
}
