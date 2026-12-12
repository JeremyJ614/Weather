import { alpha, type HudCtx } from "./clip";
import { inFrame, type Frame, type Land } from "./kit";
import { BUCKETS, bucketOf, type Season, type Trk } from "./season";

/**
 * The tornado tracks of a season drawn on the Albers picture (Z2 01 and 25): where each one is
 * born in the clip, then every frame the tracks so far, strongest on top, with a white flash
 * and a ring for each new strong one.
 */
export type Plan = {
  /** The tracks that sit on the map, in a lane for each strength, oldest first. */
  lanes: Trk[][];
  paths: Map<Trk, Path2D>;
  /** When each track lands: a day of the year and a second of the clip. */
  born: Map<Trk, { day: number; sec: number }>;
};

export function planTracks(
  season: Season,
  land: Land,
  clock: { kAt: (day: number) => number },
  start: number,
  len: number,
): Plan {
  const [x0, y0, x1, y1] = land.box;
  const lanes: Trk[][] = Array.from({ length: BUCKETS }, () => []);
  const paths = new Map<Trk, Path2D>();
  const born = new Map<Trk, { day: number; sec: number }>();
  season.tracks.forEach((t, i) => {
    if (t.x < x0 - 6 || t.x > x1 + 6 || t.y < y0 - 6 || t.y > y1 + 6) return;
    // A day's tornadoes land spread across the day, not all at once.
    const day = t.day + ((i * 0.6180339) % 1) * 0.96;
    paths.set(t, new Path2D(t.d));
    born.set(t, { day, sec: start + len * clock.kAt(day) });
    lanes[bucketOf(t.lvl)].push(t);
  });
  for (const l of lanes) l.sort((a, b) => born.get(a)!.day - born.get(b)!.day);
  return { lanes, paths, born };
}

export function drawTracks(
  h: HudCtx,
  f: Frame,
  plan: Plan,
  o: {
    /** Tracks that have landed by this day of the year are drawn. */
    day: number;
    color: (bucket: number) => string;
    /** A track to keep in the background (dimmed to `dimA`). */
    dim?: (t: Trk) => boolean;
    dimA?: number;
    /** A track to light up (wider and bright). */
    hot?: (t: Trk) => boolean;
    flash?: boolean;
  },
) {
  const { g, u, sec } = h;
  const dimA = o.dimA ?? 0.22;
  inFrame(g, f, () => {
    g.lineCap = "round";
    g.lineJoin = "round";
    plan.lanes.forEach((lane, b) => {
      const w = ((2.3 + b * 0.8) * u) / f.k;
      let n = 0;
      while (n < lane.length && plan.born.get(lane[n])!.day <= o.day) n++;
      const settled = (t: Trk) =>
        !o.flash || sec - plan.born.get(t)!.sec >= 0.5;
      for (const pass of [0, 1, 2]) {
        // 0: dimmed, 1: normal, 2: lit
        g.lineWidth = pass === 2 ? w * 1.9 : w;
        g.strokeStyle = o.color(b);
        g.globalAlpha = pass === 0 ? dimA : 1;
        if (pass === 2) {
          g.shadowColor = o.color(b);
          g.shadowBlur = 12 * u;
        }
        for (let i = 0; i < n; i++) {
          const t = lane[i];
          if (!settled(t)) continue;
          const d = o.dim?.(t) ?? false;
          const hot = !d && (o.hot?.(t) ?? false);
          if (
            (pass === 0 && !d) ||
            (pass === 1 && (d || hot)) ||
            (pass === 2 && !hot)
          )
            continue;
          g.stroke(plan.paths.get(t)!);
        }
        g.shadowBlur = 0;
        g.globalAlpha = 1;
      }
      if (!o.flash) return;
      // Newborn tracks last, brighter and wider, with a ring for the strong ones.
      for (let i = n - 1; i >= 0; i--) {
        const t = lane[i];
        const age = sec - plan.born.get(t)!.sec;
        if (age >= 1.4) break;
        if (age < 0.5) {
          const heat = 1 - age / 0.5;
          g.save();
          g.shadowColor = o.color(b);
          g.shadowBlur = 16 * u * heat;
          g.lineWidth = w + (3.2 * u * heat) / f.k;
          g.strokeStyle = heat > 0.35 ? "#fff" : o.color(b);
          g.stroke(plan.paths.get(t)!);
          g.restore();
        }
        if (b >= 2 && age < 1.4) {
          const a = age / 1.4;
          g.beginPath();
          g.arc(t.x, t.y, ((6 + a * 34) * u) / f.k, 0, Math.PI * 2);
          g.lineWidth = ((3 * (1 - a) + 0.6) * u) / f.k;
          g.strokeStyle = alpha(o.color(b), 1 - a);
          g.stroke();
        }
      }
    });
  });
}
