import { PLUNGE_LEVELS } from "@/lib/thermal/style";
import type { Grid } from "../thermal";
import { POLE } from "./cold";
import { alpha, type HudCtx } from "../video/clip";
import { mix, riseText, seeded, smooth } from "../video/wow";
import {
  compass,
  onGlobe,
  type camera,
  type Pose,
  type Room,
  type Spot,
} from "./globe";

/** Everything the Polar Plunge draws over its map. A function of the clip's clock alone. */
type Camera = ReturnType<typeof camera>;
type Town = {
  name: string;
  lat: number;
  lon: number;
  hi: number[];
  low: number;
  lowDay: number;
};
export type Sheet = {
  grid: Grid;
  days: { t: number[]; u: number[]; v: number[] }[];
  day: { name: string; date: string }[];
  cities: Town[];
  city: Town;
  drops: ({ name: string; by: number } | null)[];
  core: { lat: number; lon: number }[];
  ramp: number[][];
  warm: number[];
  stream: string;
  vortex: string;
  run: string;
};
export type Now = {
  t: number;
  f: number;
  i: number;
  j: number;
  k: number;
  end: number;
  sec: number;
  streams: boolean;
  tier: string;
  seats: Seat[];
  /** The air over the pole, seen from above. */
  pole?: HTMLCanvasElement;
};

const DARK = "3,6,14";
const css = (c: number[], a = 1) =>
  `rgba(${c.map((v) => Math.round(v)).join(",")},${a})`;

/** Where things go on a picture of any shape. */
export function room(w: number, h: number) {
  const u = Math.min(w, h) / 1080;
  const a = h / w;
  const tall = a > 1.6;
  const wide = a < 0.86;
  const square = !wide && a < 1.12;
  const x0 = (wide ? 56 : 44) * u;
  // Reels and Shorts lay their own buttons over the bottom of a tall picture, and a file carries
  // the site and the map credits along its bottom (taller, in these units, when it is wide).
  const y1 = tall ? h * 0.872 : h - (wide ? 90 : 42) * u;
  const dh = (wide ? 188 : square ? 276 : 296) * u;
  const dock = y1 - dh;
  const top = (wide ? 58 : tall ? 236 : square ? 176 : 214) * u;
  const map: Room = {
    x0: wide ? w * 0.22 : 60 * u,
    x1: w - (wide ? w * 0.12 : 60 * u),
    y0: top,
    y1: dock - (square ? 18 : 34) * u,
  };
  return {
    u,
    wide,
    x0,
    x1: w - x0,
    y1,
    dh,
    dock,
    map,
    /** The whole globe, before the camera comes down. */
    globe: { x0: 40 * u, x1: w - 40 * u, y0: top + 16 * u, y1: dock - 10 * u },
    pitch: wide ? 40 : tall ? 16 : square ? 38 : 32,
  };
}

/** Which cities get their numbers first, where two would run into each other. */
const FIRST = [
  "New York",
  "Chicago",
  "Denver",
  "Dallas",
  "Atlanta",
  "Seattle",
  "Los Angeles",
  "Minneapolis",
  "Miami",
  "Kansas City",
  "Phoenix",
  "Billings",
  "Boston",
  "Salt Lake City",
  "Houston",
  "Nashville",
  "Boise",
  "Fargo",
  "Detroit",
  "Washington",
];

/** Words with a dark edge of their own, so they read over ice, sea or a bright front. */
function say(
  h: HudCtx,
  text: string,
  x: number,
  y: number,
  size: number,
  color: string,
  o: {
    align?: CanvasTextAlign;
    face?: "display" | "body";
    weight?: number;
    max?: number;
    edge?: number;
  } = {},
) {
  const { g, u } = h;
  const fam = h.font[o.face ?? "body"];
  const weight = o.weight ?? (o.face === "display" ? 800 : 700);
  let px = size * u;
  g.font = `${weight} ${px}px ${fam}`;
  if (o.max) {
    const w = g.measureText(text).width;
    if (w > o.max) {
      px *= o.max / w;
      g.font = `${weight} ${px}px ${fam}`;
    }
  }
  g.textAlign = o.align ?? "left";
  g.textBaseline = "alphabetic";
  g.lineJoin = "round";
  g.strokeStyle = `rgba(${DARK},${o.edge ?? 0.62})`;
  g.lineWidth = Math.max(3 * u, px * 0.15);
  g.strokeText(text, x, y);
  g.fillStyle = color;
  g.fillText(text, x, y);
  return g.measureText(text).width;
}

