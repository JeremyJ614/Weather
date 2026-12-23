import type { Cam } from "./camera";

/**
 * The owner's own zoom and angle on a chase film. The film's camera goes on doing what it does
 * (follows the car, comes in on a tornado, circles), only closer or wider, lower or higher, and
 * from another side. With `hold` the zoom and the angle stay put and it only follows.
 */
export type Aim = {
  /** Zoom levels closer (each is twice as close), degrees lower, degrees round to the right. */
  zoom: number;
  tilt: number;
  turn: number;
  /** The zoom and angle these are counted from when they stay put (the zoom as on a picture 1080 across). */
  hold: { zoom: number; tilt: number; turn: number } | null;
};

export const NO_AIM: Aim = { zoom: 0, tilt: 0, turn: 0, hold: null };
export const AIM_MOST = { zoom: 2.5, tilt: 60, turn: 180 } as const;
/** As far over as the map can lean. */
const FLAT = 75;

const within = (x: number, most: number) =>
  Math.min(most, Math.max(-most, Number.isFinite(x) ? x : 0));
/** Round to the right and back again: -180 to 180. */
export const around = (x: number) => ((((x + 180) % 360) + 360) % 360) - 180;

export const tidyAim = (a: Aim): Aim => ({
  zoom: within(a.zoom, AIM_MOST.zoom),
  tilt: within(a.tilt, AIM_MOST.tilt),
  turn: Math.abs(a.turn) > 180 ? around(a.turn) : a.turn,
  hold: a.hold,
});

/** As it travels in the page's address, like every other option ("" when nothing was changed). */
export function aimText(a: Aim): string {
  const t = tidyAim(a);
  const n = (x: number, d = 0) => String(+x.toFixed(d));
  const own = [n(t.zoom, 2), n(t.tilt), n(t.turn)];
  if (t.hold)
    own.push(
      n(t.hold.zoom, 2),
      n(t.hold.tilt),
      n(((t.hold.turn % 360) + 360) % 360),
    );
  const text = own.join(",").replace(/-0(?=,|$)/g, "0");
  return text === "0,0,0" ? "" : text;
}

export function parseAim(s: unknown): Aim {
  const v = String(s ?? "")
    .split(",")
    .map(Number);
  if ((v.length !== 3 && v.length !== 6) || !v.every(Number.isFinite))
    return NO_AIM;
  return tidyAim({
    zoom: v[0],
    tilt: v[1],
    turn: v[2],
    hold: v.length === 6 ? { zoom: v[3], tilt: v[4], turn: v[5] } : null,
  });
}

export const aimless = (a: Aim) => !a.zoom && !a.tilt && !a.turn && !a.hold;

/** What a camera's zoom counts as on a picture 1080 across (`side`: the short side of this one). */
export const plainZoom = (zoom: number, side: number) =>
  zoom - Math.log2(side / 1080);

/**
 * A camera with the owner's zoom and angle over it, `k` (0 to 1) of the way. Zooming is about the
 * car (`x`, `y` on the web map), so it keeps its place in the picture however close they go.
 */
export function aimed(
  c: Cam,
  a: Aim,
  k: number,
  car: { x: number; y: number },
  side = 1080,
): Cam {
  if (k <= 0 || aimless(a)) return c;
  const pitch = Math.min(FLAT, c.pitch);
  const from = a.hold
    ? { zoom: a.hold.zoom + Math.log2(side / 1080), tilt: a.hold.tilt }
    : { zoom: c.zoom, tilt: pitch };
  const zoom = Math.min(
    14.5,
    Math.max(3, c.zoom + (from.zoom + a.zoom - c.zoom) * k),
  );
  const near = 2 ** (c.zoom - zoom);
  const turned = a.hold ? around(a.hold.turn + a.turn - c.bearing) : a.turn;
  return {
    x: car.x + (c.x - car.x) * near,
    y: car.y + (c.y - car.y) * near,
    zoom,
    pitch: Math.min(
      FLAT,
      Math.max(0, pitch + (from.tilt + a.tilt - pitch) * k),
    ),
    bearing: c.bearing + turned * k,
  };
}
