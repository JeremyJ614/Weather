/**
 * A camera over the globe, in the picture's own pixels. It is the same camera the map draws with
 * (MapLibre: 1.5 picture heights from the point it looks at), worked out here so a clip can frame
 * the globe in a picture of any shape, light its edge and lay things flat on its ground.
 */
export type Pose = {
  lat: number;
  lon: number;
  /** The globe's radius. */
  r: number;
  pitch: number;
  bearing: number;
  /** Where the point it looks at sits in the picture. */
  x: number;
  y: number;
};
export type Spot = { x: number; y: number; front: boolean };
type V = [number, number, number];

const RAD = Math.PI / 180;
const FAR = 1.5;
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sum = (a: V, p: number, b: V, q: number, c?: V, r = 0): V => [
  a[0] * p + b[0] * q + (c ? c[0] * r : 0),
  a[1] * p + b[1] * q + (c ? c[1] * r : 0),
  a[2] * p + b[2] * q + (c ? c[2] * r : 0),
];
export const onGlobe = (lat: number, lon: number): V => {
  const c = Math.cos(lat * RAD);
  return [
    c * Math.cos(lon * RAD),
    c * Math.sin(lon * RAD),
    Math.sin(lat * RAD),
  ];
};
/** Which way east and north lie at a place. */
export const compass = (lat: number, lon: number): [V, V] => {
  const [sa, ca, so, co] = [
    Math.sin(lat * RAD),
    Math.cos(lat * RAD),
    Math.sin(lon * RAD),
    Math.cos(lon * RAD),
  ];
  return [
    [-so, co, 0],
    [-sa * co, -sa * so, ca],
  ];
};

export function camera(p: Pose, height: number) {
  const d = FAR * height;
  const up = onGlobe(p.lat, p.lon);
  const [e, n] = compass(p.lat, p.lon);
  const [sb, cb] = [Math.sin(p.bearing * RAD), Math.cos(p.bearing * RAD)];
  const [sp, cp] = [Math.sin(p.pitch * RAD), Math.cos(p.pitch * RAD)];
  const ahead = sum(n, cb, e, sb);
  const right = sum(e, cb, n, -sb);
  const back = sum(up, cp, ahead, -sp);
  const top = sum(ahead, cp, up, sp);
  const eye = sum(up, p.r, back, d);
  /** `v` is a place on a globe of radius 1. */
  const put = (v: V): Spot => {
    const q = sum(v, p.r, eye, -1);
    const depth = -dot(q, back);
    return {
      x: p.x + (d * dot(q, right)) / depth,
      y: p.y - (d * dot(q, top)) / depth,
      front: dot(v, eye) > p.r,
    };
  };
  const far = Math.hypot(...eye);
  const axis = sum(eye, 1 / far, eye, 0);
  const cosA = p.r / far;
  const sinA = Math.sqrt(1 - cosA * cosA);
  const side = sum(right, 1, axis, -dot(right, axis));
  const sl = Math.hypot(...side);
  const s1 = sum(side, 1 / sl, side, 0);
  const s2: V = [
    axis[1] * s1[2] - axis[2] * s1[1],
    axis[2] * s1[0] - axis[0] * s1[2],
    axis[0] * s1[1] - axis[1] * s1[0],
  ];
  return {
    put,
    at: (lat: number, lon: number) => put(onGlobe(lat, lon)),
    /** The edge of the globe as the camera sees it. */
    edge: (steps = 120) =>
      Array.from({ length: steps }, (_, i) => {
        const a = (i / steps) * Math.PI * 2;
        return put(
          sum(axis, cosA, s1, sinA * Math.cos(a), s2, sinA * Math.sin(a)),
        );
      }),
  };
}

const bounds = (pts: { x: number; y: number }[]) => ({
  x0: Math.min(...pts.map((q) => q.x)),
  x1: Math.max(...pts.map((q) => q.x)),
  y0: Math.min(...pts.map((q) => q.y)),
  y1: Math.max(...pts.map((q) => q.y)),
});

/** The largest radius for which `ok` still holds. */
function largest(ok: (r: number) => boolean, height: number) {
  let lo = height * 0.02;
  let hi = height * 6;
  for (let i = 0; i < 34; i++) {
    const m = Math.sqrt(lo * hi);
    if (ok(m)) lo = m;
    else hi = m;
  }
  return lo;
}

