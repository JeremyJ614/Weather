import {
  HZ,
  beatPull,
  blur,
  clamp01,
  lerp,
  mi,
  smooth,
  type Film,
  type ViewId,
} from "./story";
import {
  latOf,
  mercX,
  mercY,
  mix,
  overview,
  zoomFor,
  type Cam,
  type Path,
  type Pic,
} from "./camera";
import { tornadoPositionAt } from "@/features/replay/core/chase";

/**
 * The camera of the 3D chase film (W16). On the open road it rides high over the drive; as the
 * storms close in it comes down behind the car, low enough that the towers stand up over the
 * horizon, and turns so the car and the tornado are both in the picture.
 */
const D2R = Math.PI / 180;
const WORLD_KM = 40075.016686;
const turn = (from: number, to: number) =>
  ((((to - from) % 360) + 540) % 360) - 180;
const easeIO = (k: number) => {
  const t = clamp01(k);
  return t * t * t * (t * (t * 6 - 15) + 10);
};

/** How low the camera is, 0 (looking down) to 1 (looking across the ground). */
export const lowness = (pitch: number) => smooth(56, 76, pitch);

/**
 * The room round the picture's middle for a tilt: low cameras put the car in the lower part of
 * the picture, with the sky and the storms over it.
 */
export function padFor(pic: Pic, pitch: number) {
  const k = lowness(pitch);
  const wide = pic.w > pic.h * 1.2;
  return {
    top: lerp(pic.top, pic.h * (wide ? 0.4 : 0.43), k),
    bottom: lerp(pic.bottom, pic.h * (wide ? 0.05 : 0.07), k),
    left: pic.left,
    right: pic.right,
  };
}

/** The zoom that puts `km` across the picture's short side at the car. */
const across = (km: number, lat: number, pic: Pic) => {
  // A tall picture's camera stands farther back for the same width: come in a little.
  const tall = clamp01((pic.h / pic.w - 1.25) / 0.55);
  return Math.min(
    12.7,
    zoomFor(km * lerp(1, 0.86, tall), Math.min(pic.w, pic.h), lat),
  );
};

/** The storm the camera looks to at a sample: the tornado near the car, else the next to come. */
function targets(f: Film) {
  const n = f.n;
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  const km = new Float64Array(n);
  const has = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let k: number = f.foe[i];
    if (k < 0) {
      let best = Infinity;
      f.torn.forEach((w, q) => {
        const away =
          w.start > f.time[i] ? w.start - f.time[i] : (f.time[i] - w.end) * 3;
        const p = tornadoPositionAt(w, w.start);
        const d = mi(f.lat[i], f.lon[i], p[0], p[1]);
        const s = away / 60 + d;
        if (d < 220 && s < best) {
          best = s;
          k = q;
        }
      });
    }
    if (k < 0) {
      x[i] = mercX(f.lon[i]);
      y[i] = mercY(f.lat[i]);
      continue;
    }
    const w = f.torn[k];
    const p = tornadoPositionAt(
      w,
      Math.min(w.end, Math.max(w.start, f.time[i])),
    );
    x[i] = mercX(p[1]);
    y[i] = mercY(p[0]);
    km[i] = mi(f.lat[i], f.lon[i], p[0], p[1]) * 1.609344;
    has[i] = 1;
  }
  return { x, y, km, has };
}

const bearingTo = (ax: number, ay: number, bx: number, by: number) =>
  (Math.atan2(bx - ax, ay - by) * 180) / Math.PI;

/**
 * The opening: the day's best moment with time all but standing still while the camera goes
 * round it. `k` runs 0 to 1.
 */
