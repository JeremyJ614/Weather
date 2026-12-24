import { xOf, yOf } from "@/lib/radar/glide";

/** Where the studio's map is looked at from (9.1). Distances are shares of the web map, 0 to 1. */
export type Cam = {
  /** The spot in the middle of the picture. */
  x: number;
  y: number;
  /** How much of the map the picture is wide, seen from straight above. */
  span: number;
  /** Degrees: 0 looks straight down. */
  tilt: number;
  turn: number;
  /** Where that spot sits instead of the middle, in shares of the picture's width. */
  ox?: number;
  oy?: number;
};
/** West, north, east, south on the web map, 0 to 1. */
export type Box = [number, number, number, number];

/** How far the eye is, in picture widths. */
export const EYE = 1.75;
const RAD = Math.PI / 180;

export const spot = (lon: number, lat: number): [number, number] => [
  xOf(lon),
  yOf(lat),
];
/** Miles across a picture `span` wide at a latitude. */
export const milesAcross = (span: number, y: number) =>
  (span * 24901) / Math.cosh(Math.PI * (1 - 2 * y));
export const spanOf = (miles: number, lat: number) =>
  miles / (24901 * Math.cos(lat * RAD));

/** What the shader is given: the turn and tilt, worked out once a frame. */
export function lens(c: Cam) {
  const [a, b] = [c.turn * RAD, c.tilt * RAD];
  return [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)] as const;
}

/** The place under a spot in the picture: `project` the other way around. */
export function unproject(
  c: Cam,
  X: number,
  Y: number,
  w: number,
  h: number,
): [number, number] {
  const [ca, sa, cb, sb] = lens(c);
  const a = X / w - 0.5 - (c.ox ?? 0);
  const b = (c.oy ?? 0) - (Y - h / 2) / w;
  const ry = (b * EYE) / Math.max(0.05, cb * EYE - b * sb);
  const rx = (a * (EYE + ry * sb)) / EYE;
  return [
    c.x + (rx * ca + ry * sa) * c.span,
    c.y - (ry * ca - rx * sa) * c.span,
  ];
}

/**
 * A place's spot in the picture: pixels across and down, and how near it is (1 where the picture
 * looks). The same sums the map is drawn with, so words sit exactly on their towns.
 */
export function project(
  c: Cam,
  x: number,
  y: number,
  w: number,
  h: number,
): [number, number, number] {
  const [ca, sa, cb, sb] = lens(c);
  const px = (x - c.x) / c.span;
  const py = (c.y - y) / c.span;
  const rx = px * ca - py * sa;
  const ry = px * sa + py * ca;
  const near = EYE / (EYE + ry * sb);
  return [
    w * (0.5 + (c.ox ?? 0) + rx * near),
    h * 0.5 + w * ((c.oy ?? 0) - ry * cb * near),
    near,
  ];
}

/** The part of the map a camera sees, a little generous when it leans. */
export function sees(c: Cam, aspect: number, spare = 0.04): Box {
  const lean = 1 + Math.sin(c.tilt * RAD) * 0.9;
  const w = c.span * (0.5 + spare) * lean;
  const h = (c.span * (0.5 + spare) * lean) / aspect;
  const x = c.x - (c.ox ?? 0) * c.span;
  const y = c.y - (c.oy ?? 0) * c.span;
  return [x - w, y - h, x + w, y + h];
}

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** Between two cameras. Distance goes by feel, so a dive in is steady instead of rushed. */
export function between(a: Cam, b: Cam, k: number): Cam {
  const span = a.span * Math.pow(b.span / a.span, k);
  // The middle moves with the zoom, so the target grows in place instead of sliding in.
  const far = a.span - b.span;
  const m = Math.abs(far) < b.span * 0.05 ? k : (a.span - span) / far;
  return {
    x: mix(a.x, b.x, m),
    y: mix(a.y, b.y, m),
    span,
    tilt: mix(a.tilt, b.tilt, k),
    turn: mix(a.turn, b.turn, k),
    ox: mix(a.ox ?? 0, b.ox ?? 0, k),
    oy: mix(a.oy ?? 0, b.oy ?? 0, k),
  };
}

/** A camera that has all of a box in the clear part of the picture. `clear`: its edges, in pixels. */
export function frame(
  box: Box,
  w: number,
  h: number,
  clear: { left: number; top: number; right: number; bottom: number },
  tilt = 0,
): Cam {
  const cw = w - clear.left - clear.right;
  const ch = h - clear.top - clear.bottom;
  const span = Math.max(
    ((box[2] - box[0]) * w) / cw,
    ((box[3] - box[1]) * w) / ch,
  );
  return {
    x: (box[0] + box[2]) / 2,
    y: (box[1] + box[3]) / 2,
    span,
    tilt,
    turn: 0,
    ox: (clear.left + cw / 2) / w - 0.5,
    oy: (clear.top + ch / 2 - h / 2) / w,
  };
}
