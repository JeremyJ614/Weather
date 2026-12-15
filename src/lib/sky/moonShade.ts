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
): { lon: number; lat: number; z: number } | null {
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
  return { lon, lat, z };
}

/** Paints the moon into RGBA bytes (size × size). Texture is gray, w × h, longitude -180..180. */
export function paintMoon(
  tex: { data: Uint8Array | Uint8ClampedArray; w: number; h: number },
  size: number,
  view: MoonView,
  out: Uint8ClampedArray,
): void {
  const { sun, lon: lon0, lat: lat0 } = view;
  const R = size / 2 - 1.5;
  const cx = size / 2;
  const sample = (lon: number, lat: number) => {
    let u = (lon / TAU + 0.5) % 1;
    if (u < 0) u += 1;
    const v = 0.5 - lat / Math.PI;
    const fx = u * tex.w - 0.5;
    const fy = Math.min(tex.h - 1, Math.max(0, v * tex.h - 0.5));
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = fx - x0;
    const ty = fy - y0;
    const px = (xx: number, yy: number) =>
      tex.data[Math.min(tex.h - 1, yy) * tex.w + ((xx + tex.w) % tex.w)];
    const top = px(x0, y0) * (1 - tx) + px(x0 + 1, y0) * tx;
    const bot = px(x0, y0 + 1) * (1 - tx) + px(x0 + 1, y0 + 1) * tx;
    return (top * (1 - ty) + bot * ty) / 255;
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
      const albedo = sample(surf.lon, surf.lat);
      const mu0 = x * sun[0] + y * sun[1] + z * sun[2];
      const lit = scatter(mu0, z);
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
