/**
 * The moon as a lit sphere: the real phase, the real tilt of the bright limb and the
 * libration (the slow rocking that lets us see about 59% of the surface over a month).
 *
 * Pure maths over a grayscale equirectangular texture (NASA LROC, public domain), so it
 * can be tested without a canvas. The component paints the result.
 */
import { moonEcliptic, moonIllumination } from "./astro";

const RAD = Math.PI / 180;
const TAU = Math.PI * 2;

/** Selenographic longitude and latitude of the point facing Earth, radians (Meeus ch. 53). */
export function libration(date: Date): { lon: number; lat: number } {
  const d = date.getTime() / 86400000 - 10957.5;
  const { l, b } = moonEcliptic(d);
  const I = 1.54242 * RAD;
  const omega = (125.0445 - 0.0529538 * d) * RAD;
  const F = (93.272 + 13.22935 * d) * RAD;
  const W = l - omega;
  const A = Math.atan2(
    Math.sin(W) * Math.cos(b) * Math.cos(I) - Math.sin(b) * Math.sin(I),
    Math.cos(W) * Math.cos(b),
  );
  let lon = A - F;
  lon = ((((lon + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
  const lat = Math.asin(
    -Math.sin(W) * Math.cos(b) * Math.sin(I) - Math.sin(b) * Math.cos(I),
  );
  return { lon, lat };
}

export interface MoonView {
  /** Sun direction in view space (x right, y up, z toward the viewer). */
  sun: [number, number, number];
  lon: number;
  lat: number;
  /** 0 new … 1 full */
  fraction: number;
}

/** Everything the renderer needs for one moment. */
export function moonView(date: Date): MoonView {
  const ill = moonIllumination(date);
  const { lon, lat } = libration(date);
  const inc = Math.acos(Math.max(-1, Math.min(1, 2 * ill.fraction - 1)));
  // Screen direction of the sun with north up: position angle runs north to east, east on the left.
  const dx = -Math.sin(ill.limb);
  const dy = Math.cos(ill.limb);
  return {
    sun: [Math.sin(inc) * dx, Math.sin(inc) * dy, Math.cos(inc)],
    lon,
    lat,
    fraction: ill.fraction,
  };
}

/**
 * Brightness of a point on the lit moon. Lommel-Seeliger scattering (mu0 / (mu0 + mu)):
 * unlike a plain Lambert ball, a full moon stays flat to its edge as the real one does.
 */
export function scatter(mu0: number, mu: number): number {
  if (mu0 <= 0) return 0;
  const soft = Math.min(1, mu0 / 0.07);
  return ((2 * mu0) / (mu0 + Math.max(mu, 0.02))) * 0.5 * soft * (2 - soft);
}

/** Selenographic longitude and latitude (radians) of the point at screen (x, y) on the unit disc. */
export function surfaceAt(
  x: number,
  y: number,
  lon0: number,
  lat0: number,
): {
  lon: number;
  lat: number;
  z: number;
  /** East and north along the ground there, in view space: what a slope tips the light by. */
  east: [number, number, number];
  north: [number, number, number];
} | null {
  const r2 = x * x + y * y;
  if (r2 > 1) return null;
  const z = Math.sqrt(1 - r2);
  // Tilt the near-side frame by the sub-Earth latitude, then spin it by the longitude.
  const cl = Math.cos(lat0);
  const sl = Math.sin(lat0);
  const y2 = y * cl + z * sl;
  const z2 = -y * sl + z * cl;
  const lat = Math.asin(Math.max(-1, Math.min(1, y2)));
  const lon = lon0 + Math.atan2(x, z2);
  const c = Math.max(1e-4, Math.sqrt(Math.max(0, 1 - y2 * y2)));
  const sd = x / c;
  const cd = z2 / c;
  return {
    lon,
    lat,
    z,
    east: [cd, sd * sl, -sd * cl],
    north: [-y2 * sd, c * cl + y2 * cd * sl, c * sl - y2 * cd * cl],
  };
}

/** A gray map of the moon, `span` degrees either side of the middle (180 is the whole moon). */
export type MoonTex = {
  data: Uint8Array | Uint8ClampedArray;
  w: number;
  h: number;
  span?: number;
  /** How the ground rises to the east and to the north, as slopes, one per texel. */
  rise?: { east: Float32Array; north: Float32Array };
};

/** Meters per gray level of the height map, and the moon's radius. */
const LEVEL = 128;
const RADIUS = 1_737_400;

/**
 * The ground's slopes from a height map (NASA LOLA), so craters and mountains catch the light the
 * way they do along the real terminator. `gain` deepens them a little: at a TV's distance the
 * true slopes read as flat.
 */
export function slopes(
  height: Uint8Array | Uint8ClampedArray,
  w: number,
  h: number,
  span = 180,
  gain = 1.7,
): NonNullable<MoonTex["rise"]> {
  const east = new Float32Array(w * h);
  const north = new Float32Array(w * h);
  const dy = (Math.PI * RADIUS) / h;
  const dx0 = ((span / 180) * Math.PI * 2 * RADIUS) / w;
  for (let y = 0; y < h; y++) {
    // Texels narrow toward the poles; past 80 degrees they are too thin to take a slope from.
    const c = Math.max(0.17, Math.cos((0.5 - (y + 0.5) / h) * Math.PI));
    const up = Math.max(0, y - 1) * w;
    const down = Math.min(h - 1, y + 1) * w;
    for (let x = 0; x < w; x++) {
      const l = height[y * w + Math.max(0, x - 1)];
      const r = height[y * w + Math.min(w - 1, x + 1)];
      east[y * w + x] = (((r - l) * LEVEL) / (2 * dx0 * c)) * gain;
      north[y * w + x] =
        (((height[up + x] - height[down + x]) * LEVEL) / (2 * dy)) * gain;
    }
  }
  return { east, north };
}

/** Paints the moon into RGBA bytes (size × size). */
export function paintMoon(
  tex: MoonTex,
  size: number,
  view: MoonView,
  out: Uint8ClampedArray,
): void {
  const { sun, lon: lon0, lat: lat0 } = view;
  const R = size / 2 - 1.5;
  const cx = size / 2;
  const span = (tex.span ?? 180) / 180;
  // Where a point falls on the map, set once and read from each of its layers.
  let [x0, y0, tx, ty] = [0, 0, 0, 0];
  const aim = (lon: number, lat: number) => {
    let u = (lon / TAU + 0.5) % 1;
    if (u < 0) u += 1;
    const v = 0.5 - lat / Math.PI;
    const fx = ((u - 0.5) / span + 0.5) * tex.w - 0.5;
    const fy = Math.min(tex.h - 1, Math.max(0, v * tex.h - 0.5));
    x0 = Math.floor(fx);
    y0 = Math.floor(fy);
    tx = fx - x0;
    ty = fy - y0;
  };
  const read = (of: ArrayLike<number>) => {
    const px = (xx: number, yy: number) =>
      of[Math.min(tex.h - 1, yy) * tex.w + ((xx + tex.w) % tex.w)];
    const top = px(x0, y0) * (1 - tx) + px(x0 + 1, y0) * tx;
    const bot = px(x0, y0 + 1) * (1 - tx) + px(x0 + 1, y0 + 1) * tx;
    return top * (1 - ty) + bot * ty;
  };
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const o = (py * size + px) * 4;
      const x = (px + 0.5 - cx) / R;
      const y = -(py + 0.5 - cx) / R;
      const r = Math.hypot(x, y);
      if (r > 1 + 1.2 / R) {
        out[o + 3] = 0;
        continue;
      }
      const edge = Math.min(1, Math.max(0, (1 + 1 / R - r) * R));
      const k0 = r > 0.9999 ? 0.9999 / r : 1;
      const surf = surfaceAt(x * k0, y * k0, lon0, lat0);
      if (!surf) {
        out[o + 3] = 0;
        continue;
      }
      const z = surf.z;
      aim(surf.lon, surf.lat);
      const albedo = read(tex.data) / 255;
      let mu0 = x * sun[0] + y * sun[1] + z * sun[2];
      let mu = z;
      // Slopes tip the ground toward the sun or away from it; past the terminator only the
      // peaks still catch light.
      if (tex.rise && mu0 > -0.06) {
        const se = read(tex.rise.east);
        const sn = read(tex.rise.north);
        const { east: e, north: n } = surf;
        const nx = x - se * e[0] - sn * n[0];
        const ny = y - se * e[1] - sn * n[1];
        const nz = z - se * e[2] - sn * n[2];
        const len = Math.hypot(nx, ny, nz);
        mu0 = (nx * sun[0] + ny * sun[1] + nz * sun[2]) / len;
        mu = Math.max(0.02, nz / len);
      }
      const lit = scatter(mu0, mu);
      // Earthshine: the dark side is not black, it is lit faintly by the Earth.
      const earth = 0.035 * (1 - lit) * (0.35 + z * 0.65);
      const k = Math.min(1, lit * (0.18 + albedo * 1.25) + earth * albedo * 2);
      out[o] = 255 * Math.min(1, k * 1.0 + earth * 0.05);
      out[o + 1] = 255 * Math.min(1, k * 0.985 + earth * 0.1);
      out[o + 2] = 255 * Math.min(1, k * 0.94 + earth * 0.3);
      out[o + 3] = 255 * edge;
    }
  }
}
