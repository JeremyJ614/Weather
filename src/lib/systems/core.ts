/**
 * Storm Systems Tracker (W1-4), pure parts: WPC's coded surface bulletin (fronts, highs,
 * lows), lows found in a sea level pressure grid, linked into tracks, and the bomb cyclone
 * test (24 hours of deepening against 24 mb scaled by latitude, Sanders and Gyakum 1980).
 */
export type FrontKind =
  "COLD" | "WARM" | "STNRY" | "OCFNT" | "TROF" | "DRYLINE";
export type Front = { kind: FrontKind; pts: [number, number][] };
export type Center = { kind: "H" | "L"; mb: number; lat: number; lon: number };
/** Pressure on an even grid, row 0 the southern edge: `s`, `w` its corner and `d` its step in degrees. */
export type Pressure = {
  at: string;
  s: number;
  w: number;
  d: number;
  nx: number;
  ny: number;
  mb: number[];
};
export type Bulletin = {
  valid: string | null;
  centers: Center[];
  fronts: Front[];
};

/**
 * "40100" → 40N 100W; "4799" → 47N 99W (two digit latitude, the rest west longitude). The high
 * resolution bulletin has a tenth of a degree more: "4450955" → 44.5N 95.5W.
 */
export function codedPoint(t: string): [number, number] | null {
  if (/^\d{7}$/.test(t)) {
    const lon = -Number(t.slice(3)) / 10;
    return lon < -180 ? null : [lon, Number(t.slice(0, 3)) / 10];
  }
  if (!/^\d{4,5}$/.test(t)) return null;
  const lat = Number(t.slice(0, 2));
  const lon = -Number(t.slice(2));
  return lon < -180 ? null : [lon, lat];
}

export function parseBulletin(text: string): Bulletin {
  const lines = text.replace(/\r/g, "").split("\n");
  // Continuation lines (a long front wraps) start with a digit: join them to the line above.
  const joined: string[] = [];
  for (const l of lines) {
    const t = l.trim();
    if (!t) continue;
    if (/^\d/.test(t) && joined.length) joined[joined.length - 1] += ` ${t}`;
    else joined.push(t);
  }
  const out: Bulletin = { valid: null, centers: [], fronts: [] };
  for (const l of joined) {
    const [head, ...rest] = l.split(/\s+/);
    if (head === "VALID") out.valid = rest[0] ?? null;
    else if (head === "HIGHS" || head === "LOWS")
      for (let i = 0; i + 1 < rest.length; i += 2) {
        const p = codedPoint(rest[i + 1]!);
        const mb = Number(rest[i]);
        if (p && mb > 900 && mb < 1100)
          out.centers.push({
            kind: head === "HIGHS" ? "H" : "L",
            mb,
            lon: p[0],
            lat: p[1],
          });
      }
    else if (
      ["COLD", "WARM", "STNRY", "OCFNT", "TROF", "DRYLINE"].includes(head!)
    ) {
      // Strength words (WK, MDT, STG) may follow the kind.
      const pts = rest
        .map(codedPoint)
        .filter((p): p is [number, number] => !!p);
      if (pts.length > 1) out.fronts.push({ kind: head as FrontKind, pts });
    }
  }
  return out;
}

export type Grid = {
  lats: number[];
  lons: number[];
  times: string[];
  /** p[t][i][j] in hPa, i over lats, j over lons; NaN where missing. */
  p: number[][][];
};
export type Low = { t: number; lat: number; lon: number; mb: number };

const km = (
  a: { lat: number; lon: number },
  b: { lat: number; lon: number },
) => {
  const r = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * r) / 2) ** 2 +
    Math.cos(a.lat * r) *
      Math.cos(b.lat * r) *
      Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};

/** Local minima under 1012 mb, the deepest within 1000 km kept, refined by a parabola. */
export function findLows(g: Grid, t: number): Low[] {
  const P = g.p[t]!;
  const found: Low[] = [];
  for (let i = 1; i < g.lats.length - 1; i++)
    for (let j = 1; j < g.lons.length - 1; j++) {
      const v = P[i]![j]!;
      if (!(v < 1012)) continue;
      let min = true;
      for (let di = -1; di <= 1 && min; di++)
        for (let dj = -1; dj <= 1; dj++)
          if ((di || dj) && !(P[i + di]![j + dj]! > v)) {
            min = false;
            break;
          }
      if (!min) continue;
      const fit = (a: number, b: number, c: number) => {
        const d = a - 2 * b + c;
        return d > 0 ? Math.max(-0.5, Math.min(0.5, (a - c) / (2 * d))) : 0;
      };
      const oy = fit(P[i - 1]![j]!, v, P[i + 1]![j]!);
      const ox = fit(P[i]![j - 1]!, v, P[i]![j + 1]!);
      const dLat = g.lats[1]! - g.lats[0]!;
      const dLon = g.lons[1]! - g.lons[0]!;
      found.push({
        t,
        lat: g.lats[i]! + oy * dLat,
        lon: g.lons[j]! + ox * dLon,
        mb: Math.round(v * 10) / 10,
      });
    }
  found.sort((a, b) => a.mb - b.mb);
  const keep: Low[] = [];
  for (const l of found) if (keep.every((k) => km(k, l) > 1000)) keep.push(l);
  return keep;
}

export type Track = { id: number; pts: Low[] };

/** Link lows hour to hour: nearest within the distance a low can travel in the step. */
export function trackLows(g: Grid, stepHours: number): Track[] {
  const tracks: Track[] = [];
  let open: Track[] = [];
  let id = 0;
  for (let t = 0; t < g.times.length; t++) {
    const lows = findLows(g, t);
    const used = new Set<number>();
    const next: Track[] = [];
    // Longest tracks claim their match first.
    for (const tr of [...open].sort((a, b) => b.pts.length - a.pts.length)) {
      const last = tr.pts[tr.pts.length - 1]!;
      let best = -1;
      let bestD = 140 * stepHours;
      lows.forEach((l, k) => {
        if (used.has(k)) return;
        const d = km(last, l);
        if (d < bestD) {
          bestD = d;
          best = k;
        }
      });
      if (best >= 0) {
        used.add(best);
        tr.pts.push(lows[best]!);
        next.push(tr);
      }
    }
    lows.forEach((l, k) => {
      if (used.has(k)) return;
      const tr = { id: id++, pts: [l] };
      tracks.push(tr);
      next.push(tr);
    });
    open = next;
  }
  return tracks.filter((tr) => tr.pts.length >= 4);
}

/** Deepest 24 hour fall along a track, and its ratio to the bomb threshold there. */
export function bombMeter(tr: Track, stepHours: number) {
  const n = Math.round(24 / stepHours);
  let best = { drop: 0, ratio: 0, at: -1 };
  for (let k = n; k < tr.pts.length; k++) {
    const a = tr.pts[k - n]!;
    const b = tr.pts[k]!;
    if (b.t - a.t !== n) continue;
    const drop = a.mb - b.mb;
    const mid = Math.abs((a.lat + b.lat) / 2);
    const need = (24 * Math.sin((mid * Math.PI) / 180)) / Math.sin(Math.PI / 3);
    const ratio = need > 0 ? drop / need : 0;
    if (ratio > best.ratio) best = { drop: Math.round(drop), ratio, at: k };
  }
  return best;
}

export const distanceKm = km;
