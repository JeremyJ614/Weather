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
import { tornadoPositionAt } from "@/features/replay/core/chase";

/**
 * Where the camera is at every moment of a chase film (W15). The whole path is worked out before
 * the film starts and smoothed both ways in time, so it leads the car instead of trailing it,
 * and a file's frames are the preview's.
 */
/** A spot on the web map (0 to 1 each way), zoom, tilt and turn (degrees; the turn is unwrapped). */
export type Cam = {
  x: number;
  y: number;
  zoom: number;
  pitch: number;
  bearing: number;
};
/** The picture (CSS pixels) and the parts of it the title and the clock cover. */
export type Pic = {
  w: number;
  h: number;
  top: number;
  bottom: number;
  left: number;
  right: number;
};
export type Path = {
  n: number;
  x: Float64Array;
  y: Float64Array;
  zoom: Float64Array;
  pitch: Float64Array;
  bearing: Float64Array;
};

const D2R = Math.PI / 180;
export const mercX = (lon: number) => (lon + 180) / 360;
export const mercY = (lat: number) => {
  const s = Math.sin(lat * D2R);
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
};
export const lonOf = (x: number) => x * 360 - 180;
export const latOf = (y: number) =>
  (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;

const WORLD_KM = 40075.016686;
/** The zoom that puts `km` across `px` CSS pixels at a latitude. */
export const zoomFor = (km: number, px: number, lat: number) =>
  Math.log2((px * WORLD_KM * Math.cos(lat * D2R)) / (512 * Math.max(0.05, km)));
/** Pixels in a kilometer. */
export const pxPerKm = (zoom: number, lat: number) =>
  (512 * 2 ** zoom) / (WORLD_KM * Math.cos(lat * D2R));

const turn = (from: number, to: number) =>
  ((((to - from) % 360) + 540) % 360) - 180;

/** The part of the picture nothing covers. */
const room = (p: Pic) => ({
  w: Math.max(80, p.w - p.left - p.right),
  h: Math.max(80, p.h - p.top - p.bottom),
});

/** The whole route and the day's tornadoes near it, flat, in the clear part of the picture. */
/** Miles from a tornado's path to the nearest point of the whole drive, whenever that was. */
export function offRoute(f: Film, w: { coords: [number, number][] }) {
  const [lon, lat] = w.coords[Math.floor(w.coords.length / 2)];
  let best = Infinity;
  for (let i = 0; i < f.n; i += 6)
    best = Math.min(best, mi(f.lat[i], f.lon[i], lat, lon));
  return best;
}
/** A day on which no tornado came within reach of the car: the storms were always far off. */
export const farDay = (f: Film) =>
  f.torn.length > 0 && !f.near.some((v) => v > 0.02);

export function overview(f: Film, pic: Pic): Cam {
  let x0 = 1;
  let y0 = 1;
  let x1 = 0;
  let y1 = 0;
  const add = (lat: number, lon: number) => {
    const x = mercX(lon);
    const y = mercY(lat);
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  };
  for (let i = 0; i < f.n; i += 4) add(f.lat[i], f.lon[i]);
  const met = f.approaches.filter((a) => a.metres < 64_000);
  for (const a of met)
    for (const [lon, lat] of f.torn[a.tornadoIndex].coords) add(lat, lon);
  // A day that never got close still shows the tornadoes it is named after, if they fit.
  if (!met.length)
    for (const w of f.torn)
      if (offRoute(f, w) < 80) for (const [lon, lat] of w.coords) add(lat, lon);
  const r = room(pic);
  const zoom = Math.min(
    11,
    Math.log2(r.w / (512 * Math.max(1e-6, (x1 - x0) * 1.14))),
    Math.log2(r.h / (512 * Math.max(1e-6, (y1 - y0) * 1.14))),
  );
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, zoom, pitch: 0, bearing: 0 };
}

/**
 * Between two cameras. The spot moves with the scale (a straight zoom towards the nearer one),
 * so a swoop from the whole route lands on the car instead of sliding past it.
 */
