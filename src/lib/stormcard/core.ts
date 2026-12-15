/**
 * Storm of the Day Card (W3-3), the pure part. A day's SPC storm reports are chained into
 * storms (a report joins the storm whose last report is close enough in time and space for a
 * storm moving up to about 55 mph), each storm is scored from its hail, wind, tornadoes, report
 * count and distance, and the top one becomes a card with a rarity from Common to Legendary.
 */
export type Kind = "torn" | "hail" | "wind";
export type Rpt = {
  kind: Kind;
  t: number;
  lat: number;
  lon: number;
  mag: number;
  place: string;
  st: string;
};
export const RARITY = [
  "Common",
  "Uncommon",
  "Rare",
  "Epic",
  "Legendary",
] as const;
export type Rarity = (typeof RARITY)[number];

export type Card = {
  day: string;
  no: number;
  name: string;
  states: string[];
  start: number;
  end: number;
  peak: number;
  hail: number;
  wind: number;
  torn: number;
  reports: number;
  miles: number;
  score: number;
  rarity: Rarity;
  track: [number, number][];
  points: { kind: Kind; lat: number; lon: number; mag: number; t: number }[];
  bbox: [number, number, number, number];
  others: number;
};

/** Parses SPC's `*_rpts_filtered.csv` (three tables, UTC HHMM times on a 12Z to 12Z day). */
export function parseRpts(day: string, csv: string): Rpt[] {
  const base = Date.parse(`${day}T00:00:00Z`);
  const out: Rpt[] = [];
  let kind: Kind | null = null;
  for (const line of csv.split(/\r?\n/)) {
    if (!line.trim()) continue;
    if (line.startsWith("Time,F_Scale")) kind = "torn";
    else if (line.startsWith("Time,Speed")) kind = "wind";
    else if (line.startsWith("Time,Size")) kind = "hail";
    else if (kind) {
      const c = line.split(",");
      if (c.length < 7) continue;
      const hhmm = Number(c[0]);
      const lat = Number(c[5]);
      const lon = Number(c[6]);
      if (
        !Number.isFinite(hhmm) ||
        !Number.isFinite(lat) ||
        !Number.isFinite(lon)
      )
        continue;
      const h = Math.floor(hhmm / 100);
      const m = hhmm % 100;
      const t = base + (h < 12 ? 86400_000 : 0) + (h * 60 + m) * 60_000;
      const raw = Number(c[1]);
      const mag =
        kind === "hail"
          ? Number.isFinite(raw)
            ? raw / 100
            : 0
          : kind === "wind"
            ? Number.isFinite(raw)
              ? raw
              : 0
            : 1;
      out.push({
        kind,
        t,
        lat,
        lon,
        mag,
        place: c[2].replace(/^\d+\s*[NSEW]{1,3}\s+/, ""),
        st: c[4],
      });
    }
  }
  return out.sort((a, b) => a.t - b.t);
}

export function km(
  a: { lat: number; lon: number },
  b: { lat: number; lon: number },
) {
  const r = Math.PI / 180;
  const x = (b.lon - a.lon) * r * Math.cos(((a.lat + b.lat) / 2) * r);
  const y = (b.lat - a.lat) * r;
  return Math.hypot(x, y) * 6371;
}

/** Chains reports into storms: within 25 km plus 1.1 km a minute of the storm's last report, an hour apart at most, 7 hours long at most. */
export function cluster(list: Rpt[]): Rpt[][] {
  const storms: Rpt[][] = [];
  for (const r of list) {
    let best: Rpt[] | null = null;
    let bd = Infinity;
    for (const s of storms) {
      const last = s[s.length - 1];
      const dt = (r.t - last.t) / 60_000;
      if (dt > 60 || r.t - s[0].t > 7 * 3600_000) continue;
      const d = km(last, r);
      if (d <= 25 + 1.1 * dt && d < bd) {
        bd = d;
        best = s;
      }
    }
    if (best) best.push(r);
    else storms.push([r]);
  }
  return storms;
}

/** Running mean of three, so a scatter of reports reads as one track. */
export function trackOf(s: Rpt[]): [number, number][] {
  return s.map((_, i) => {
    const w = s.slice(Math.max(0, i - 1), i + 2);
    return [
      w.reduce((a, r) => a + r.lon, 0) / w.length,
      w.reduce((a, r) => a + r.lat, 0) / w.length,
    ];
  });
}