const h32 = (a: number, b: number) => {
  let x = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b, 0xc2b2ae35);
  x ^= x >>> 15;
  x = Math.imul(x, 0x2c1b3c6d);
  x ^= x >>> 12;
  return (x >>> 0) / 4294967296;
};

const outline = (pts: Spot[]) => {
  const p = new Path2D();
  pts.forEach((q, n) => (n ? p.lineTo(q.x, q.y) : p.moveTo(q.x, q.y)));
  p.closePath();
  return p;
};

/** Space with its stars, the globe's glow, and the light falling off toward its edge. */
function space(h: HudCtx, c: Camera, ice: string, tier: string) {
  const { g, w, u } = h;
  const ring = c.edge(tier === "low" ? 72 : 144);
  const globe = outline(ring);
  const out = new Path2D();
  out.rect(0, 0, w, h.h);
  out.addPath(globe);
  const top = Math.min(...ring.map((q) => q.y));
  const bot = Math.max(...ring.map((q) => q.y));
  const left = Math.min(...ring.map((q) => q.x));
  const right = Math.max(...ring.map((q) => q.x));
  // The edge is an ellipse: light is laid on in circles stretched to it.
  const round = (paint: () => void) => {
    g.save();
    g.translate((left + right) / 2, (top + bot) / 2);
    g.scale((right - left) / 2, (bot - top) / 2);
    paint();
    g.restore();
  };

  g.save();
  g.clip(out, "evenodd");
  const sky = g.createLinearGradient(0, 0, 0, h.h);
  sky.addColorStop(0, "#04060d");
  sky.addColorStop(1, "#060b18");
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h.h);
  const r = seeded(7);
  g.fillStyle = "#ffffff";
  for (let q = 0; q < 170; q++) {
    const [x, y, s, f] = [r() * w, r() * h.h, r(), r() * 6.28];
    g.globalAlpha =
      (0.16 + 0.6 * s * s) * (0.75 + 0.25 * Math.sin(h.sec * 1.7 + f));
    g.beginPath();
    g.arc(x, y, (0.7 + 1.5 * s * s) * u, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
  const far = 1 + (210 * u) / ((right - left) / 2);
  round(() => {
    const air = g.createRadialGradient(0, 0, 1, 0, 0, far);
    for (const [k, a] of [
      [0, 0.62],
      [0.05, 0.36],
      [0.16, 0.2],
      [0.36, 0.09],
      [0.66, 0.025],
      [1, 0],
    ])
      air.addColorStop(k, alpha(ice, a));
    g.fillStyle = air;
    g.beginPath();
    g.arc(0, 0, far, 0, Math.PI * 2);
    g.fill();
  });
  g.restore();

  g.save();
  g.clip(globe);
  round(() => {
    const fall = g.createRadialGradient(-0.08, 0.22, 0.55, 0, 0, 1.01);
    fall.addColorStop(0, `rgba(${DARK},0)`);
    fall.addColorStop(0.62, `rgba(${DARK},0.16)`);
    fall.addColorStop(1, `rgba(${DARK},0.62)`);
    g.fillStyle = fall;
    g.fillRect(-1.05, -1.05, 2.1, 2.1);
    const haze = g.createRadialGradient(0, 0, 0.93, 0, 0, 1);
    haze.addColorStop(0, alpha(ice, 0));
    haze.addColorStop(1, alpha(ice, 0.34));
    g.fillStyle = haze;
    g.fillRect(-1.05, -1.05, 2.1, 2.1);
  });
  const lit = g.createLinearGradient(left, top, right, bot);
  lit.addColorStop(0, alpha(ice, 0.95));
  lit.addColorStop(0.45, alpha(ice, 0.35));
  lit.addColorStop(0.8, alpha(ice, 0));
  g.strokeStyle = lit;
  g.lineWidth = 5 * u;
  g.stroke(globe);
  g.restore();
}

/** The map stops at 85°N: the air over the pole, drawn from above and laid flat on the globe. */
function cap(h: HudCtx, c: Camera, n: Now) {
  const p = n.pole;
  if (!p?.width) return;
  const [e, o, s, q] = [0, 180, 90, -90].map((lon) => c.at(90 - POLE, lon));
  if (![e, o, s, q].every((z) => z.front)) return;
  const { g } = h;
  const r = p.width;
  g.save();
  g.transform(
    (e.x - o.x) / r,
    (e.y - o.y) / r,
    (s.x - q.x) / r,
    (s.y - q.y) / r,
    (e.x + o.x + s.x + q.x) / 4,
    (e.y + o.y + s.y + q.y) / 4,
  );
  g.drawImage(p, -r / 2, -r / 2);
  g.restore();
}

/** Streamlines: degrees per m/s per second of video, each line's life and trail. */
const FLOW = 0.45;
const LIFE = 2;
const DT = 1 / 30;
const TRAIL = 21;
const BINS = 6;
function wind(h: HudCtx, c: Camera, s: Sheet, n: Now) {
  const { g, w, u } = h;
  const count = n.tier === "low" ? 240 : n.tier === "mid" ? 480 : 820;
  const p = s.grid;
  const [a, b] = [s.days[n.i], s.days[n.j]];
  // One look-up for all three fields: this runs tens of thousands of times a frame.
  const got = { t: 0, u: 0, v: 0 };
  const read = (lat: number, lon: number) => {
    const fy = (lat - p.lat0) / p.dlat;
    const fx = ((lon - p.lon0) / p.dlon + p.nx * 2) % p.nx;
    const y = Math.max(0, Math.min(p.ny - 2, Math.floor(fy)));
    const x = Math.floor(fx);
    const x1 = (x + 1) % p.nx;
    const [ty, tx] = [fy - y, fx - x];
    const [o, q] = [y * p.nx, (y + 1) * p.nx];
    const w00 = (1 - ty) * (1 - tx);
    const w01 = (1 - ty) * tx;
    const w10 = ty * (1 - tx);
    const w11 = ty * tx;
    const one = (d: number[]) =>
      d[o + x] * w00 + d[o + x1] * w01 + d[q + x] * w10 + d[q + x1] * w11;
    got.t = one(a.t) * (1 - n.k) + one(b.t) * n.k;
    got.u = one(a.u) * (1 - n.k) + one(b.u) * n.k;
    got.v = one(a.v) * (1 - n.k) + one(b.v) * n.k;
  };
  const paths = Array.from({ length: BINS }, () => new Path2D());
  const lats = new Float32Array(TRAIL);
  const lons = new Float32Array(TRAIL);
  for (let q = 0; q < count; q++) {
    // Each streak is born, flows and fades on its own clock: any second draws the same.
    const tt = n.sec + h32(q, 3) * LIFE;
    const gen = Math.floor(tt / LIFE);
    const age = tt - gen * LIFE;
    let lat = 0;
    let lon = 0;
    let ok = false;
    for (let z = 0; z < 5 && !ok; z++) {
      lat = (Math.asin(mix(0.42, 0.992, h32(q * 7 + z, gen))) * 180) / Math.PI;
      lon = -186 + h32(q * 13 + z, gen + 911) * 180;
      read(lat, lon);
      ok = got.t < -2;
    }
    if (!ok) continue;
    const life = Math.min(1, age / 0.3, (LIFE - age) / 0.45);
    if (life <= 0.04) continue;
    const steps = Math.floor(age / DT);
    let m = 0;
    for (let z = 0; z <= steps; z++) {
      lats[m % TRAIL] = lat;
      lons[m % TRAIL] = lon;
      m++;
      read(lat, lon);
      if (!Number.isFinite(got.u + got.v)) break;
      lat += got.v * FLOW * DT;
      lon +=
        (got.u * FLOW * DT) / Math.max(0.2, Math.cos((lat * Math.PI) / 180));
      if (lat > 84.5 || lat < 15) break;
    }
    const seen = Math.min(m, TRAIL);
    let last: Spot | null = null;
    for (let r = 0; r < seen; r++) {
      const z = (m - seen + r) % TRAIL;
      const now = c.at(lats[z], lons[z]);
      // Brighter toward its head.
      if (last && now.front && last.front && now.x > -20 && now.x < w + 20) {
        const k = life * (r / seen) ** 1.3;
        const bin = paths[Math.min(BINS - 1, Math.floor(k * BINS))];
        bin.moveTo(last.x, last.y);
        bin.lineTo(now.x, now.y);
      }
      last = now;
    }
  }
  g.save();
  g.lineCap = "round";
  g.strokeStyle = s.stream;
  paths.forEach((q, z) => {
    g.globalAlpha = (0.85 * (z + 0.6)) / BINS;
    g.lineWidth = (1.3 + (1.3 * z) / BINS) * u;
    g.stroke(q);
  });
  g.restore();
}

/** The polar vortex, turning counterclockwise and lying on the globe. */
function whirl(h: HudCtx, c: Camera, s: Sheet, n: Now, pose: Pose) {
  const { g, u } = h;
  const [a, b] = [s.core[n.i], s.core[n.j]];
  const lat = mix(a.lat, b.lat, n.k);
  const lon = mix(a.lon, b.lon, n.k);
  const up = onGlobe(lat, lon);
  const [e, nn] = compass(lat, lon);
  const mid = c.put(up);
  if (!mid.front) return;
  const reach = 0.2;
  const spot = (ang: number, far: number) => {
    const [ca, sa, cr, sr] = [
      Math.cos(ang),
      Math.sin(ang),
      Math.cos(far),
      Math.sin(far),
    ];
    return c.put([
      up[0] * cr + (e[0] * ca + nn[0] * sa) * sr,
      up[1] * cr + (e[1] * ca + nn[1] * sa) * sr,
      up[2] * cr + (e[2] * ca + nn[2] * sa) * sr,
    ]);
  };
  g.save();
  g.globalCompositeOperation = "lighter";
  g.lineCap = "round";
  const px = pose.r * reach;
  for (let arm = 0; arm < 3; arm++) {
    // Three lengths of each arm, so it thins out toward its end.
    for (let part = 0; part < 4; part++) {
      const p = new Path2D();
      let on = false;
      for (let z = part * 9; z <= (part + 1) * 9; z++) {
        const t = z / 36;
        const q = spot(
          n.sec * 1.15 + (arm * Math.PI * 2) / 3 - t * Math.PI * 2.1,
          reach * (0.12 + t * 0.88),
        );
        if (q.front) {
          if (on) p.lineTo(q.x, q.y);
          else p.moveTo(q.x, q.y);
        }
        on = q.front;
      }
      const k = 1 - part * 0.24;
      for (const [wide, al] of [
        [0.15, 0.1],
        [0.06, 0.2],
        [0.018, 0.55],
      ]) {
        g.lineWidth = px * wide * (1 - part * 0.16);
        g.strokeStyle = alpha(wide < 0.03 ? "#ffffff" : s.vortex, al * k);
        g.stroke(p);
      }
    }
  }
  // Its eye lies on the ground too: flatter, then gone, as it nears the globe's edge.
  const [side, ahead] = [spot(0, 0.05), spot(Math.PI / 2, 0.05)];
  const flat = Math.min(
    1,
    Math.hypot(ahead.x - mid.x, ahead.y - mid.y) /
      Math.max(1, Math.hypot(side.x - mid.x, side.y - mid.y)),
  );
  const eye = g.createRadialGradient(0, 0, 0, 0, 0, px * 0.3);
  const glow = smooth(flat / 0.5);
  eye.addColorStop(0, alpha("#ffffff", 0.75 * glow));
  eye.addColorStop(0.3, alpha(s.vortex, 0.4 * glow));
  eye.addColorStop(1, alpha(s.vortex, 0));
  g.fillStyle = eye;
  g.translate(mid.x, mid.y);
  g.scale(1, Math.max(0.05, flat));
  g.beginPath();
  g.arc(0, 0, px * 0.3, 0, Math.PI * 2);
  g.fill();
  g.restore();
  const under = spot(-Math.PI / 2, reach * 1.12);
  if (under.front && under.y > 200 * u)
    say(h, "Polar vortex", under.x, under.y + 20 * u, 27, "#ffffff", {
      align: "center",
    });
}

const toneOf = (s: Sheet, f: number) =>
  f <= 0
    ? s.ramp[1]
    : f <= 15
      ? s.ramp[2].map((v) => mix(v, 255, 0.25))
      : f <= 32
        ? s.ramp[4]
        : f <= 45
          ? s.ramp[5]
          : f <= 58
            ? [255, 255, 255]
            : [255, 255, 255].map((v, z) =>
                mix(v, s.warm[z], smooth((f - 56) / 14)),
              );

/** A city's place on the picture and the second its number comes up (it stays from then on). */
export type Seat = { town: Town; from: number };

/**
 * Who gets a number. Every city is followed along the camera's whole path, most wanted first, and
 * comes up once it has room for good: numbers never crowd, blink or half show.
 */
export function seats(
  s: Sheet,
  path: { sec: number; cam: Camera }[],
  w: number,
  ht: number,
): Seat[] {
  const r = room(w, ht);
  const { u } = r;
  const order = [
    s.city,
    ...FIRST.map((q) => s.cities.find((x) => x.name === q)),
    ...s.cities,
  ].filter((q, z, all): q is Town => !!q && all.indexOf(q) === z);
  const taken: { town: Town; from: number; at: Spot[] }[] = [];
  for (const town of order) {
    const at = path.map((p) => p.cam.at(town.lat, town.lon));
    let z = path.length;
    while (z > 0) {
      const p = at[z - 1];
      const clear =
        p.front &&
        p.x > 62 * u &&
        p.x < w - 62 * u &&
        p.y > (r.wide ? 80 : 250) * u &&
        p.y < r.dock - 46 * u &&
        taken.every(
          (q) =>
            Math.hypot(
              (p.x - q.at[z - 1].x) / (126 * u),
              (p.y - q.at[z - 1].y) / (88 * u),
            ) > 1,
        );
      if (!clear) break;
      z--;
    }
    // One that would only fit for the last moments stays off.
    if (z < path.length * 0.55) taken.push({ town, from: path[z].sec, at });
  }
  return taken.map(({ town, from }) => ({ town, from }));
}

/** Every city's own number, where the city is. The ones a front is crossing swell and say by how much. */
function towns(h: HudCtx, c: Camera, s: Sheet, n: Now) {
  const { g, u } = h;
  const flip = smooth(n.end * 3.4);
  const spots = n.seats
    .filter((q) => n.t >= q.from)
    .map(({ town: t }) => ({ t, ...c.at(t.lat, t.lon) }));
  // The most wanted last, so it lies on top.
  for (const { town: t, from } of [...n.seats].reverse()) {
    const a = smooth((n.t - Math.max(1.3, from)) / 0.5);
    const p = c.at(t.lat, t.lon);
    if (a <= 0.02 || !p.front) continue;
    const own = t === s.city;
    const by = t.hi[n.j] - t.hi[n.i];
    const hit =
      by <= -8 && n.end <= 0
        ? Math.sin(Math.PI * n.k) * Math.min(1, -by / 18)
        : 0;
    const late = flip > 0.5;
    const hi = Math.round(late ? t.low : mix(t.hi[n.i], t.hi[n.j], n.k));
    const size = (own ? 62 : 52) * (1 + 0.34 * hit);
    const tone = toneOf(s, hi);
    g.save();
    g.globalAlpha = a;
    g.translate(p.x, p.y + (1 - a) * 14 * u);
    if (flip > 0 && flip < 1) g.scale(1, Math.abs(Math.cos(Math.PI * flip)));
    if (hit > 0.05 || own) {
      const glow = g.createRadialGradient(0, -8 * u, 0, 0, -8 * u, 78 * u);
      glow.addColorStop(0, css(tone, 0.42 * Math.max(hit, own ? 0.55 : 0)));
      glow.addColorStop(1, css(tone, 0));
      g.fillStyle = glow;
      g.fillRect(-80 * u, -88 * u, 160 * u, 160 * u);
    }
    say(
      h,
      `${hi}°`,
      5 * u,
      10 * u,
      size,
      css(tone.map((v) => mix(v, 255, 0.35))),
      { align: "center", face: "display", edge: 0.8 },
    );
    say(
      h,
      late ? s.day[t.lowDay].name.slice(0, 3) : t.name,
      0,
      36 * u,
      own ? 26 : 24,
      "#ffffff",
      { align: "center", weight: own ? 800 : 700, edge: 0.75 },
    );
    if (hit > 0.08) {
      // How far it falls, over the number or beside it: wherever no other city's words are.
      const spot = [
        [0, -48],
        [88, -6],
        [-92, -6],
      ].find(([x, y]) =>
        spots.every(
          (q) =>
            q.t === t ||
            Math.abs(q.x - p.x - x * u) > 106 * u ||
            Math.abs(q.y + 6 * u - p.y - (y - 10) * u) > 60 * u,
        ),
      );
      g.globalAlpha = a * Math.min(1, hit * 1.6);
      if (spot)
        say(
          h,
          `▼${Math.round(-by)}°`,
          spot[0] * u,
          (spot[1] - (spot[0] ? 0 : 10 * hit)) * u,
          30,
          css(s.ramp[5]),
          { align: "center", face: "display", edge: 0.8 },
        );
    }
    g.restore();
  }
}

/** Snow, a little heavier as the cold settles in. */
function snow(h: HudCtx, n: Now, days: number) {
  const { g, w, u } = h;
  const r = seeded(41);
  g.save();
  g.fillStyle = "#ffffff";
  for (let q = 0; q < (n.tier === "low" ? 36 : 84); q++) {
    const [x0, y0, sp, ph, near] = [
      r() * w,
      r() * h.h,
      34 + r() * 74,
      r() * 6.28,
      r(),
    ];
    const x = (x0 + Math.sin(h.sec * 0.7 + ph) * 22 * u + w) % w;
    const y = (y0 + h.sec * sp * u) % h.h;
    g.globalAlpha = (0.12 + 0.4 * near * near) * (0.45 + (0.55 * n.f) / days);
    g.beginPath();
    g.arc(x, y, (0.9 + 2.5 * near * near) * u, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

/** The day, and the hardest fall anywhere since the day before. */
function calendar(h: HudCtx, s: Sheet, n: Now) {
  const { g, w, u } = h;
  const r = room(w, h.h);
  const y = (r.wide ? 118 : 106) * u;
  const put = (k: number, big: string, line: string, extra?: string) => {
    if (k <= 0) return;
    g.save();
    g.globalAlpha = k;
    g.translate(0, (1 - k) * 18 * u);
    say(h, big, r.x1, y, 100, "#ffffff", { align: "right", face: "display" });
    say(h, line, r.x1, y + 40 * u, 26, "rgba(255,255,255,0.88)", {
      align: "right",
    });
    if (extra)
      say(h, extra, r.x1, y + (r.wide ? 78 : 84) * u, 28, css(s.ramp[5]), {
        align: "right",
      });
    g.restore();
  };
  const q = Math.min(s.day.length - 1, Math.round(n.f));
  const d = s.drops[q];
  // Each day slides in as its hour comes round; the last word is what the numbers now are.
  put(
    (q ? smooth((n.f - (q - 0.5)) / 0.2) : 1) * (1 - smooth(n.end * 5)),
    s.day[q].name.slice(0, 3).toUpperCase(),
    `${s.day[q].date} · Day ${q + 1} of ${s.day.length}`,
    d && d.by >= 8 ? `${d.name} ▼${d.by}° in a day` : undefined,
  );
  put(
    smooth((n.end - 0.18) * 5),
    "COLDEST",
    "Each city's coldest",
    "afternoon this week",
  );
}

/** What the colors are, on one slim bar. */
function scale(h: HudCtx, s: Sheet, x: number, y: number, w: number) {
  const { g, u } = h;
  const lv = [...PLUNGE_LEVELS].reverse();
  const cols = [...s.ramp].reverse();
  const bar = g.createLinearGradient(x, 0, x + w, 0);
  const at = (q: number) => x + (w * q) / (lv.length - 1);
  cols.forEach((c, q) => bar.addColorStop(q / (lv.length - 1), css(c)));
  g.save();
  g.fillStyle = bar;
  g.beginPath();
  g.roundRect(x, y, w, 12 * u, 6 * u);
  g.fill();
  g.restore();
  lv.forEach((v, q) =>
    say(h, q ? `${v}` : "0°C", at(q), y + 38 * u, 22, "rgba(255,255,255,0.9)", {
      align: q === 0 ? "left" : q === lv.length - 1 ? "right" : "center",
      edge: 0.5,
    }),
  );
}

/** One city's week along the bottom, which is also the clip's clock. */
function week(h: HudCtx, s: Sheet, n: Now, inK: number) {
  const { g, w, u } = h;
  const r = room(w, h.h);
  const c = s.city;
  const dim = g.createLinearGradient(0, r.dock - 90 * u, 0, r.dock + 90 * u);
  dim.addColorStop(0, `rgba(${DARK},0)`);
  dim.addColorStop(1, `rgba(${DARK},0.9)`);
  g.fillStyle = dim;
  g.fillRect(0, r.dock - 90 * u, w, h.h - r.dock + 90 * u);

  const hi = mix(c.hi[n.i], c.hi[n.j], n.k);
  const shown = Math.round(hi);
  const tone = toneOf(s, shown);
  const ice = css(s.ramp[5]);
  const out = inK * (1 - smooth(n.end * 4));
  const y0 = r.wide ? r.dock : r.dock + 66 * u;
  const yy = y0 + (r.wide ? 0 : 4) * u;
  const left = (r.wide ? 330 : 300) * u;

  // The legend: above the week, or beside it when the picture is wide.
  g.save();
  g.globalAlpha = inK;
  if (r.wide) {
    const lw = 400 * u;
    say(h, "Air about 5,000 ft up", r.x1 - lw, r.y1 - 76 * u, 23, "#ffffff");
    scale(h, s, r.x1 - lw, r.y1 - 56 * u, lw);
  } else {
    const q = say(h, "Air 5,000 ft up", r.x0, r.dock + 18 * u, 24, "#ffffff");
    scale(h, s, r.x0 + q + 24 * u, r.dock + 2 * u, r.x1 - r.x0 - q - 24 * u);
  }
  g.restore();

  if (out > 0.01) {
    g.save();
    g.globalAlpha = out;
    say(h, c.name, r.x0, yy + 34 * u, 31, "#ffffff", {
      weight: 800,
      max: left - 24 * u,
    });
    g.shadowColor = css(tone, 0.8);
    g.shadowBlur = 22 * u;
    say(h, `${shown}°`, r.x0 - 4 * u, yy + 146 * u, 132, "#ffffff", {
      face: "display",
      edge: 0.3,
    });
    g.shadowBlur = 0;
    const by = c.hi[0] - shown;
    say(
      h,
      by
        ? `${by > 0 ? "▼" : "▲"} ${Math.abs(by)}° since ${s.day[0].name.slice(0, 3)}`
        : "Afternoon high",
      r.x0,
      yy + 188 * u,
      26,
      by > 0 ? ice : "rgba(255,255,255,0.86)",
      { max: left - 20 * u },
    );

    // The week as a line.
    const last = c.hi.length - 1;
    const x0 = r.x0 + left + 26 * u;
    const x1 = r.x1 - (r.wide ? 500 : 26) * u;
    const top = yy + 56 * u;
    const bot = yy + 142 * u;
    const most = Math.max(...c.hi);
    const span = Math.max(6, most - c.low);
    const px = (q: number) => x0 + ((x1 - x0) * q) / last;
    const py = (v: number) => top + ((most - v) / span) * (bot - top);
    const line = new Path2D();
    c.hi.forEach((v, q) =>
      q ? line.lineTo(px(q), py(v)) : line.moveTo(px(q), py(v)),
    );
    const area = new Path2D(line);
    area.lineTo(px(last), bot + 26 * u);
    area.lineTo(px(0), bot + 26 * u);
    area.closePath();
    const x = px(n.f);
    const y = py(hi);
    g.lineJoin = "round";
    g.lineCap = "round";
    g.strokeStyle = "rgba(255,255,255,0.3)";
    g.lineWidth = 3 * u;
    g.stroke(line);
    g.save();
    g.beginPath();
    g.rect(x0 - 20 * u, top - 60 * u, x - x0 + 20 * u, bot - top + 120 * u);
    g.clip();
    const fill = g.createLinearGradient(0, top, 0, bot + 26 * u);
    fill.addColorStop(0, css(tone, 0.5));
    fill.addColorStop(1, css(tone, 0));
    g.fillStyle = fill;
    g.fill(area);
    g.strokeStyle = css(tone);
    g.lineWidth = 6 * u;
    g.stroke(line);
    g.restore();
    c.hi.forEach((v, q) => {
      const near = Math.max(0, 1 - Math.abs(n.f - q) * 1.6);
      const past = q <= n.f + 0.02;
      say(
        h,
        `${v}°`,
        px(q),
        py(v) - 18 * u,
        30 + 8 * near,
        past ? "#ffffff" : "rgba(255,255,255,0.66)",
        { align: "center", face: "display" },
      );
      say(
        h,
        s.day[q].name.slice(0, 3),
        px(q),
        yy + 188 * u,
        24,
        near > 0.5 ? ice : `rgba(255,255,255,${past ? 0.9 : 0.66})`,
        { align: "center" },
      );
    });
    g.fillStyle = css(tone, 0.35);
    g.beginPath();
    g.arc(x, y, 17 * u, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.arc(x, y, 8.5 * u, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  // The closing words take the week's place, never the map's.
  if (n.end > 0) {
    const e = smooth((n.end - 0.12) * 3.2);
    const cx = r.wide ? r.x0 : w / 2;
    const align = r.wide ? "left" : "center";
    g.save();
    g.globalAlpha = e;
    riseText(
      h,
      c.low <= 32 ? "BUNDLE UP" : "COLDER AIR IS COMING",
      cx,
      yy + 118 * u,
      Math.min(1, Math.max(0, n.end - 0.1) * 2.6),
      {
        size: c.low <= 32 ? 140 : 88,
        color: "#ffffff",
        align,
        glow: ice,
      },
    );
    say(
      h,
      `${c.name} bottoms out at ${Math.round(c.low)}° on ${s.day[c.lowDay].name}`,
      cx,
      yy + 164 * u,
      32,
      ice,
      { align, max: r.wide ? 1100 * u : r.x1 - r.x0 },
    );
    say(
      h,
      "weather.sswx.space · Winter Center",
      cx,
      yy + 204 * u,
      24,
      "rgba(255,255,255,0.86)",
      { align },
    );
    g.restore();
  }
}

export function drawPlunge(h: HudCtx, c: Camera, pose: Pose, s: Sheet, n: Now) {
  const ice = css(s.ramp[5]).replace(
    /rgba\((\d+),(\d+),(\d+),1\)/,
    (_, a, b, d) =>
      `#${[a, b, d].map((v) => Number(v).toString(16).padStart(2, "0")).join("")}`,
  );
  const inK = smooth((n.t - 0.5) / 0.9);
  cap(h, c, n);
  space(h, c, ice, n.tier);
  whirl(h, c, s, n, pose);
  if (n.streams) wind(h, c, s, n);
  towns(h, c, s, n);
  snow(h, n, s.day.length);
  week(h, s, n, inK);
  calendar(h, s, n);
}
