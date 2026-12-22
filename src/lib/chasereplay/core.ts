/**
 * Storm Chase Replay (W4-25), the pure parts: the drive with its first and last miles trimmed (so
 * home never shows), its length, and the moments the chaser met a tornado.
 */
/** [seconds since T0, lat, lon]. */
export type Fix = [number, number, number];

const R = Math.PI / 180;
export function miles(a: [number, number], b: [number, number]) {
  const x = (b[1] - a[1]) * R * Math.cos(((a[0] + b[0]) / 2) * R);
  const y = (b[0] - a[0]) * R;
  return 3958.8 * Math.hypot(x, y);
}

export function pathMiles(track: Fix[]) {
  let d = 0;
  for (let i = 1; i < track.length; i++)
    d += miles([track[i - 1][1], track[i - 1][2]], [track[i][1], track[i][2]]);
  return d;
}

/** The drive without its first and last `cut` miles (the trip from and back to home). */
export function trimEnds(track: Fix[], cut = 5): Fix[] {
  if (track.length < 3) return [];
  const total = pathMiles(track);
  if (total <= cut * 2 + 1) return [];
  let d = 0;
  const out: Fix[] = [];
  for (let i = 0; i < track.length; i++) {
    if (i)
      d += miles(
        [track[i - 1][1], track[i - 1][2]],
        [track[i][1], track[i][2]],
      );
    if (d >= cut && d <= total - cut) out.push(track[i]);
  }
  return out;
}

/** Thin a long track to at most `max` fixes, keeping both ends. */
export function thin(track: Fix[], max = 1500): Fix[] {
  if (track.length <= max) return track;
  const step = (track.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => track[Math.round(i * step)]);
}

export type Meet = {
  name: string;
  ef: string;
  at: number;
  mi: number;
  lat: number;
  lon: number;
};

/**
 * Each tornado of the day with the moment the chaser was closest to it while it was down, and
 * how close (miles); tornadoes never seen within `reach` miles are left out.
 */
export function meets(
  track: Fix[],
  torn: {
    name: string;
    ef: string;
    start: number;
    end: number;
    coords: [number, number][];
  }[],
  reach = 25,
): Meet[] {
  const out: Meet[] = [];
  for (const t of torn) {
    let best: Meet | null = null;
    for (const f of track) {
      if (f[0] < t.start - 600 || f[0] > t.end + 600) continue;
      for (const [lon, lat] of t.coords) {
        const d = miles([f[1], f[2]], [lat, lon]);
        if (!best || d < best.mi)
          best = { name: t.name, ef: t.ef, at: f[0], mi: d, lat, lon };
      }
    }
    if (best && best.mi <= reach)
      out.push({ ...best, mi: Math.round(best.mi * 10) / 10 });
  }
  return out.sort((a, b) => a.at - b.at);
}
