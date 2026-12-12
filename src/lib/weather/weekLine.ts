/**
 * The city's week as one line (Jay's Social Corner, upgrade list A6): the hourly forecast turned
 * into a smooth curve that never overshoots a real value, a tidy temperature axis, and each
 * day's high and low. Pure, so every piece is tested.
 */
export type Pt = { ms: number; f: number; day: boolean };

/** A smooth curve through the points that never rises above or falls below the values around it. */
export function monotone(xs: number[], ys: number[], steps: number) {
  const n = xs.length;
  if (n < 2) return { x: xs.slice(), y: ys.slice() };
  const dx: number[] = [];
  const sl: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(xs[i + 1] - xs[i]);
    sl.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i] || 1));
  }
  const m: number[] = new Array<number>(n);
  m[0] = sl[0];
  m[n - 1] = sl[n - 2];
  for (let i = 1; i < n - 1; i++) {
    m[i] = sl[i - 1] * sl[i] <= 0 ? 0 : (sl[i - 1] + sl[i]) / 2;
  }
  for (let i = 0; i < n - 1; i++) {
    if (sl[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const a = m[i] / sl[i];
    const b = m[i + 1] / sl[i];
    const s = a * a + b * b;
    if (s > 9) {
      const t = 3 / Math.sqrt(s);
      m[i] = t * a * sl[i];
      m[i + 1] = t * b * sl[i];
    }
  }
  const x: number[] = [];
  const y: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const last = i === n - 2;
    for (let k = 0; k < steps + (last ? 1 : 0); k++) {
      const t = k / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      x.push(xs[i] + dx[i] * t);
      y.push(
        (2 * t3 - 3 * t2 + 1) * ys[i] +
          (t3 - 2 * t2 + t) * dx[i] * m[i] +
          (-2 * t3 + 3 * t2) * ys[i + 1] +
          (t3 - t2) * dx[i] * m[i + 1],
      );
    }
  }
  return { x, y };
}

/** The axis the line is drawn on: whole steps (every 5° for a mild week, 10° otherwise) with room above and below. */
export function tempAxis(min: number, max: number) {
  const step = max - min <= 30 ? 5 : 10;
  let lo = Math.floor((min - 3) / step) * step;
  let hi = Math.ceil((max + 3) / step) * step;
  while (hi - lo < 4 * step) {
    if (min - lo <= hi - max) lo -= step;
    else hi += step;
  }
  return { lo, hi, step };
}

export type DayExtreme = {
  /** The local calendar date, YYYY-MM-DD. */
  date: string;
  hi: Pt;
  lo: Pt;
  /** The first hour of the day in the forecast and how many hours of it there are. */
  from: number;
  hours: number;
};

/**
 * Each local day's high and low. A day with fewer than `min` hours in the forecast (the one the
 * forecast starts in the evening of, or ends early in) is left out, so no tag calls an
 * afternoon's start "the high".
 */
export function dayExtremes(pts: Pt[], tz: string, min = 12): DayExtreme[] {
  const key = new Intl.DateTimeFormat("en-CA", { timeZone: tz });
  const out: DayExtreme[] = [];
  pts.forEach((p, i) => {
    const date = key.format(p.ms);
    let d = out[out.length - 1];
    if (!d || d.date !== date) {
      d = { date, hi: p, lo: p, from: i, hours: 0 };
      out.push(d);
    }
    d.hours += 1;
    if (p.f > d.hi.f) d.hi = p;
    if (p.f < d.lo.f) d.lo = p;
  });
  return out.filter((d) => d.hours >= min);
}
