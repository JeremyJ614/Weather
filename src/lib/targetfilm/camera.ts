import {
  camAt,
  mercX,
  mercY,
  mix,
  type Cam,
  type Path,
  type Pic,
} from "@/lib/chasefilm/camera";
import { blur, clamp01, lerp, smooth } from "@/lib/chasefilm/story";
import { NEAR_MI } from "@/lib/chase/verify";
import { HZ, partOf, spotAt, type Spot, type TFilm } from "./story";

/**
 * The camera of "How Close Was It? The Map" (ZW5). The whole way is worked out before the film
 * plays: each beat of the story has the view that shows it best, fitted into the part of the
 * picture no words cover, and the path between them is smoothed both ways in time.
 */
export { camAt, mix };
export type { Cam, Path, Pic };

const D2R = Math.PI / 180;
const WORLD_KM = 40075.016686;
export const MI_KM = 1.609344;
export const RING_KM = NEAR_MI * MI_KM;
/** Kilometers on the ground as a share of the web map, at a latitude. */
export const mercKm = (km: number, lat: number) =>
  km / (WORLD_KM * Math.cos(lat * D2R));

/** How far the map's own camera stands from its middle, in picture heights. */
const STAND = 0.5 / Math.tan(0.6435011087932844 / 2);

/** Where a spot of the web map lands on the picture (the map's own perspective), or null behind it. */
export function place(
  c: Cam,
  pic: Pic,
  x: number,
  y: number,
): { x: number; y: number; k: number } | null {
  const W = 512 * 2 ** c.zoom;
  const dx = (x - c.x) * W;
  const dy = (y - c.y) * W;
  const b = c.bearing * D2R;
  const p = c.pitch * D2R;
  const r = dx * Math.cos(b) + dy * Math.sin(b);
  const u = dx * Math.sin(b) - dy * Math.cos(b);
  const D = STAND * pic.h;
  const far = D + u * Math.sin(p);
  if (far < D * 0.05) return null;
  const k = D / far;
  return {
    x: pic.left + (pic.w - pic.left - pic.right) / 2 + r * k,
    y: pic.top + (pic.h - pic.top - pic.bottom) / 2 - u * Math.cos(p) * k,
    k,
  };
}

/** Something to keep in the picture: a spot and how much ground around it. */
export type Mark = { lat: number; lon: number; km?: number };

/** The closest view that holds all of `marks` in the clear part of the picture. */
export function fit(
  marks: Mark[],
  pic: Pic,
  pitch: number,
  bearing: number,
  most = 9.6,
  /** The part of the picture to hold them in, when words cover more of it than usual. */
  room: Pic = pic,
): Cam {
  const pts: [number, number][] = [];
  for (const m of marks) {
    const x = mercX(m.lon);
    const y = mercY(m.lat);
    const r = mercKm(m.km ?? 0, m.lat);
    if (!r) pts.push([x, y]);
    else
      for (let i = 0; i < 8; i++)
        pts.push([
          x + r * Math.cos((i * Math.PI) / 4),
          y + r * Math.sin((i * Math.PI) / 4),
        ]);
  }
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const mid = [
    (Math.min(...xs) + Math.max(...xs)) / 2,
    (Math.min(...ys) + Math.max(...ys)) / 2,
  ];
  const L = room.left;
  const T = room.top;
  const R = room.w - room.right;
  const B = room.h - room.bottom;
  const b = bearing * D2R;
  const cosP = Math.max(0.2, Math.cos(pitch * D2R));
  /** The view at a zoom, moved until what it holds sits in the middle; and by how much it fits. */
  const at = (zoom: number) => {
    const c: Cam = { x: mid[0], y: mid[1], zoom, pitch, bearing };
    let over = 1;
    for (let i = 0; i < 7; i++) {
      let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
      for (const [x, y] of pts) {
        const q = place(c, pic, x, y);
        if (!q) return { c, over: 9 };
        x0 = Math.min(x0, q.x);
        x1 = Math.max(x1, q.x);
        y0 = Math.min(y0, q.y);
        y1 = Math.max(y1, q.y);
      }
      over = Math.max((x1 - x0) / (R - L), (y1 - y0) / (B - T));
      const mx = (x0 + x1) / 2 - (L + R) / 2;
      const my = ((y0 + y1) / 2 - (T + B) / 2) / cosP;
      const W = 512 * 2 ** zoom;
      c.x += (mx * Math.cos(b) - my * Math.sin(b)) / W;
      c.y += (mx * Math.sin(b) + my * Math.cos(b)) / W;
      if (Math.abs(mx) + Math.abs(my) < 0.5) break;
    }
    return { c, over };
  };
  let lo = 1.5;
  let hi = most;
  if (at(hi).over <= 1) return at(hi).c;
  for (let i = 0; i < 18; i++) {
    const m = (lo + hi) / 2;
    if (at(m).over <= 1) lo = m;
    else hi = m;
  }
  return at(lo).c;
}