export function mix(a: Cam, b: Cam, k: number): Cam {
  if (k <= 0) return a;
  if (k >= 1) return b;
  const zoom = lerp(a.zoom, b.zoom, k);
  let f = k;
  if (Math.abs(a.zoom - b.zoom) > 0.2) {
    const wa = 2 ** -a.zoom;
    const wb = 2 ** -b.zoom;
    f = clamp01((2 ** -zoom - wa) / (wb - wa));
  }
  return {
    x: lerp(a.x, b.x, f),
    y: lerp(a.y, b.y, f),
    zoom,
    pitch: lerp(a.pitch, b.pitch, k),
    bearing: a.bearing + turn(a.bearing, b.bearing) * k,
  };
}

const easeIO = (k: number) => {
  const t = clamp01(k);
  return t * t * t * (t * (t * 6 - 15) + 10);
};

/** The camera for one view through the whole film. */
export function buildPath(f: Film, view: ViewId, pic: Pic): Path {
  const n = f.n;
  const r = room(pic);
  const side = Math.min(r.w, r.h);
  const out: Path = {
    n,
    x: new Float64Array(n),
    y: new Float64Array(n),
    zoom: new Float64Array(n),
    pitch: new Float64Array(n),
    bearing: new Float64Array(n),
  };
  const O = overview(f, pic);
  const far = view === "director" && farDay(f);
  const [t0, t1] = far
    ? [
        Math.min(...f.torn.map((w) => w.start)),
        Math.max(...f.torn.map((w) => w.end)),
      ]
    : [0, 0];

  /* How fast the car crosses the ground in film time (km a second of film), over half a second. */
  const kms = new Float64Array(n);
  const half = Math.round(HZ * 0.25);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - half);
    const b = Math.min(n - 1, i + half);
    kms[i] =
      ((mi(f.lat[a], f.lon[a], f.lat[b], f.lon[b]) * 1.609) / (b - a || 1)) *
      HZ;
  }
  const pace = blur(kms, HZ * 0.45);

  /* The tornado the camera cares about: the one near the car, else the next one to come. */
  const foeX = new Float64Array(n);
  const foeY = new Float64Array(n);
  const foeKm = new Float64Array(n);
  const pull = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let k = f.foe[i];
    if ((view === "storm" || far) && k < 0) {
      // Nothing down: the nearest one of the day that is still to come (or the last there was).
      let best = Infinity;
      f.torn.forEach((w, q) => {
        const away =
          w.start > f.time[i] ? w.start - f.time[i] : (f.time[i] - w.end) * 3;
        const p = tornadoPositionAt(w, w.start);
        const d = mi(f.lat[i], f.lon[i], p[0], p[1]);
        const s = away / 60 + d;
        if (d < 160 && s < best) {
          best = s;
          k = q;
        }
      });
    }
    const cx = mercX(f.lon[i]);
    const cy = mercY(f.lat[i]);
    if (k < 0) {
      foeX[i] = cx;
      foeY[i] = cy;
      continue;
    }
    const w = f.torn[k];
    const p = tornadoPositionAt(
      w,
      Math.min(w.end, Math.max(w.start, f.time[i])),
    );
    foeX[i] = mercX(p[1]);
    foeY[i] = mercY(p[0]);
    foeKm[i] = mi(f.lat[i], f.lon[i], p[0], p[1]) * 1.609;
    pull[i] = view === "storm" ? 1 : f.near[i];
  }

  const span = new Float64Array(n);
  let turned = 0;
  for (let i = 0; i < n; i++) {
    const cx = mercX(f.lon[i]);
    const cy = mercY(f.lat[i]);
    const c = pull[i];
    const v = pace[i];
    let km: number;
    let fx = cx;
    let fy = cy;
    let pitch = 0;
    let aim = 0;
    let hold = 1;
    if (view === "behind") {
      km = Math.min(170, Math.max(15, v * 2.3 + 11));
      // The car sits low in the picture with the road ahead of it.
      const a = f.head[i] * D2R;
      const lead = (km * 0.2) / (WORLD_KM * Math.cos(f.lat[i] * D2R));
      fx += Math.sin(a) * lead;
      fy -= Math.cos(a) * lead;
      pitch = 62;
      aim = f.head[i];
    } else if (view === "top") {
      km = lerp(
        Math.min(230, Math.max(46, v * 3.4 + 30)),
        Math.min(90, Math.max(30, foeKm[i] * 2.4 + 16)),
        smooth(0.15, 0.7, c),
      );
      const k = 0.4 * smooth(0.2, 0.8, c);
      fx = lerp(fx, foeX[i], k);
      fy = lerp(fy, foeY[i], k);
    } else if (view === "storm") {
      km = Math.min(330, Math.max(26, foeKm[i] * 1.75 + 18));
      const k = foeKm[i] > 0 ? 0.5 : 0;
      fx = lerp(fx, foeX[i], k);
      fy = lerp(fy, foeY[i], k);
      pitch = 34;
    } else if (view === "orbit") {
      km = lerp(
        Math.min(190, Math.max(40, v * 3 + 24)),
        Math.min(70, Math.max(20, foeKm[i] * 2.2 + 12)),
        smooth(0.15, 0.75, c),
      );
      const k = 0.4 * smooth(0.25, 0.85, c);
      fx = lerp(fx, foeX[i], k);
      fy = lerp(fy, foeY[i], k);
      pitch = 56;
      aim = (i / HZ) * 15 - 30;
    } else {
      // The director's cut: wide on the open road, in and tilted when a tornado is near.
      const near = smooth(0.12, 0.72, c);
      km = lerp(
        Math.min(250, Math.max(far ? 150 : 54, v * 3.3 + 36)),
        Math.min(96, Math.max(19, foeKm[i] * 2.3 + 11)),
        near,
      );
      if (far && foeKm[i] > 0) {
        // Out wide enough for the car and the far-off storms while they are at their worst.
        const t = f.time[i];
        const w =
          smooth(t0 - 2700, t0 - 600, t) * (1 - smooth(t1 + 120, t1 + 900, t));
        km = lerp(km, Math.min(430, foeKm[i] * 1.5 + 50), w);
        fx = lerp(fx, foeX[i], 0.5 * w);
        fy = lerp(fy, foeY[i], 0.5 * w);
      }
      const k = 0.42 * smooth(0.2, 0.85, c);
      fx = lerp(fx, foeX[i], k);
      fy = lerp(fy, foeY[i], k);
      pitch = lerp(40, 60, smooth(0.25, 0.8, c));
      // Beside a tornado the camera looks from the car towards it; on the road it leans into the drive.
      const dx = foeX[i] - cx;
      const dy = foeY[i] - cy;
      const at = (Math.atan2(dx, -dy) * 180) / Math.PI;
      const lean = Math.sin(f.head[i] * D2R) * 14;
      const look = smooth(0.42, 0.72, c) * smooth(0.6, 2.4, foeKm[i]);
      hold = 0.25 + 0.75 * look;
      aim = lerp(lean, lean + turn(lean, at) * 0.85, look);
      // Slow motion: the tornado is the picture, seen from higher up so its wind lies open.
      const b = beatPull(f.beats, i / HZ);
      if (b) {
        const w = f.torn[b.i];
        const p = tornadoPositionAt(
          w,
          Math.min(w.end, Math.max(w.start, f.time[i])),
        );
        const d = mi(f.lat[i], f.lon[i], p[0], p[1]) * 1.609;
        km = lerp(km, Math.min(150, Math.max(34, d * 1.8 + 18)), b.k);
        fx = lerp(fx, mercX(p[1]), 0.55 * b.k);
        fy = lerp(fy, mercY(p[0]), 0.55 * b.k);
        pitch = lerp(pitch, 42, b.k);
      }
    }
    span[i] = Math.log2(km);
    out.x[i] = fx;
    out.y[i] = fy;
    out.pitch[i] = pitch;
    // Unwrapped, so the blur below never spins the long way round.
    turned += turn(turned, aim) * (i ? hold : 1);
    out.bearing[i] = view === "orbit" ? aim : turned;
  }

  if (view === "whole") {
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      out.x[i] = O.x;
      out.y[i] = O.y;
      out.zoom[i] = O.zoom + 0.1 * t;
      out.pitch[i] = 0;
      out.bearing[i] = 0;
    }
    return out;
  }

  const close = view === "behind";
  out.x = blur(out.x, HZ * (close ? 0.16 : 0.3));
  out.y = blur(out.y, HZ * (close ? 0.16 : 0.3));
  const wide = blur(span, HZ * 0.6);
  out.pitch = blur(out.pitch, HZ * 0.7);
  if (view !== "orbit")
    out.bearing = blur(out.bearing, HZ * (close ? 0.55 : 0.95));
  for (let i = 0; i < n; i++)
    out.zoom[i] = Math.min(12.6, zoomFor(2 ** wide[i], side, latOf(out.y[i])));

  /* The opening: the whole day on one picture, then down to the car. The close: back up to it. */
  const down = f.lead * HZ;
  const upAt = n - 1 - f.tail * HZ;
  const swoop = Math.min(HZ * 1.5, down * 0.75);
  const rise = Math.min(HZ * 1.5, f.tail * HZ * 0.55);
  for (let i = 0; i < n; i++) {
    const open = 1 - easeIO((i - (down - swoop)) / (swoop + HZ * 0.35));
    const end = easeIO((i - upAt) / rise);
    const k = Math.max(open, end);
    if (k <= 0) continue;
    const t = open > end ? i / HZ : (n - 1 - i) / HZ;
    const O2 = { ...O, zoom: O.zoom + 0.035 * t };
    const c = mix(camOf(out, i), O2, k);
    out.x[i] = c.x;
    out.y[i] = c.y;
    out.zoom[i] = c.zoom;
    out.pitch[i] = c.pitch;
    out.bearing[i] = c.bearing;
  }
  return out;
}

