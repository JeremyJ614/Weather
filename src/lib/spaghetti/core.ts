/**
 * Spaghetti Storm Track (W4-16), the pure parts: ensemble member tracks smoothed for drawing,
 * the consensus (mean) track with its spread, a ribbon around it, and each city's odds of the
 * center passing close by, with the spread in arrival time.
 */
/** [hours from the run, lat, lon, value (mb or kt)]. */
export type TPt = [number, number, number, number];
export type Member = { id: string; pts: TPt[] };
export type SpagData = {
  kind: "winter" | "tropical";
  name: string;
  cycle: string;
  members: Member[];
};

const R = Math.PI / 180;
export function km(a: [number, number], b: [number, number]) {
  const x = (b[1] - a[1]) * R * Math.cos(((a[0] + b[0]) / 2) * R);
  const y = (b[0] - a[0]) * R;
  return 6371 * Math.hypot(x, y);
}

/** Catmull-Rom through the points, `n` steps per leg: [lon, lat, hours][]. */
export function smooth(pts: TPt[], n = 6): [number, number, number][] {
  if (pts.length < 2) return pts.map((p) => [p[2], p[1], p[0]]);
  const out: [number, number, number][] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 *
        (2 * b +
          (-a + c) * t +
          (2 * a - 5 * b + 4 * c - d) * t2 +
          (-a + 3 * b - 3 * c + d) * t3);
      out.push([
        f(p0[2], p1[2], p2[2], p3[2]),
        f(p0[1], p1[1], p2[1], p3[1]),
        p1[0] + (p2[0] - p1[0]) * t,
      ]);
    }
  }
  const z = pts[pts.length - 1];
  out.push([z[2], z[1], z[0]]);
  return out;
}

/** The members' average position at each time at least half of them reach, with the spread (km). */
export function consensus(members: Member[]) {
  const at = new Map<number, TPt[]>();
  for (const m of members)
    for (const p of m.pts) at.set(p[0], [...(at.get(p[0]) ?? []), p]);
  const need = Math.max(2, Math.ceil(members.length / 2));
  const mean: TPt[] = [];
  const spread: number[] = [];
  for (const h of [...at.keys()].sort((a, b) => a - b)) {
    const list = at.get(h)!;
    if (list.length < need) continue;
    const lat = list.reduce((a, p) => a + p[1], 0) / list.length;
    const lon = list.reduce((a, p) => a + p[2], 0) / list.length;
    const v = list.reduce((a, p) => a + p[3], 0) / list.length;
    const sd = Math.sqrt(
      list.reduce((a, p) => a + km([lat, lon], [p[1], p[2]]) ** 2, 0) /
        list.length,
    );
    mean.push([h, lat, lon, v]);
    spread.push(sd);
  }
  return { mean, spread };
}

/** A closed ribbon around the mean track, as wide as the spread each side (at least `min` km). */
export function ribbon(
  mean: TPt[],
  spread: number[],
  min = 60,
): [number, number][] {
  if (mean.length < 2) return [];
  const left: [number, number][] = [];
  const right: [number, number][] = [];
  mean.forEach((p, i) => {
    const a = mean[Math.max(0, i - 1)];
    const b = mean[Math.min(mean.length - 1, i + 1)];
    const dx = (b[2] - a[2]) * Math.cos(p[1] * R);
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    const w = Math.max(min, spread[i]) / 111;
    const nx = -dy / len;
    const ny = dx / len;
    left.push([p[2] + (nx * w) / Math.cos(p[1] * R), p[1] + ny * w]);
    right.push([p[2] - (nx * w) / Math.cos(p[1] * R), p[1] - ny * w]);
  });
  return [...left, ...right.reverse(), left[0]];
}

export type Odds = {
  name: string;
  st: string;
  pct: number;
  first: number;
  last: number;
};

/** Each city's share of members whose center passes within `radius` km, and when (hours). */
export function cityOdds(
  members: Member[],
  cities: [number, number, number, string, string][],
  radius: number,
  max = 5,
): Odds[] {
  const lines = members.map((m) => smooth(m.pts, 4));
  const out: Odds[] = [];
  for (const [lat, lon, , name, st] of cities) {
    let hit = 0;
    let first = Infinity;
    let last = -Infinity;
    for (const l of lines) {
      let best = Infinity;
      let when = 0;
      for (const p of l) {
        const d = km([lat, lon], [p[1], p[0]]);
        if (d < best) {
          best = d;
          when = p[2];
        }
      }
      if (best <= radius) {
        hit++;
        first = Math.min(first, when);
        last = Math.max(last, when);
      }
    }
    if (hit)
      out.push({
        name,
        st,
        pct: Math.round((hit / members.length) * 100),
        first,
        last,
      });
  }
  return out.sort((a, b) => b.pct - a.pct).slice(0, max);
}
