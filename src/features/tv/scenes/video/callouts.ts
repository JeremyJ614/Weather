import type { HudCtx } from "./clip";

export type Rect = [number, number, number, number];
export type Place = { n: string; lat: number; lon: number };

/**
 * The cities to label, biggest first, each with the spot for its pill (above or below its dot,
 * to the right or left) that is on the picture and clear of the title, the chip, the legend and
 * every pill already placed.
 */
export function pickCallouts(
  h: HudCtx,
  cities: Place[],
  project: (l: [number, number]) => { x: number; y: number },
  /** The text a pill has to fit (the biggest it will show); the name by default. */
  label: ((c: Place) => string) | undefined,
  taken: Rect[],
  /** How many pills at most (nine for a long list of cities, seven otherwise). */
  most?: number,
) {
  const { g, u, w } = h;
  const out: { ci: number; box: Rect }[] = [];
  const max = most ?? (cities.length > 20 ? 9 : 7);
  g.save();
  g.font = `700 ${15 * u}px ${h.font.mono}`;
  g.letterSpacing = `${1.6 * u}px`;
  const boxes = [...taken];
  const dots: { x: number; y: number }[] = [];
  for (let ci = 0; ci < cities.length && out.length < max; ci++) {
    const c = cities[ci];
    const s = project([c.lon, c.lat]);
    // One label per cluster: a suburb never stands next to its big city.
    if (dots.some((d) => Math.hypot(d.x - s.x, d.y - s.y) < 150 * u)) continue;
    const pw = Math.max(
      g.measureText(label ? label(c) : c.n.toUpperCase()).width + 26 * u,
      118 * u,
    );
    const ph = 84 * u;
    const spots: Rect[] = [
      [s.x + 8 * u, s.y - ph - 8 * u, s.x + 8 * u + pw, s.y - 8 * u],
      [s.x + 8 * u, s.y + 8 * u, s.x + 8 * u + pw, s.y + 8 * u + ph],
      [s.x - 8 * u - pw, s.y - ph - 8 * u, s.x - 8 * u, s.y - 8 * u],
      [s.x - 8 * u - pw, s.y + 8 * u, s.x - 8 * u, s.y + 8 * u + ph],
    ];
    const box = spots.find(
      (r) =>
        r[0] > 6 &&
        r[2] < w - 6 &&
        r[1] > 6 &&
        r[3] < h.h - 6 &&
        !boxes.some(
          (b) => r[0] < b[2] && r[2] > b[0] && r[1] < b[3] && r[3] > b[1],
        ),
    );
    if (!box) continue;
    boxes.push(box);
    dots.push(s);
    out.push({ ci, box });
  }
  g.restore();
  return out;
}