const camOf = (p: Path, i: number): Cam => ({
  x: p.x[i],
  y: p.y[i],
  zoom: p.zoom[i],
  pitch: p.pitch[i],
  bearing: p.bearing[i],
});

/** The camera at a (fractional) sample. */
export function camAt(p: Path, s: number): Cam {
  const i = Math.min(p.n - 1, Math.max(0, Math.floor(s)));
  const j = Math.min(p.n - 1, i + 1);
  const k = clamp01(s - i);
  const at = (a: Float64Array) => a[i] + (a[j] - a[i]) * k;
  return {
    x: at(p.x),
    y: at(p.y),
    zoom: at(p.zoom),
    pitch: at(p.pitch),
    bearing: p.bearing[i] + turn(p.bearing[i], p.bearing[j]) * k,
  };
}

/** What the owner changed with Closer, Wider, Tilt and Move, laid over whatever the film's camera does. */
export type Nudge = {
  zoom: number;
  pitch: number;
  bearing: number;
  /** Fractions of the picture. */
  dx: number;
  dy: number;
};
export function nudge(c: Cam, a: Nudge, pic: Pic): Cam {
  const zoom = Math.min(15, Math.max(2, c.zoom + a.zoom));
  const px = 512 * 2 ** zoom;
  const t = c.bearing * D2R;
  const ux = a.dx * pic.w;
  const uy = a.dy * pic.h;
  return {
    x: c.x + (ux * Math.cos(t) - uy * Math.sin(t)) / px,
    y: c.y + (ux * Math.sin(t) + uy * Math.cos(t)) / px,
    zoom,
    pitch: Math.min(75, Math.max(0, c.pitch + a.pitch)),
    bearing: c.bearing + a.bearing,
  };
}
