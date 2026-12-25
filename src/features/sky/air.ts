/**
 * The real color of the sky (upgrade 10.2, owner's pick zzw11:4). Not a set of painted presets:
 * sunlight is followed through a model of the actual atmosphere (air, haze and ozone) for the
 * sun's true height, the way games and films do it, then turned down so words stay readable on it.
 *
 * The picture faces south, as the maps of the night sky do: east on the left, west on the right,
 * high sky at the top and the horizon at the bottom. Pure math, tested.
 */
type V3 = [number, number, number];

const GROUND = 6371;
const TOP = 6471;
/** What air, haze and ozone take out of light, per kilometer at sea level (red, green, blue). */
const AIR: V3 = [5.802e-3, 13.558e-3, 33.1e-3];
const HAZE = 3.996e-3;
const HAZE_OUT = 4.44e-3;
const OZONE: V3 = [0.65e-3, 1.881e-3, 0.085e-3];
const G = 0.62;
const RAD = Math.PI / 180;

const airAt = (h: number) => Math.exp(-h / 8);
const hazeAt = (h: number) => Math.exp(-h / 1.2);
const ozoneAt = (h: number) => Math.max(0, 1 - Math.abs(h - 25) / 15);

/* ---------- how much sunlight reaches a height, for every angle of the sun */
const HN = 24;
const MN = 48;
let table: Float32Array | null = null;
/** Low sun needs the finest steps: that is where the color is. */
const muOf = (i: number) => {
  const u = (i / (MN - 1)) * 2 - 1;
  return Math.sign(u) * u * u;
};
function build() {
  const t = new Float32Array(HN * MN * 3);
  for (let i = 0; i < HN; i++) {
    const h = (TOP - GROUND) * (i / (HN - 1)) ** 2;
    const r = GROUND + h;
    for (let j = 0; j < MN; j++) {
      const mu = muOf(j);
      const at = (i * MN + j) * 3;
      const under = r * r * (mu * mu - 1) + GROUND * GROUND;
      // The Earth itself is in the way.
      if (mu < 0 && under > 0) continue;
      const far = -r * mu + Math.sqrt(r * r * (mu * mu - 1) + TOP * TOP);
      const [n, sum] = [28, [0, 0, 0]];
      for (let k = 0; k < n; k++) {
        const [a, b] = [(k / n) ** 2 * far, ((k + 1) / n) ** 2 * far];
        const s = (a + b) / 2;
        const z = Math.sqrt(r * r + s * s + 2 * r * s * mu) - GROUND;
        sum[0] += airAt(z) * (b - a);
        sum[1] += hazeAt(z) * (b - a);
        sum[2] += ozoneAt(z) * (b - a);
      }
      for (let c = 0; c < 3; c++)
        t[at + c] = Math.exp(
          -(AIR[c] * sum[0] + HAZE_OUT * sum[1] + OZONE[c] * sum[2]),
        );
    }
  }
  return t;
}
/** Sunlight left at `h` km up with the sun at `mu` (the cosine of its angle from overhead). */
export function sunlight(h: number, mu: number): V3 {
  const t = (table ??= build());
  const y = Math.sqrt(Math.max(0, h) / (TOP - GROUND)) * (HN - 1);
  const x = ((Math.sign(mu) * Math.sqrt(Math.abs(mu)) + 1) / 2) * (MN - 1);
  const [y0, x0] = [Math.min(HN - 2, y | 0), Math.min(MN - 2, x | 0)];
  const [fy, fx] = [Math.min(1, y - y0), Math.min(1, x - x0)];
  const at = (i: number, j: number, c: number) => t[(i * MN + j) * 3 + c];
  return [0, 1, 2].map(
    (c) =>
      (at(y0, x0, c) * (1 - fx) + at(y0, x0 + 1, c) * fx) * (1 - fy) +
      (at(y0 + 1, x0, c) * (1 - fx) + at(y0 + 1, x0 + 1, c) * fx) * fy,
  ) as V3;
}

const dir = (alt: number, az: number): V3 => [
  Math.cos(alt * RAD) * Math.sin(az * RAD),
  Math.cos(alt * RAD) * Math.cos(az * RAD),
  Math.sin(alt * RAD),
];

