import { kindFor } from "@/features/weather/kinds";
import { LOOKS } from "@/features/sky/state";
import type { Hour } from "@/lib/weather/types";
import {
  clamp,
  css,
  fallOf,
  mix,
  smooth,
  type Paints,
  type RGB,
} from "../scales";

/**
 * Ridge Week's picture: a mountain range whose skyline is exactly the week's hourly temperature.
 * The mountains are a real surface (spurs, gullies, light from the left, near ground hiding far
 * ground) that never rises above that line. A nearer, darker range is the dew point: where the
 * two meet, the air is full. Drawn once when the forecast changes, then it is only a picture.
 */
export type Week = {
  hours: Hour[];
  /** Column of an hour and row of a temperature, as shares of the picture. */
  x: (i: number) => number;
  y: (f: number) => number;
};
export function weekOf(hours: Hour[], drop = 0.19): Week {
  const t = hours.map((h) => h.temp);
  const [lo, hi] = [Math.min(...t), Math.max(...t)];
  const span = Math.max(14, hi - lo);
  const mid = (hi + lo) / 2;
  return {
    hours,
    x: (i) => i / (hours.length - 1),
    y: (f) => 0.27 + drop * (0.5 - (f - mid) / span),
  };
}

/** A smooth line through every hour that never overshoots one. */
export function lineOf(v: number[]) {
  const n = v.length;
  const d = v.map((_, i) => (i < n - 1 ? v[i + 1] - v[i] : 0));
  const m = v.map((_, i) =>
    !i
      ? d[0]
      : i === n - 1
        ? d[n - 2]
        : d[i - 1] * d[i] <= 0
          ? 0
          : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]),
  );
  return (x: number) => {
    const i = Math.min(n - 2, Math.max(0, Math.floor(x)));
    const t = clamp(x - i);
    const [a, b] = [t * t * (3 - 2 * t), t * (1 - t)];
    return v[i] * (1 - a) + v[i + 1] * a + b * ((1 - t) * m[i] - t * m[i + 1]);
  };
}