export type ViewId = "director" | "top" | "orbit" | "whole";
export const VIEWS: ViewId[] = ["director", "top", "orbit", "whole"];

type Key = { t: number; c: Cam };
const easeIO = (k: number) => {
  const t = clamp01(k);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
const turnBy = (c: Cam, deg: number, zoom = 0): Cam => ({
  ...c,
  bearing: c.bearing + deg,
  zoom: c.zoom + zoom,
});
/** The bearing that lays the way from one spot to another across the picture, turning the map least. */
export function across(
  a: { lat: number; lon: number },
  b: { lat: number; lon: number },
  most: number,
) {
  const dx = mercX(b.lon) - mercX(a.lon);
  const dy = mercY(b.lat) - mercY(a.lat);
  let t = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (t > 90) t -= 180;
  if (t < -90) t += 180;
  return Math.max(-most, Math.min(most, t));
}

/** Everything the film can be asked to look at. */
function views(f: TFilm, rooms: Rooms, tilt: number, turn: number) {
  const ring = (s: Spot, k = 1): Mark => ({
    lat: s.lat,
    lon: s.lon,
    km: RING_KM * k,
  });
  const into =
    (room: Pic) => (m: Mark[], pitch: number, bearing: number, most?: number) =>
      fit(m, rooms.pic, pitch * tilt, bearing * turn, most, room);
  const v = into(rooms.pic);
  /** The same, clear of the words over a look, a close-up or a verdict. */
  const w = into(rooms.over);
  const spots = f.lanes.flatMap((l) => l.at);
  const at = (look: number) => f.lanes.map((l) => l.at[look]);
  /** Where a spot is told: near enough to be the picture, with the others still in reach. */
  const lean = (s: Spot, wide: Cam, k: number, bearing: number) =>
    mix(wide, w([ring(s, 1.55)], 50, bearing), k);
  return {
    ring,
    v,
    w,
    first: into(rooms.first),
    paid: into(rooms.paid),
    last: into(rooms.last),
    spots,
    at,
    lean,
  };
}

/** The clear part of the picture in each part of the film (words cover the rest of it). */
export type Rooms = {
  pic: Pic;
  over: Pic;
  first: Pic;
  paid: Pic;
  last: Pic;
};

/** The camera's way through the film. */
export function buildPath(f: TFilm, rooms: Rooms, view: ViewId): Path {
  const n = f.n;
  const flat = view === "top";
  const tilt = flat ? 0 : 1;
  const turn = flat ? 0 : 1;
  const V = views(f, rooms, tilt, turn);
  const out: Path = {
    n,
    x: new Float64Array(n),
    y: new Float64Array(n),
    zoom: new Float64Array(n),
    pitch: new Float64Array(n),
    bearing: new Float64Array(n),
  };
  const put = (i: number, c: Cam) => {
    out.x[i] = c.x;
    out.y[i] = c.y;
    out.zoom[i] = c.zoom;
    out.pitch[i] = c.pitch;
    out.bearing[i] = c.bearing;
  };
  const all = V.v(
    V.spots.map((s) => V.ring(s, 1.25)),
    24,
    0,
  );
  if (view === "whole") {
    for (let i = 0; i < n; i++)
      put(i, turnBy(all, lerp(-5, 5, i / n) * turn, 0.05 * (i / n)));
    return out;
  }

  const keys: Key[] = [];
  const key = (t: number, c: Cam) => keys.push({ t, c });
  /** The storms' part of the film is worked out sample by sample over these. */
  const pulls: { a: number; b: number; look: number }[] = [];
  let look = 0;
  for (const p of f.parts) {
    const d = p.b - p.a;
    if (p.id === "open") {
      // The storms at their worst, over the targets as they stood then.
      const near = V.first(
        f.lanes.map((l) => V.ring(spotAt(l, f.peak) ?? l.end, 1.1)),
        50,
        -16,
      );
      key(p.a, near);
      key(p.a + d * 0.5, turnBy(near, 9 * turn, 0.1));
      key(
        p.b,
        turnBy(
          V.v(
            V.at(0).map((s) => V.ring(s, 1.7)),
            20,
            0,
          ),
          0,
          0,
        ),
      );
    } else if (p.id === "look") {
      look = p.look;
      const now = V.at(look);
      const was = look ? V.at(look - 1) : [];
      const wide = V.w(
        [...now, ...was].map((s) => V.ring(s, 1.3)),
        38,
        look % 2 ? 7 : -7,
      );
      key(p.scan[0] + (p.scan[1] - p.scan[0]) * 0.7, wide);
      p.steps.forEach((x) => {
        const s = f.lanes[x.lane].at[look];
        const w = x.b - x.a;
        if (x.kind === "move" || x.kind === "nudge") {
          const from = f.lanes[x.lane].at[look - 1];
          // Both ends of the move in one picture, the way it goes laid across it.
          const both = V.w(
            [V.ring(from, 1.05), V.ring(s, 1.05)],
            50,
            across(from, s, 34),
          );
          const start = mix(both, V.w([V.ring(from, 1.7)], 46, 0), 0.4);
          key(x.a + w * 0.16, start);
          key(x.a + w * 0.52, both);
          key(x.b, V.lean(s, both, 0.45, across(from, s, 34)));
        } else if (x.kind === "land") {
          const c = V.lean(s, wide, 0.5, x.lane ? 12 : -12);
          key(x.a + w * 0.3, c);
          key(x.b - w * 0.06, turnBy(c, 4 * turn, 0.05));
        } else key(x.a + w * 0.5, turnBy(wide, 2 * turn));
      });
      // Back out, so the clock runs over the whole picture again.
      key(
        p.b,
        V.v(
          now.map((s) => V.ring(s, 1.4)),
          36,
          -4,
        ),
      );
    } else if (p.id === "run") {
      // A slow swing round the targets, each end of it holding both rings.
      const m = V.at(look).map((s) => V.ring(s, 1.2));
      key(p.a + d * 0.3, V.v(m, 44, -9));
      key(p.b, V.v(m, 44, 9));
      pulls.push({ a: p.a, b: p.b, look });
    } else if (p.id === "close") {
      const s = f.lanes[p.lane].best;
      const h = s.to;
      const b = h ? across(s, { lat: h.r.la, lon: h.r.lo }, 48) : 0;
      const c =
        h && h.mi < 700
          ? V.w(
              [
                { lat: s.lat, lon: s.lon, km: Math.max(14, h.mi * 0.42) },
                { lat: h.r.la, lon: h.r.lo, km: Math.max(14, h.mi * 0.42) },
              ],
              56,
              b,
            )
          : V.w([V.ring(s, 1.4)], 50, 0);
      key(p.a + Math.min(d * 0.34, 1.1), turnBy(c, -6 * turn, -0.06));
      key(p.b, turnBy(c, 5 * turn, 0.06));
    } else if (p.id === "paid") {
      const m = f.turns.flatMap((x) => [x.from, x.to]);
      const r = m.map((s) => V.ring(s, 1.1));
      key(p.a + Math.min(d * 0.32, 1.1), V.paid(r, 40, -6));
      key(p.b, V.paid(r, 40, 6));
    } else {
      const r = V.spots.map((s) => V.ring(s, 1.12));
      key(p.a + Math.min(d * 0.45, 1.5), V.last(r, 32, -5));
      key(p.b, V.last(r, 32, 5));
    }
  }
  keys.sort((a, b) => a.t - b.t);

  let j = 0;
  for (let i = 0; i < n; i++) {
    const t = i / HZ;
    while (j < keys.length - 2 && t >= keys[j + 1].t) j++;
    const a = keys[j];
    const b = keys[Math.min(keys.length - 1, j + 1)];
    let c = mix(a.c, b.c, easeIO((t - a.t) / Math.max(1e-6, b.t - a.t)));
    const run = pulls.find((x) => t >= x.a && t <= x.b);
    if (run) {
      // The camera leans to whichever target something is landing beside.
      let best = 0;
      let lane = -1;
      f.lanes.forEach((l, k) => {
        const s = l.at[run.look];
        let w = 0;
        for (const r of f.reports)
          if (Math.abs(r.at - t) < 2.4 && r.near.includes(k))
            w +=
              Math.exp(-(((r.at - t) / 1.1) ** 2)) * (r.k === "t" ? 0.6 : 0.3);
        if (w > best && s) {
          best = w;
          lane = k;
        }
      });
      if (lane >= 0) {
        const s = f.lanes[lane].at[run.look];
        // Never so far that the other target leaves the picture for long.
        const k =
          0.4 *
          clamp01(best) *
          smooth(run.a, run.a + 0.6, t) *
          (1 - smooth(run.b - 0.5, run.b, t));
        c = mix(c, V.v([V.ring(s, 1.35)], 50, c.bearing * (turn || 1)), k);
      }
    }
    if (view === "orbit") c = { ...c, bearing: c.bearing + 40 - 80 * (i / n) };
    put(i, c);
  }
  // Softer the longer the film: a slow one glides, a quick one still gets there in time.
  const s = HZ * Math.min(0.42, 0.012 * f.secs);
  out.x = blur(out.x, s);
  out.y = blur(out.y, s);
  out.zoom = blur(out.zoom, s);
  out.pitch = blur(out.pitch, s);
  out.bearing = blur(out.bearing, s);
  return out;
}

/** The view the owner's own zoom and angle are set over: all of the day's spots. */
export function overview(f: TFilm, pic: Pic): Cam {
  return fit(
    f.lanes.flatMap((l) => l.at).map((s) => ({ ...s, km: RING_KM * 1.3 })),
    pic,
    0,
    0,
  );
}

/** Whether a film's part is told from close by (its words sit beside one spot). */
export const closeUps = (f: TFilm) => partOf(f, "close");