/** Light arriving from one direction, before any eye or screen gets used to it. */
function look(alt: number, az: number, sun: V3, haze: number): V3 {
  const v = dir(alt, az);
  const cos = v[0] * sun[0] + v[1] * sun[1] + v[2] * sun[2];
  const phaseAir = (3 / (16 * Math.PI)) * (1 + cos * cos);
  const g2 = G * G;
  const phaseHaze =
    ((3 / (8 * Math.PI)) * ((1 - g2) * (1 + cos * cos))) /
    ((2 + g2) * (1 + g2 - 2 * G * cos) ** 1.5);
  const r0 = GROUND + 0.1;
  const far = -r0 * v[2] + Math.sqrt(r0 * r0 * (v[2] * v[2] - 1) + TOP * TOP);
  const out: V3 = [0, 0, 0];
  const deep = [0, 0, 0];
  const n = 14;
  for (let k = 0; k < n; k++) {
    const [a, b] = [(k / n) ** 2 * far, ((k + 1) / n) ** 2 * far];
    const [s, ds] = [(a + b) / 2, b - a];
    const r = Math.sqrt(r0 * r0 + s * s + 2 * r0 * s * v[2]);
    const h = r - GROUND;
    const [dA, dH, dO] = [
      airAt(h) * ds,
      hazeAt(h) * haze * ds,
      ozoneAt(h) * ds,
    ];
    const mu = (r0 * sun[2] + s * cos) / r;
    const light = sunlight(h, mu);
    for (let c = 0; c < 3; c++) {
      const half =
        deep[c] + (AIR[c] * dA + HAZE_OUT * dH + OZONE[c] * dO) * 0.5;
      const t = Math.exp(-half);
      // Light that bounced more than once: a soft, even share of the same sun.
      const again = 0.055 * Math.max(0, light[c]) * (AIR[c] * dA + HAZE * dH);
      out[c] +=
        t *
        (light[c] * (phaseAir * AIR[c] * dA + phaseHaze * HAZE * dH) + again);
      deep[c] = deep[c] + AIR[c] * dA + HAZE_OUT * dH + OZONE[c] * dO;
    }
  }
  return out;
}

export type Air = {
  /** The sun's height and compass direction, in degrees. */
  alt: number;
  az: number;
  /** 0 clear to 1 solid cloud. */
  cover: number;
  /** 0 to 1: how dark and heavy that cloud is. */
  heavy: number;
  /** Extra haze: 1 is ordinary air, 6 is smoke or dust. */
  haze: number;
  /** A color the air itself carries (smoke, dust), and how much of it. */
  tint?: { rgb: V3; k: number };
};

export const lum = (c: ArrayLike<number>, i = 0) =>
  0.2126 * c[i] + 0.7152 * c[i + 1] + 0.0722 * c[i + 2];
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const smooth = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/** East to west across the picture, and overhead to horizon down it. */
export const EAST = 80;
export const WEST = 280;
export const HIGH = 78;
/** How far down the picture the horizon is; under it the page fades in. */
export const HORIZON = 0.66;
/** Where a direction in the sky falls on the picture, as shares of its width and height. */
export const place = (alt: number, az: number) => ({
  x: (az - EAST) / (WEST - EAST),
  y: HORIZON * (1 - alt / HIGH),
});

/**
 * The sky as a small grid of linear light, `w` by `h`, three numbers a cell. The whole picture is
 * brought to a brightness the page can carry: bright by day, dim by night, as eyes adapt.
 */
export function sky(w: number, h: number, a: Air): Float32Array {
  const sun = dir(a.alt, a.az);
  const px = new Float32Array(w * h * 3);
  let sum = 0;
  for (let y = 0; y < h; y++) {
    const up = 1 - y / (h - 1) / HORIZON;
    const alt = Math.max(mix(9, 0.9, smooth(18, 3, a.alt)), HIGH * up);
    for (let x = 0; x < w; x++) {
      const c = look(alt, mix(EAST, WEST, x / (w - 1)), sun, a.haze);
      const i = (y * w + x) * 3;
      px[i] = c[0];
      px[i + 1] = c[1];
      px[i + 2] = c[2];
      sum += lum(px, i);
    }
  }
  const mean = sum / (w * h);
  // How bright the eye finds the sky: full by day, a tenth by deep twilight.
  const want = 0.05 + 0.5 * smooth(-14, 9, a.alt);
  const gain = want / Math.max(mean, 0.0006);
  const night = smooth(-4, -16, a.alt);
  const gray = want * (0.9 - 0.62 * a.heavy);
  // The blue hour: ozone and light that has bounced many times turn the high sky deep blue.
  const blue = smooth(7, -4, a.alt) * smooth(-26, -9, a.alt);
  for (let i = 0; i < px.length; i += 3) {
    const l0 = lum(px, i) * gain;
    const up = Math.max(0, 1 - ((i / 3 / w) | 0) / (h - 1) / HORIZON);
    const dusk = blue * (0.12 + 0.8 * smooth(0.02, 0.5, up));
    for (let c = 0; c < 3; c++) {
      let v = mix(
        px[i + c] * gain,
        want * 0.62 * [0.42, 0.92, 3.1][c] * (0.55 + 0.45 * up),
        dusk,
      );
      // Away from the sun, dusk is slate blue, not black.
      v = Math.max(v, blue * want * [0.1, 0.16, 0.42][c]);
      // Under cloud the sky loses its color and evens out.
      v = mix(v, mix(gray, l0, 0.35) * [0.93, 1, 1.12][c], a.cover ** 2 * 0.92);
      if (a.tint) v = mix(v, l0 * a.tint.rgb[c], a.tint.k);
      // Starlight and airglow: night is never quite black.
      px[i + c] = v + night * [0.016, 0.031, 0.088][c] * (1 - 0.45 * a.cover);
    }
  }
  return px;
}