const hash = (x: number, y: number) => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const noise = (x: number, y: number) => {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [x - i, y - j];
  const [a, b] = [u * u * (3 - 2 * u), v * v * (3 - 2 * v)];
  return (
    (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) +
    (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b
  );
};
/** Sharp crests between soft hollows, as water leaves them. */
const spurs = (x: number, y: number) => {
  let [sum, amp, f] = [0, 0.55, 1];
  for (let o = 0; o < 4; o++) {
    const r = 1 - Math.abs(2 * noise(x * f + o * 17, y * f + o * 9) - 1);
    sum += amp * r * r;
    amp *= 0.48;
    f *= 2.07;
  }
  return sum;
};

const ROWS = 190;
type Coat = {
  near: RGB;
  /** The land between its lit heights and its dark foot. */
  body: RGB;
  far: (x: number) => RGB;
  light: (x: number) => number;
  seed: number;
  /** How much of the picture the land takes from its foot to its back. */
  deep: number;
};

/**
 * One range: `crest(x)` is the row its skyline must follow, `foot` the row it stands on. Seen from
 * a little above, so its spurs come down toward the eye the way real ones do.
 */
function* range(
  out: Uint8ClampedArray,
  W: number,
  H: number,
  crest: (x: number) => number,
  foot: number,
  coat: Coat,
) {
  const gw = Math.ceil(W / 2) + 1;
  const h = new Float32Array(gw * ROWS);
  const open = new Float32Array(gw * ROWS);
  const tall = new Float32Array(gw);
  const lean = H * coat.deep;
  for (let i = 0; i < gw; i++)
    tall[i] = Math.max(2, foot - lean - crest(i * 2));
  // The massif under the peaks: the same skyline with its days and nights ironed out.
  const wide = new Float32Array(gw);
  const reach = Math.max(2, Math.round(H * 0.09));
  const cap = (k: number) => tall[Math.min(gw - 1, Math.max(0, k))];
  let sum = 0;
  for (let k = -reach; k <= reach; k++) sum += cap(k);
  for (let i = 0; i < gw; i++) {
    wide[i] = sum / (2 * reach + 1);
    sum += cap(i + reach + 1) - cap(i - reach);
  }
  const at = (row: Float32Array, i: number) => {
    const v = Math.min(gw - 1.001, Math.max(0, i));
    const k = v | 0;
    return row[k] + (row[k + 1] - row[k]) * (v - k);
  };
  const far = coat.deep * 2.1;
  for (let j = 0; j < ROWS; j++) {
    const z = j / (ROWS - 1);
    const back = smooth(0.74, 1, z);
    for (let i = 0; i < gw; i++) {
      const [x, y] = [(i * 2) / H, z * far];
      // Lower down, the ridges wander off to the sides.
      const bend = (noise(x * 2.6 + coat.seed, y * 2.6) - 0.5) * 0.34 * (1 - z);
      const g = ((x + bend) * H) / 2;
      const peak = smooth(0.45, 1, z);
      const bulk =
        (at(wide, g) * (1 - peak) + at(tall, g) * peak) * (0.3 + 0.7 * z);
      // Height counts as distance too, so steep faces get their own ledges and gullies.
      const s = spurs(
        (x + bend * 0.7) * 4 + coat.seed,
        (y + (bulk / H) * 1.7) * 4 + 5.3,
      );
      const face = bulk * (0.76 + 0.46 * s) + H * 0.13 * (s - 0.45);
      const v = face * (1 - back) + tall[i] * back;
      // Never above the skyline: that line belongs to the forecast.
      h[j * gw + i] =
        j === ROWS - 1 ? tall[i] : Math.min(v, tall[i] + (1 - z) * lean - 1);
      open[j * gw + i] = s;
    }
    if (j % 10 === 0) yield;
  }
  const step = (far * H * 2) / (ROWS - 1);
  const now = [0, 0, 0];
  const was = [0, 0, 0];
  for (let sx = 0; sx < W; sx++) {
    if (sx % 24 === 0) yield;
    let floor = H;
    let low = 0;
    const gx = sx / 2;
    const i = Math.min(gw - 2, gx | 0);
    const u = gx - i;
    const [tone, sun, top] = [coat.far(sx), coat.light(sx), crest(sx)];
    for (let j = 0; j < ROWS; j++) {
      const o = j * gw + i;
      const v = h[o] * (1 - u) + h[o + 1] * u;
      const sy = foot - v - (j / (ROWS - 1)) * lean;
      const first = Math.max(0, Math.ceil(sy));
      if (first >= floor && j) continue;
      const [l, r] = [
        Math.max(j * gw, o - 1),
        Math.min((j + 1) * gw - 1, o + 2),
      ];
      // Gentler than the drawing's own slopes: a day is a steep mountain on a small screen.
      const dx = ((h[r] - h[l]) / ((r - l) * 2)) * 0.55;
      const [n, f] = [
        Math.max(i, o - gw),
        Math.min((ROWS - 1) * gw + i, o + gw),
      ];
      const dz = ((h[f] - h[n]) / step) * 0.55;
      // Light from the upper left, a little on the eye's side.
      const lit =
        Math.max(0, dx * 0.8 + 0.5 + dz * 0.3) / Math.hypot(dx, 1, dz);
      const face =
        smooth(0.1, 0.98, lit) * (0.42 + 0.58 * smooth(0.16, 0.66, open[o]));
      const depth = clamp((sy - top) / (H * 0.46));
      // Each hour colors the heights; lower down the whole range shares one tone.
      const fade = smooth(0, 0.62, depth + (0.5 - open[o]) * 0.22);
      const base = mix(
        mix(tone, coat.body, fade),
        coat.near,
        smooth(0.3, 1, depth),
      );
      const day = sun + (0.7 - sun) * fade;
      const k = (0.16 + 1.05 * face) * (0.5 + 0.5 * day) * (1 - 0.25 * depth);
      const shine = 24 * smooth(0.7, 1, face) * day * (1 - depth);
      for (let c = 0; c < 3; c++) now[c] = base[c] * k + shine;
      if (j)
        for (let p = first; p < floor; p++) {
          const q = (p * W + sx) * 4;
          const t = clamp((p - sy) / Math.max(1, low - sy));
          for (let c = 0; c < 3; c++)
            out[q + c] = now[c] + (was[c] - now[c]) * t;
          // The top row is thinned so the skyline has no steps.
          out[q + 3] =
            p === first && j === ROWS - 1
              ? 255 * (1 - (first - sy) * 0.5)
              : 255;
        }
      floor = Math.min(floor, first);
      low = sy;
      for (let c = 0; c < 3; c++) was[c] = now[c];
    }
  }
}

export async function paintWeek(
  c: HTMLCanvasElement,
  w: Week,
  p: Paints,
  live: () => boolean,
) {
  const [W, H] = [c.width, c.height];
  const own = document.createElement("canvas");
  [own.width, own.height] = [W, H];
  const g = own.getContext("2d")!;
  const { hours } = w;
  const n = hours.length;
  const idx = (x: number) => (x / (W - 1)) * (n - 1);
  const temp = lineOf(hours.map((h) => h.temp));
  const dew = lineOf(hours.map((h) => h.dewF ?? h.temp - 12));
  const day = lineOf(hours.map((h) => (h.isDay ? 1 : 0)));
  const look = hours.map((h) => LOOKS[kindFor(h.short, h.isDay)]);
  const cover = lineOf(look.map((l) => l.cover));
  const crest = (x: number) => w.y(temp(idx(x))) * H;
  const wet = (x: number) =>
    Math.min(
      H * 0.93,
      Math.max(crest(x) + H * 0.07, w.y(dew(idx(x))) * H + H * 0.13),
    );

  // The air behind: warm where the sun is out, clear night between, stars where the sky is open.
  for (let i = 0; i < n; i++) {
    if (!hours[i].isDay || (i && hours[i - 1].isDay && i % 24 !== 0)) continue;
    let end = i;
    while (end < n - 1 && hours[end + 1].isDay) end++;
    const x = w.x((i + end) / 2) * W;
    const clear = 1 - cover((i + end) / 2);
    const r = (W / n) * 9.5;
    const y = crest(x) + H * 0.02;
    const glow = g.createRadialGradient(x, y, 0, x, y, r * 1.5);
    const tone = mix(p.part.day, p.temp(temp((i + end) / 2)), 0.35);
    glow.addColorStop(0, css(tone, 0.2 + 0.34 * clear));
    glow.addColorStop(0.45, css(tone, 0.08 + 0.12 * clear));
    glow.addColorStop(1, css(tone, 0));
    g.fillStyle = glow;
    g.fillRect(x - r * 1.5, y - r * 1.5, r * 3, r * 3);
  }
  let seed = 7;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < W / 2.4; k++) {
    const [x, y, b] = [next() * W, next() ** 1.2 * H * 0.6, next()];
    const dark = (1 - day(idx(x))) * (1 - cover(idx(x)));
    if (dark < 0.15 || y > crest(x) - 3) continue;
    g.globalAlpha = dark * (0.2 + 0.75 * b ** 3);
    g.fillStyle = "#e9efff";
    g.fillRect(x, y, 1 + b * 1.3, 1 + b * 1.3);
  }
  // Rain and snow fall where and when they are likely, as thick as the chance.
  for (let k = 0; k < W * 1.5; k++) {
    const x = next() * W;
    const h = hours[Math.round(idx(x))];
    const pop = h.pop ?? 0;
    if (pop < 15 || next() * 100 > pop) continue;
    const kind = fallOf(kindFor(h.short, h.isDay));
    const y = next() * crest(x);
    g.globalAlpha = (0.12 + 0.45 * (pop / 100)) * smooth(0, H * 0.16, y);
    g.fillStyle = g.strokeStyle = css(p.part[kind === "storm" ? "rain" : kind]);
    g.beginPath();
    if (kind === "rain" || kind === "storm") {
      g.lineWidth = Math.max(1, H * 0.0036);
      g.moveTo(x, y);
      g.lineTo(x - H * 0.012, y + H * 0.05);
      g.stroke();
    } else {
      g.arc(x, y, H * (0.003 + 0.0035 * next()), 0, 7);
      g.fill();
    }
  }
  g.globalAlpha = 1;

  const layer = async (
    line: (x: number) => number,
    foot: number,
    coat: Coat,
  ) => {
    const img = g.createImageData(W, H);
    const job = range(img.data, W, H, line, foot, coat);
    let t0 = performance.now();
    while (!job.next().done) {
      if (performance.now() - t0 < 6) continue;
      await new Promise((r) => setTimeout(r, 3));
      if (!live()) return false;
      t0 = performance.now();
    }
    const sheet = document.createElement("canvas");
    [sheet.width, sheet.height] = [W, H];
    sheet.getContext("2d")!.putImageData(img, 0, 0);
    g.drawImage(sheet, 0, 0);
    return true;
  };
  const night: RGB = [34, 46, 88];
  const sunlit = (x: number) =>
    0.4 + 0.6 * day(idx(x)) * (1 - 0.45 * cover(idx(x)));
  const back = await layer(crest, H * 1.34, {
    near: [16, 24, 42],
    body: mix(p.temp(temp((n - 1) / 2)), [46, 74, 118], 0.62),
    far: (x) => {
      const t = p.temp(temp(idx(x)));
      return mix(
        mix(night, t, 0.55),
        mix(t, [255, 244, 226], 0.16),
        day(idx(x)),
      );
    },
    light: sunlit,
    seed: 3.7,
    deep: 0.44,
  });
  if (!back) return false;
  // Haze between the two ranges sets them apart.
  const haze = g.createLinearGradient(0, H * 0.45, 0, H);
  haze.addColorStop(0, "rgb(120 146 190 / 0)");
  haze.addColorStop(0.75, "rgb(120 146 190 / 0.2)");
  haze.addColorStop(1, "rgb(120 146 190 / 0.12)");
  g.globalCompositeOperation = "source-atop";
  g.fillStyle = haze;
  g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = "source-over";
  const front = await layer(wet, H * 1.5, {
    near: [7, 11, 20],
    body: mix([22, 34, 50], p.part.dew, 0.2),
    far: (x) => mix([20, 30, 46], p.part.dew, 0.26 + 0.12 * day(idx(x))),
    light: (x) => 0.35 + 0.5 * sunlit(x),
    seed: 21.3,
    deep: 0.34,
  });
  if (!front) return false;

  // The near range's own line, quieter than the skyline.
  g.strokeStyle = css(p.part.dew, 0.55);
  g.lineWidth = Math.max(1, H * 0.0034);
  g.beginPath();
  for (let x = 0; x <= W; x += 2) g.lineTo(x, wet(x));
  g.stroke();
  // The skyline itself glows in the temperature's own color.
  const glow = g.createLinearGradient(0, 0, W, 0);
  for (let k = 0; k <= 48; k++)
    glow.addColorStop(k / 48, css(p.temp(temp((k / 48) * (n - 1)))));
  g.strokeStyle = glow;
  g.lineJoin = "round";
  for (const [wide, a] of [
    [0.05, 0.07],
    [0.028, 0.12],
    [0.014, 0.25],
    [0.0066, 1],
  ]) {
    g.globalAlpha = a;
    g.lineWidth = H * wide;
    g.beginPath();
    for (let x = 0; x <= W; x += 2) g.lineTo(x, crest(x));
    g.stroke();
  }
  g.globalAlpha = 1;
  c.getContext("2d")!.clearRect(0, 0, W, H);
  c.getContext("2d")!.drawImage(own, 0, 0);
  return true;
}