export function scoreOf(s: Rpt[], miles: number) {
  const hail = Math.max(
    0,
    ...s.filter((r) => r.kind === "hail").map((r) => r.mag),
  );
  const wind = Math.max(
    0,
    ...s.filter((r) => r.kind === "wind").map((r) => r.mag),
  );
  const torn = s.filter((r) => r.kind === "torn").length;
  return (
    torn * 9 +
    hail * 11 +
    Math.max(0, wind - 58) * 0.7 +
    s.length * 0.6 +
    miles / 15
  );
}

export function rarityOf(
  score: number,
  torn: number,
  hail: number,
  wind: number,
): Rarity {
  let i =
    score >= 160 ? 4 : score >= 95 ? 3 : score >= 55 ? 2 : score >= 28 ? 1 : 0;
  if (torn >= 15 || hail >= 5) i = Math.max(i, 4);
  else if (torn >= 5 || hail >= 4 || wind >= 100) i = Math.max(i, 3);
  else if (torn >= 1 || hail >= 2 || wind >= 80) i = Math.max(i, 2);
  return RARITY[i];
}

/** The card number: the day of the year, so every day has its own. */
export function cardNo(day: string) {
  return (
    Math.round(
      (Date.parse(`${day}T00:00:00Z`) -
        Date.parse(`${day.slice(0, 4)}-01-01T00:00:00Z`)) /
        86400_000,
    ) + 1
  );
}

export function stormOfDay(day: string, list: Rpt[]): Card | null {
  const storms = cluster(list).filter((s) => s.length >= 3);
  if (!storms.length) return null;
  const ranked = storms
    .map((s) => {
      const tr = trackOf(s);
      let k = 0;
      for (let i = 1; i < tr.length; i++)
        k += km(
          { lon: tr[i - 1][0], lat: tr[i - 1][1] },
          { lon: tr[i][0], lat: tr[i][1] },
        );
      const miles = k * 0.621371;
      return { s, tr, miles, score: scoreOf(s, miles) };
    })
    .sort((a, b) => b.score - a.score);
  const { s, tr, miles, score } = ranked[0];
  const hail = Math.max(
    0,
    ...s.filter((r) => r.kind === "hail").map((r) => r.mag),
  );
  const wind = Math.max(
    0,
    ...s.filter((r) => r.kind === "wind").map((r) => r.mag),
  );
  const torn = s.filter((r) => r.kind === "torn").length;
  // The peak: the first tornado, else the biggest hail, else the strongest gust.
  const peakR =
    s.find((r) => r.kind === "torn") ??
    [...s].sort(
      (a, b) =>
        (b.kind === "hail" ? b.mag * 30 : b.mag) -
        (a.kind === "hail" ? a.mag * 30 : a.mag),
    )[0];
  const lats = s.map((r) => r.lat);
  const lons = s.map((r) => r.lon);
  const pad = 0.45;
  let [w, so, e, n] = [
    Math.min(...lons) - pad,
    Math.min(...lats) - pad,
    Math.max(...lons) + pad,
    Math.max(...lats) + pad,
  ];
  // Square it (in km) so the radar portrait fills the card's frame.
  const midLat = (so + n) / 2;
  const kx = Math.cos((midLat * Math.PI) / 180);
  const wx = (e - w) * kx;
  const hy = n - so;
  if (wx > hy) {
    const g = (wx - hy) / 2;
    so -= g;
    n += g;
  } else {
    const g = (hy - wx) / 2 / kx;
    w -= g;
    e += g;
  }
  return {
    day,
    no: cardNo(day),
    name: `The ${peakR.place.replace(/\b(\w)(\w*)/g, (_, a: string, b: string) => a + b.toLowerCase())} Storm`,
    states: [...new Set(s.map((r) => r.st))],
    start: s[0].t,
    end: s[s.length - 1].t,
    peak: peakR.t,
    hail,
    wind,
    torn,
    reports: s.length,
    miles: Math.round(miles),
    score: Math.round(score),
    rarity: rarityOf(score, torn, hail, wind),
    track: tr.map(([x, y]) => [
      Math.round(x * 1000) / 1000,
      Math.round(y * 1000) / 1000,
    ]),
    points: s.map((r) => ({
      kind: r.kind,
      lat: r.lat,
      lon: r.lon,
      mag: r.mag,
      t: r.t,
    })),
    bbox: [w, so, e, n].map((v) => Math.round(v * 1000) / 1000) as Card["bbox"],
    others: storms.length - 1,
  };
}