export type Room = { x0: number; x1: number; y0: number; y1: number };

/** The whole globe in a space of the picture. */
export function whole(
  look: Pick<Pose, "lat" | "lon" | "pitch" | "bearing">,
  room: Room,
  height: number,
): Pose {
  const pose = { ...look, r: 1, x: 0, y: 0 };
  const box = (r: number) => bounds(camera({ ...pose, r }, height).edge(48));
  const r = largest((q) => {
    const b = box(q);
    return b.x1 - b.x0 < room.x1 - room.x0 && b.y1 - b.y0 < room.y1 - room.y0;
  }, height);
  const b = box(r);
  return {
    ...pose,
    r,
    x: (room.x0 + room.x1 - b.x0 - b.x1) / 2,
    y: (room.y0 + room.y1 - b.y0 - b.y1) / 2,
  };
}

/**
 * As close as a space of the picture allows with the globe's edge along its top, the southern
 * places at its bottom and every place inside its sides.
 */
export function close(
  look: Pick<Pose, "lat" | "lon" | "pitch" | "bearing">,
  places: [number, number][],
  room: Room,
  height: number,
): Pose {
  const pose = { ...look, r: 1, x: 0, y: 0 };
  const box = (r: number) => {
    const c = camera({ ...pose, r }, height);
    const b = bounds(places.map(([lat, lon]) => c.at(lat, lon)));
    return { ...b, top: bounds(c.edge(48)).y0 };
  };
  const r = largest((q) => {
    const b = box(q);
    return b.x1 - b.x0 < room.x1 - room.x0 && b.y1 - b.top < room.y1 - room.y0;
  }, height);
  const b = box(r);
  return {
    ...pose,
    r,
    x: (room.x0 + room.x1 - b.x0 - b.x1) / 2,
    y: room.y1 - b.y1,
  };
}

/** From one pose to the next. */
export function between(a: Pose, b: Pose, k: number): Pose {
  const m = (p: number, q: number) => p + (q - p) * k;
  return {
    lat: m(a.lat, b.lat),
    lon: m(a.lon, b.lon),
    r: Math.exp(m(Math.log(a.r), Math.log(b.r))),
    pitch: m(a.pitch, b.pitch),
    bearing: m(a.bearing, b.bearing),
    x: m(a.x, b.x),
    y: m(a.y, b.y),
  };
}

type GlobeMap = {
  jumpTo: (o: object) => void;
  project: (l: [number, number]) => { x: number; y: number };
};
const NONE = { top: 0, bottom: 0, left: 0, right: 0 };
/** How this map sizes its globe: the radius at zoom 0, and how it grows toward the poles. */
export function measure(m: GlobeMap, height: number) {
  const d = FAR * height;
  const at = (lat: number) => {
    m.jumpTo({
      center: [-96, lat],
      zoom: 2,
      pitch: 0,
      bearing: 0,
      padding: NONE,
    });
    const a = m.project([-96, lat]);
    const b = m.project([-96, lat - 10]);
    const s = Math.hypot(a.x - b.x, a.y - b.y);
    return (
      (s * d) / (d * Math.sin(10 * RAD) - s * (1 - Math.cos(10 * RAD))) / 4
    );
  };
  const [a, b] = [at(30), at(60)];
  const e = Math.log(b / a) / Math.log(Math.cos(30 * RAD) / Math.cos(60 * RAD));
  const grow = Number.isFinite(e) ? e : 1;
  const r0 = a * Math.cos(30 * RAD) ** grow;
  return { r0: Number.isFinite(r0) && r0 > 0 ? r0 : 81.5, grow };
}
export type Size = ReturnType<typeof measure>;

/** What to tell the map so that it draws a pose. */
export const aim = (p: Pose, s: Size, w: number, h: number) => ({
  center: [((p.lon + 540) % 360) - 180, p.lat] as [number, number],
  zoom: Math.log2((p.r * Math.cos(p.lat * RAD) ** s.grow) / s.r0),
  pitch: p.pitch,
  bearing: p.bearing,
  padding: {
    left: Math.max(0, 2 * p.x - w),
    right: Math.max(0, w - 2 * p.x),
    top: Math.max(0, 2 * p.y - h),
    bottom: Math.max(0, h - 2 * p.y),
  },
});
