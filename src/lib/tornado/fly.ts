import { framing } from "@/features/tv/scenes/space/frame";

/**
 * One famous tornado as NOAA's survey teams mapped it (the Damage Assessment Toolkit), ready to be
 * flown (Tornado Fly-Along, upgrade 12.3). Baked once by `scripts/films/fly.py` into
 * `public/data/fly/<id>.json`: the exact path, its width and strength along the way, and the places
 * the teams rated.
 */
export type FlyFile = {
  id: string;
  name: string;
  state: string;
  tz: string;
  ef: number;
  wind: number;
  dead: number;
  hurt: number | null;
  t0: number;
  t1: number;
  km: number;
  mi: number;
  /** Greatest width, meters. */
  width: number;
  lon0: number;
  lat0: number;
  /** Steps in degrees times 100,000: lon, lat, lon, lat… */
  path: number[];
  /** Width in tens of meters and strength at each point of the path. */
  w: number[];
  e: number[];
  /** Rated places: km along times 100, meters to the left, EF. */
  pts: number[];
  surveyed: number;
  /** The worst damage: km along, EF, what it was, what happened. */
  notes: [number, number, string, string][];
};

/** The films on offer, newest first. */
export const FLIGHTS: [string, string][] = [
  ["enderlin-2025", "Enderlin, ND 2025 (EF5)"],
  ["london-2025", "Somerset to London, KY 2025 (EF4)"],
  ["greenfield-2024", "Greenfield, IA 2024 (EF4)"],
  ["rolling-fork-2023", "Rolling Fork, MS 2023 (EF4)"],
  ["mayfield-2021", "Mayfield, KY 2021 (EF4)"],
  ["beauregard-2019", "Beauregard, AL 2019 (EF4)"],
  ["rochelle-2015", "Rochelle to Fairdale, IL 2015 (EF4)"],
  ["vilonia-2014", "Mayflower to Vilonia, AR 2014 (EF4)"],
  ["washington-2013", "Washington, IL 2013 (EF4)"],
  ["moore-2013", "Moore, OK 2013 (EF5)"],
  ["tuscaloosa-2011", "Tuscaloosa to Birmingham, AL 2011 (EF4)"],
  ["philadelphia-2011", "Philadelphia, MS 2011 (EF5)"],
];

export type Flight = {
  file: FlyFile;
  frame: ReturnType<typeof framing>;
  /** Kilometers along at each point, and where each is: x east, z south. */
  s: number[];
  x: number[];
  z: number[];
  /** The stretch that is flown, km along. */
  from: number;
  to: number;
  /** Km along at `k` (0 to 1) of the flight: slow where the damage was worst. */
  at: (k: number) => number;
};

/** A value between a list's points, for `s` km along. */
export function along(list: number[], xs: number[], s: number) {
  let a = 0;
  let b = xs.length - 1;
  if (s <= xs[0]) return list[0];
  if (s >= xs[b]) return list[b];
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (xs[m] <= s) a = m;
    else b = m;
  }
  return list[a] + ((list[b] - list[a]) * (s - xs[a])) / (xs[b] - xs[a] || 1);
}

/** Lays the survey out in kilometers, picks the stretch to fly and how fast to fly each part. */
export function flightOf(file: FlyFile, most = 30): Flight {
  const lon = [file.lon0 * 1e5];
  const lat = [file.lat0 * 1e5];
  for (let i = 0; i < file.path.length; i += 2) {
    lon.push(lon[lon.length - 1] + file.path[i]);
    lat.push(lat[lat.length - 1] + file.path[i + 1]);
  }
  const n = lon.length;
  const s = lon.map((_, i) => (file.km * i) / (n - 1));
  // Harm at each point: strength, and how many places were rated around it.
  const near = s.map((v) => {
    let c = 0;
    for (let i = 0; i < file.pts.length; i += 3)
      if (Math.abs(file.pts[i] / 100 - v) < 0.8) c++;
    return c;
  });
  const busy = Math.max(1, ...near);
  const harm = s.map(
    (_, i) => 0.12 + (file.e[i] / 5) ** 2 + 0.5 * Math.sqrt(near[i] / busy),
  );
  let from = 0;
  let to = file.km;
  if (file.km > most) {
    let best = -1;
    for (let i = 0; i < n && s[i] + most <= file.km + 1e-6; i++) {
      let sum = 0;
      for (let j = i; j < n && s[j] <= s[i] + most; j++) sum += harm[j];
      if (sum > best) {
        best = sum;
        from = s[i];
      }
    }
    to = from + most;
  }
  const mid = from + (to - from) / 2;
  const frame = framing(along(lon, s, mid) / 1e5, along(lat, s, mid) / 1e5);
  const at0 = lon.map((v, i) => frame.to(v / 1e5, lat[i] / 1e5));
  // Time spent on each bit grows with the harm done there, smoothed so the speed never jumps.
  const M = 240;
  const cost = Array.from(
    { length: M },
    (_, i) => 0.35 + along(harm, s, from + ((to - from) * (i + 0.5)) / M),
  );
  const even = cost.map((_, i) => {
    let a = 0;
    let c = 0;
    for (let j = Math.max(0, i - 18); j <= Math.min(M - 1, i + 18); j++) {
      const w = 19 - Math.abs(j - i);
      a += cost[j] * w;
      c += w;
    }
    return a / c;
  });
  const sum = [0];
  for (const c of even) sum.push(sum[sum.length - 1] + c);
  const xs = sum.map((v) => v / sum[M]);
  const ys = sum.map((_, i) => from + ((to - from) * i) / M);
  return {
    file,
    frame,
    s,
    x: at0.map((p) => p[0]),
    z: at0.map((p) => p[1]),
    from,
    to,
    at: (k) => along(ys, xs, k),
  };
}