/** The brightest the sky may get at `y` (0 top, 1 bottom), so light words on it stay easy to read. */
export const ceiling = (y: number) => mix(0.52, 0.315, smooth(0, 0.3, y));

const srgb = (v: number) =>
  255 *
  (v <= 0.0031308
    ? Math.max(0, v) * 12.92
    : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055);

/**
 * One color turned down for the page the way the eye would: lightness drops, color stays (OKLab).
 * Linear light in, 0 to 255 out.
 */
export function toned(
  r: number,
  g: number,
  b: number,
  y: number,
  top = ceiling(y),
  most = 0.15,
): V3 {
  const l1 = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const l2 = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const l3 = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L0 = 0.2104542553 * l1 + 0.793617785 * l2 - 0.0040720468 * l3;
  const A = 1.9779984951 * l1 - 2.428592205 * l2 + 0.4505937099 * l3;
  const B = 0.0259040371 * l1 + 0.7827717662 * l2 - 0.808675766 * l3;
  const L = top * (1 - Math.exp(-L0 * 3));
  let hue = Math.atan2(B, A);
  // Dark yellow reads as olive: a low sun's gold leans to amber instead.
  const warm = 48 * RAD;
  if (hue > warm && hue < 2.3) hue = warm + (hue - warm) * 0.3;
  let C = Math.min(most, Math.hypot(A, B) * 1.05);
  for (let k = 0; k < 6; k++) {
    const [p, q] = [C * Math.cos(hue), C * Math.sin(hue)];
    const m1 = (L + 0.3963377774 * p + 0.2158037573 * q) ** 3;
    const m2 = (L - 0.1055613458 * p - 0.0638541728 * q) ** 3;
    const m3 = (L - 0.0894841775 * p - 1.291485548 * q) ** 3;
    const out: V3 = [
      4.0767416621 * m1 - 3.3077115913 * m2 + 0.2309699292 * m3,
      -1.2684380046 * m1 + 2.6097574011 * m2 - 0.3413193965 * m3,
      -0.0041960863 * m1 - 0.7034186147 * m2 + 1.707614701 * m3,
    ];
    // Too rich for a screen at this depth: a little less color, never a different one.
    if (k === 5 || Math.min(...out) > -0.0006)
      return [srgb(out[0]), srgb(out[1]), srgb(out[2])];
    C *= 0.82;
  }
  return [0, 0, 0];
}

/** The sky as `w` by `h` finished colors (0 to 255), softened so no cell can be seen. */
export function skyColors(w: number, h: number, a: Air): Float32Array {
  const light = sky(w, h, a);
  const soft = new Float32Array(light.length);
  for (let pass = 0; pass < 3; pass++) {
    const [from, to] = pass % 2 ? [soft, light] : [light, soft];
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        for (let c = 0; c < 3; c++) {
          const at = (n: number) =>
            from[(y * w + Math.min(w - 1, Math.max(0, n))) * 3 + c];
          to[(y * w + x) * 3 + c] = (at(x - 1) + 2 * at(x) + at(x + 1)) / 4;
        }
  }
  // And down the picture, so the horizon is a glow and not a line.
  for (let y = 0; y < h; y++)
    for (let i = y * w * 3; i < (y + 1) * w * 3; i++) {
      const at = (n: number) =>
        soft[i + (Math.min(h - 1, Math.max(0, y + n)) - y) * w * 3];
      light[i] = (at(-2) + 2 * at(-1) + 2 * at(0) + 2 * at(1) + at(2)) / 8;
    }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3;
      const q = toned(light[i], light[i + 1], light[i + 2], y / (h - 1));
      soft.set(q, i);
    }
  return soft;
}
