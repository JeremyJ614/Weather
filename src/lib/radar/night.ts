/** Last night as a film (Night Shift, upgrade 12.4): which hours, and what the radar held. Pure. */
const HOUR = 3_600_000;
const hourIn = (t: number, tz: string) =>
  +new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour: "numeric",
    hourCycle: "h23",
  }).format(t);

/** The newest night that is over, 10 PM to 7 AM Eastern, `back` nights before it. A moment every half hour. */
export function nightOf(now: number, back = 0) {
  // Seven in the morning Eastern is 11 or 12 UTC.
  const day = new Date(now - 25 * 60_000);
  for (let d = 0; d < 3; d++)
    for (const h of [12, 11]) {
      const end = Date.UTC(
        day.getUTCFullYear(),
        day.getUTCMonth(),
        day.getUTCDate() - d,
        h,
      );
      if (end <= day.getTime() && hourIn(end, "America/New_York") === 7) {
        const stop = end - back * 24 * HOUR;
        // A clock change in between moves it an hour: seven stays seven.
        const last = stop + (7 - hourIn(stop, "America/New_York")) * HOUR;
        return Array.from(
          { length: 19 },
          (_, i) => last - (18 - i) * (HOUR / 2),
        );
      }
    }
  return [];
}

/** The loop's worker sends two bytes a pixel (the step, then whether there is one): just the steps. */
export function stepsOf(f: { w: number; h: number; px: ArrayLike<number> }) {
  if (f.px.length !== f.w * f.h * 2)
    throw new Error("two bytes a pixel expected");
  const px = new Uint8Array(f.w * f.h);
  for (let i = 0; i < px.length; i++) px[i] = f.px[i * 2];
  return { w: f.w, h: f.h, px };
}

/** Steps of the mosaic's scale: index 1 is -32 dBZ, two to a dBZ. */
export const stepOf = (dbz: number) => Math.round((dbz + 32.5) * 2);
export type Spot = { name: string; x: number; y: number };
/** How many moments each city had rain or snow overhead, and which had it in each one. */
export function overCities(
  frames: { w: number; h: number; px: ArrayLike<number> }[],
  spots: Spot[],
  least = stepOf(20),
) {
  const hours = new Map<string, number>();
  const each = frames.map((f) =>
    spots
      .map((s) => {
        const cx = Math.round(s.x * f.w);
        const cy = Math.round(s.y * f.h);
        let most = 0;
        for (let y = -1; y <= 1; y++)
          for (let x = -1; x <= 1; x++)
            most = Math.max(most, f.px[(cy + y) * f.w + cx + x] ?? 0);
        return { name: s.name, v: most };
      })
      .filter((s) => s.v >= least)
      .sort((a, b) => b.v - a.v)
      .map((s) => {
        hours.set(s.name, (hours.get(s.name) ?? 0) + 1);
        return s.name;
      }),
  );
  const longest = [...hours].sort((a, b) => b[1] - a[1])[0] ?? null;
  return {
    each,
    longest: longest && { name: longest[0], share: longest[1] / frames.length },
    any: hours.size,
  };
}

/** The strongest cells of a picture, as shares across and down: where a night flash is drawn. */
export function strong(
  f: { w: number; h: number; px: ArrayLike<number> },
  least = stepOf(44),
  most = 40,
) {
  const B = 8;
  const out: { x: number; y: number; v: number }[] = [];
  for (let y = 0; y < f.h; y += B)
    for (let x = 0; x < f.w; x += B) {
      let v = 0;
      let k = 0;
      for (let j = 0; j < B; j += 2)
        for (let i = 0; i < B; i += 2) {
          const p = f.px[(y + j) * f.w + x + i] ?? 0;
          if (p > v) {
            v = p;
            k = (y + j) * f.w + x + i;
          }
        }
      if (v >= least)
        out.push({
          x: ((k % f.w) + 0.5) / f.w,
          y: (Math.floor(k / f.w) + 0.5) / f.h,
          v,
        });
    }
  return out.sort((a, b) => b.v - a.v).slice(0, most);
}
/** The middle of all the rain in a picture, or null on a dry one. */
export function middle(f: { w: number; h: number; px: ArrayLike<number> }) {
  let [sx, sy, sw] = [0, 0, 0];
  for (let y = 0; y < f.h; y += 4)
    for (let x = 0; x < f.w; x += 4) {
      const v = Math.max(0, (f.px[y * f.w + x] ?? 0) - stepOf(20));
      sx += v * x;
      sy += v * y;
      sw += v;
    }
  return sw > 4000 ? { x: sx / sw / f.w, y: sy / sw / f.h } : null;
}