export function heroCam(f: Film, k: number, pic: Pic): Cam {
  let s = 0;
  while (s < f.n - 1 && f.time[s] < f.peak) s++;
  const cx = mercX(f.lon[s]);
  const cy = mercY(f.lat[s]);
  let tx = cx;
  let ty = cy;
  let km = 40;
  let aim = f.head[s];
  let best = Infinity;
  for (const a of f.approaches) {
    const gap = Math.abs(a.at - f.peak);
    if (gap >= best) continue;
    best = gap;
    const p = tornadoPositionAt(f.torn[a.tornadoIndex], a.at);
    tx = mercX(p[1]);
    ty = mercY(p[0]);
    km = a.metres / 1000;
    if (km > 0.4) aim = bearingTo(cx, cy, tx, ty);
  }
  const near = smooth(70, 25, km);
  const lat = f.lat[s];
  const w = Math.min(90, Math.max(25, km * 0.9 + 21));
  return {
    x: lerp(cx, tx, 0.42 * near),
    y: lerp(cy, ty, 0.42 * near),
    zoom: across(w * lerp(1.12, 0.96, k), lat, pic),
    pitch: lerp(77, 79.5, k),
    bearing: aim - lerp(46, 12, k),
  };
}

export function skyPath(f: Film, view: ViewId, pic: Pic): Path {
  const n = f.n;
  const out: Path = {
    n,
    x: new Float64Array(n),
    y: new Float64Array(n),
    zoom: new Float64Array(n),
    pitch: new Float64Array(n),
    bearing: new Float64Array(n),
  };
  const flat = overview(f, pic);
  const O: Cam = { ...flat, zoom: flat.zoom - 0.12, pitch: 46 };
  const T = targets(f);

  if (view === "whole") {
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      out.x[i] = O.x;
      out.y[i] = O.y;
      out.zoom[i] = O.zoom + 0.1 * t;
      out.pitch[i] = 50;
      out.bearing[i] = lerp(-14, 14, t);
    }
    return out;
  }

  /* How fast the car crosses the ground in film time: km a second of film, over half a second. */
  const kms = new Float64Array(n);
  const half = Math.round(HZ * 0.25);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - half);
    const b = Math.min(n - 1, i + half);
    kms[i] =
      ((mi(f.lat[a], f.lon[a], f.lat[b], f.lon[b]) * 1.609344) / (b - a || 1)) *
      HZ;
  }
  const pace = blur(kms, HZ * 0.45);

  const span = new Float64Array(n);
  let turned = 0;
  for (let i = 0; i < n; i++) {
    const cx = mercX(f.lon[i]);
    const cy = mercY(f.lat[i]);
    const lat = f.lat[i];
    const c = f.near[i];
    const v = pace[i];
    const km = T.km[i];
    const toStorm = T.has[i] ? bearingTo(cx, cy, T.x[i], T.y[i]) : f.head[i];
    let w: number;
    let fx = cx;
    let fy = cy;
    let pitch: number;
    let aim: number;
    let hold = 1;
    if (view === "behind") {
      w = Math.min(120, Math.max(20, v * 1.7 + 15));
      pitch = 78;
      aim = f.head[i];
      const lead = (w * 0.12) / (WORLD_KM * Math.cos(lat * D2R));
      fx += Math.sin(aim * D2R) * lead;
      fy -= Math.cos(aim * D2R) * lead;
    } else if (view === "top") {
      const near = smooth(0.15, 0.7, c);
      w = lerp(
        Math.min(230, Math.max(70, v * 3.2 + 44)),
        Math.min(110, Math.max(52, km * 2.2 + 34)),
        near,
      );
      fx = lerp(cx, T.x[i], 0.4 * near);
      fy = lerp(cy, T.y[i], 0.4 * near);
      pitch = 32;
      aim = 0;
    } else if (view === "storm") {
      w = Math.min(170, Math.max(28, km * 0.85 + 23));
      const k = 0.42 * smooth(150, 40, km);
      fx = lerp(cx, T.x[i], k);
      fy = lerp(cy, T.y[i], k);
      pitch = lerp(66, 79, smooth(120, 45, w));
      aim = toStorm;
      hold = smooth(0.6, 3, km);
    } else if (view === "orbit") {
      const near = smooth(0.15, 0.75, c);
      w = lerp(
        Math.min(170, Math.max(44, v * 2.4 + 28)),
        Math.min(72, Math.max(26, km * 1.6 + 20)),
        near,
      );
      fx = lerp(cx, T.x[i], 0.4 * near);
      fy = lerp(cy, T.y[i], 0.4 * near);
      pitch = lerp(66, 76, near);
      aim = (i / HZ) * 14 - 40;
    } else {
      /* The director's cut. */
      const near = smooth(0.04, 0.5, c);
      const road = Math.min(200, Math.max(54, v * 2.3 + 30));
      w = lerp(road, Math.min(84, Math.max(26, km * 0.92 + 21)), near);
      // The camera can only come down as low as the pace lets the ground keep up.
      w = Math.max(w, v * 1.25 + 9);
      const k = 0.36 * smooth(0.12, 0.6, c);
      fx = lerp(cx, T.x[i], k);
      fy = lerp(cy, T.y[i], k);
      pitch = lerp(79.5, 60, smooth(26, 150, w));
      // Past the car to the storm, a little to one side so one never hides the other.
      const sway = 26 + 9 * Math.sin((i / HZ) * 0.42);
      aim = toStorm - sway * smooth(0.02, 0.35, c + 0.12);
      hold = T.has[i] ? 0.2 + 0.8 * smooth(0.7, 4, km) : 0.5;
      // Slow motion: up over the storm, looking down on all of its wind.
      const b = beatPull(f.beats, i / HZ);
      if (b) {
        const q = f.torn[b.i];
        const p = tornadoPositionAt(
          q,
          Math.min(q.end, Math.max(q.start, f.time[i])),
        );
        const d = mi(f.lat[i], f.lon[i], p[0], p[1]) * 1.609344;
        w = lerp(w, Math.min(140, Math.max(40, d * 1.5 + 26)), b.k);
        fx = lerp(fx, mercX(p[1]), 0.6 * b.k);
        fy = lerp(fy, mercY(p[0]), 0.6 * b.k);
        pitch = lerp(pitch, 54, b.k);
      }
    }
    span[i] = Math.log2(w);
    out.x[i] = fx;
    out.y[i] = fy;
    out.pitch[i] = pitch;
    // Unwrapped, so the blur below never spins the long way round.
    turned += turn(turned, aim) * (i ? hold : 1);
    out.bearing[i] = view === "orbit" ? aim : turned;
  }

  const close = view === "behind";
  out.x = blur(out.x, HZ * (close ? 0.14 : 0.26));
  out.y = blur(out.y, HZ * (close ? 0.14 : 0.26));
  const wide = blur(span, HZ * 0.55);
  out.pitch = blur(out.pitch, HZ * 0.6);
  if (view !== "orbit")
    out.bearing = blur(out.bearing, HZ * (close ? 0.6 : 0.9));
  for (let i = 0; i < n; i++)
    out.zoom[i] = across(2 ** wide[i], latOf(out.y[i]), pic);

  /* The close: up and back until the whole day is on one picture, still turning slowly. */
  const upAt = n - 1 - f.tail * HZ;
  const rise = Math.min(HZ * 1.9, f.tail * HZ * 0.6);
  for (let i = Math.floor(upAt); i < n; i++) {
    const k = easeIO((i - upAt) / rise);
    if (k <= 0) continue;
    const t = (i - upAt) / HZ;
    const c = mix(
      {
        x: out.x[i],
        y: out.y[i],
        zoom: out.zoom[i],
        pitch: out.pitch[i],
        bearing: out.bearing[i],
      },
      { ...O, zoom: O.zoom + 0.02 * t, bearing: -9 + 4 * t },
      k,
    );
    out.x[i] = c.x;
    out.y[i] = c.y;
    out.zoom[i] = c.zoom;
    out.pitch[i] = c.pitch;
    out.bearing[i] = c.bearing;
  }
  return out;
}

/**
 * The rewind between the opening and the drive: up from the day's best moment, over the whole
 * route, and down to where it all began. `k` runs 0 to 1.
 */
export function rewindCam(hero: Cam, start: Cam, f: Film, k: number, pic: Pic) {
  const O: Cam = { ...overview(f, pic), pitch: 38 };
  const top: Cam = {
    x: lerp(hero.x, start.x, 0.5),
    y: lerp(hero.y, start.y, 0.5),
    zoom: Math.min(O.zoom + 0.35, hero.zoom, start.zoom),
    pitch: O.pitch,
    bearing: hero.bearing + turn(hero.bearing, start.bearing) * 0.5,
  };
  return k < 0.5
    ? mix(hero, top, easeIO(k * 2))
    : mix(top, start, easeIO(k * 2 - 1));
}
