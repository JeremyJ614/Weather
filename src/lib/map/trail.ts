/**
 * The paint for a glowing route that draws itself: one `line-gradient` over `line-progress`
 * with a dim drawn part, a tail that brightens toward the head and a white-hot head.
 * Pure, so the stops can be tested without a map.
 */
export type Rgb = [number, number, number];

export function toRgb(css: string, fallback: Rgb = [255, 210, 63]): Rgb {
  const h = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(css.trim());
  if (h) {
    const v = h[1].length === 3 ? h[1].replace(/./g, (c) => c + c) : h[1];
    return [
      parseInt(v.slice(0, 2), 16),
      parseInt(v.slice(2, 4), 16),
      parseInt(v.slice(4, 6), 16),
    ];
  }
  const m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(css.trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : fallback;
}

const clamp = (n: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, n));

/** Colour of the route at progress x when the head is at h: [r, g, b, alpha]. */
export function trailAt(
  x: number,
  h: number,
  c: Rgb,
  base: number,
  tail = 0.28,
): [number, number, number, number] {
  if (x > h) return [c[0], c[1], c[2], 0];
  const d = h - x;
  if (d < 0.03) {
    const w = 1 - d / 0.03;
    return [
      Math.round(c[0] + (255 - c[0]) * w),
      Math.round(c[1] + (255 - c[1]) * w),
      Math.round(c[2] + (255 - c[2]) * w),
      1,
    ];
  }
  const t = clamp((d - 0.03) / (tail - 0.03));
  return [c[0], c[1], c[2], 1 - (1 - base) * t];
}

/** MapLibre expression for `line-gradient`, stops strictly ascending inside 0..1. */
export function trailGradient(
  head: number,
  c: Rgb,
  base: number,
  tail = 0.28,
): unknown[] {
  const xs = [0, head - tail, head - 0.03, head, head + 0.0004, 1]
    .map((x) => clamp(x))
    .sort((a, b) => a - b);
  const stops: number[] = [];
  for (const x of xs) {
    if (!stops.length || x > stops[stops.length - 1] + 1e-6) stops.push(x);
  }
  if (stops.length < 2) stops.push(1);
  if (stops[stops.length - 1] < 1) stops.push(1);
  const out: unknown[] = ["interpolate", ["linear"], ["line-progress"]];
  stops.forEach((x, i) => {
    const [r, g, b, a] = trailAt(x, head, c, base, tail);
    out.push(
      i === stops.length - 1 ? 1 : x,
      `rgba(${r},${g},${b},${a.toFixed(3)})`,
    );
  });
  return out;
}

/** 0 → 1 over the draw (eased), then a short settle (1 → 1.25) while the trail brightens into place. */
export function drawProgress(
  elapsedMs: number,
  drawMs: number,
  settleMs = 900,
): number {
  const t = clamp(elapsedMs / drawMs);
  if (elapsedMs < drawMs)
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  return 1 + clamp((elapsedMs - drawMs) / settleMs) * 0.25;
}
