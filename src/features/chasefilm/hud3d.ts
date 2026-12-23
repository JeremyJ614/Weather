import {
  alpha,
  rr,
  stamp as stampAt,
  type HudCtx,
  type Stamp,
} from "@/features/tv/scenes/video/clip";
import { rampAt } from "@/features/replay/radar/level2/palettes";
import { clamp01, lerp, read, smooth, type Film } from "@/lib/chasefilm/story";
import { dayStats, fitType, niceTitle, type Lay, type Look } from "./hud";

/**
 * What the 3D chase film writes over its picture (W16). There are no boxes: one line of numbers
 * and the day's curve along the bottom, a word or two on the thing it is about, and nothing
 * else, so the storms have the screen. Every word is at least 21 units tall (1080 across), which
 * still reads on a phone.
 */
export type Pt = { x: number; y: number };
const TAU = Math.PI * 2;
const pop = (k: number) => 1 - Math.pow(1 - clamp01(k), 3);
const INK = "rgba(3,5,10,";

/** The clock's words for an instant, worked out once a minute (they are asked for every frame). */
const minutes = new Map<string, Stamp>();
function stamp(ms: number, tz: string) {
  const key = `${Math.floor(ms / 60_000)}${tz}`;
  let s = minutes.get(key);
  if (!s) {
    if (minutes.size > 600) minutes.clear();
    s = stampAt(ms, tz);
    minutes.set(key, s);
  }
  return s;
}

export function layTwo(w: number, h: number): Lay {
  const u = Math.min(w, h) / 1080;
  const a = h / w;
  const shape =
    a > 1.6 ? "tall" : a > 1.12 ? "portrait" : a > 0.86 ? "square" : "wide";
  const x0 = (shape === "wide" ? 52 : 42) * u;
  // Reels and Shorts lay their own buttons over the top and bottom of a tall picture.
  const y0 = shape === "tall" ? h * 0.075 : 38 * u;
  const y1 = shape === "tall" ? h * 0.865 : h - 40 * u;
  const dh = 118 * u;
  return {
    u,
    shape,
    x0,
    x1: w - x0,
    y0,
    y1,
    dock: { x: x0, y: y1 - dh, w: w - x0 * 2, h: dh },
    scope: { x: w, y: h, r: 1 },
  };
}

/** Words with a dark edge of their own, so they read over a bright cloud or a dark field. */
export function words(
  h: HudCtx,
  text: string,
  x: number,
  y: number,
  size: number,
  color: string,
  o: {
    align?: CanvasTextAlign;
    space?: number;
    weight?: number;
    face?: "display" | "body";
    edge?: number;
    max?: number;
  } = {},
) {
  const { g, u } = h;
  const fam = h.font[o.face ?? "body"];
  const weight = o.weight ?? (o.face === "display" ? 800 : 700);
  let px = size * u;
  g.font = `${weight} ${px}px ${fam}`;
  g.letterSpacing = `${(o.space ?? 0) * u}px`;
  if (o.max) {
    const w = g.measureText(text).width;
    if (w > o.max) {
      px *= o.max / w;
      g.font = `${weight} ${px}px ${fam}`;
    }
  }
  g.textAlign = o.align ?? "left";
  g.lineJoin = "round";
  g.strokeStyle = `${INK}${o.edge ?? 0.62})`;
  g.lineWidth = Math.max(3 * u, px * 0.16);
  g.strokeText(text, x, y);
  g.fillStyle = color;
  g.fillText(text, x, y);
  const w = g.measureText(text).width;
  g.letterSpacing = "0px";
  return w;
}

/** The dark the words along the edges stand on. */
export function shades(h: HudCtx, L: Lay, over: number, under: number) {
  if (over <= 0 && under <= 0) return;
  const { g, w, u } = h;
  g.save();
  g.globalAlpha = over;
  const top = L.y0 + 150 * u;
  let s = g.createLinearGradient(0, 0, 0, top);
  s.addColorStop(0, `${INK}0.6)`);
  s.addColorStop(1, `${INK}0)`);
  g.fillStyle = s;
  g.fillRect(0, 0, w, top);
  g.globalAlpha = under;
  const from = L.dock.y - 90 * u;
  s = g.createLinearGradient(0, from, 0, h.h);
  s.addColorStop(0, `${INK}0)`);
  s.addColorStop(0.42, `${INK}0.66)`);
  s.addColorStop(1, `${INK}0.9)`);
  g.fillStyle = s;
  g.fillRect(0, from, w, h.h - from);
  g.restore();
}

const day = (d: string, long = false) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", {
    ...(long ? { weekday: "long" as const } : {}),
    month: long ? "long" : "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });

export function header(h: HudCtx, L: Lay, f: Film, look: Look, k: number) {
  if (k <= 0) return;
  const { g, u } = h;
  g.save();
  g.globalAlpha = k;
  const max = (L.x1 - L.x0) * (L.shape === "wide" ? 0.5 : 0.58);
  words(h, niceTitle(f.chase.title), L.x0, L.y0 + 32 * u, 40, h.ink, {
    face: "display",
    max,
  });
  words(h, day(f.chase.day), L.x0, L.y0 + 64 * u, 22, look.gold, {
    space: 0.6,
  });
  g.restore();
}

/** What the radar on the ground is showing, its scale, and how old its scan is. */
export function scale(
  h: HudCtx,
  L: Lay,
  f: Film,
  look: Look,
  kind: "ref" | "vel" | "both",
  scan: { site: string; time: number } | null,
  k: number,
) {
  if (k <= 0) return;
  const { g, u } = h;
  g.save();
  g.globalAlpha = k;
  const W = 236 * u;
  const bar = (
    y: number,
    v: "ref" | "vel",
    from: string,
    mid: string,
    to: string,
  ) => {
    const [lo, hi, stops] =
      v === "ref" ? [15, 70, look.ref] : [-52, 52, look.vel];
    const x = L.x1 - W;
    const s = g.createLinearGradient(x, 0, x + W, 0);
    for (let i = 0; i <= 20; i++) {
      const c = rampAt(stops, lo + ((hi - lo) * i) / 20);
      const o = (q: number) => Math.round(q * c.a + 20 * (1 - c.a));
      s.addColorStop(i / 20, `rgb(${o(c.r)},${o(c.g)},${o(c.b)})`);
    }
    rr(g, x, y, W, 10 * u, 5 * u);
    g.fillStyle = s;
    g.fill();
    g.lineWidth = 1.2 * u;
    g.strokeStyle = "rgba(0,0,0,0.55)";
    g.stroke();
    words(h, from, x, y + 32 * u, 21, h.ink, { weight: 600 });
    words(h, mid, x + W / 2, y + 32 * u, 21, h.ink, {
      weight: 600,
      align: "center",
    });
    words(h, to, L.x1, y + 32 * u, 21, h.ink, { weight: 600, align: "right" });
  };
  let y = L.y0 + 6 * u;
  if (kind !== "vel") {
    bar(y, "ref", "Rain", "Heavy", "Hail");
    y += 46 * u;
  }
  if (kind !== "ref") {
    bar(y, "vel", "Toward", "", "Away");
    y += 46 * u;
  }
  if (scan) {
    const z = stamp(scan.time * 1000, f.chase.tz);
    words(
      h,
      `K${scan.site} radar ${z.time}`,
      L.x1,
      y + 14 * u,
      21,
      alpha(h.ink, 0.82),
      { align: "right", weight: 600 },
    );
  }
  g.restore();
}

export type StripState = {
  /** 0 to 1 of the drive. */
  p: number;
  t: number;
  mph: number;
  miles: number;
  near: { mi: number; dir: string; ef: string } | null;
  marks: { p: number; ef: string }[];
};

/** Miles as a chaser would say them. */
export const far = (m: number) =>
  m < 0.15 ? "under 0.1" : m < 9.95 ? m.toFixed(1) : String(Math.round(m));

/** The day as one curve: how near the storms were. */
function curve(f: Film, n: number) {
  const a = f.lead * 30;
  const b = f.n - 1 - f.tail * 30;
  return Array.from({ length: n }, (_, i) =>
    read(f.near, a + ((b - a) * i) / (n - 1)),
  );
}

export function strip(
  h: HudCtx,
  L: Lay,
  f: Film,
  look: Look,
  s: StripState,
  k: number,
) {
  if (k <= 0) return;
  const { g, u } = h;
  g.save();
  g.globalAlpha = k;
  g.translate(0, (1 - pop(k)) * 40 * u);
  const y = L.y1 - 62 * u;
  const z = stamp((f.chase.T0 + s.t) * 1000, f.chase.tz);
  const [num, ap] = z.time.split(" ");
  const clock = num.includes(":") ? num : `${num}:00`;

  /* One line: the time, how fast, how far, and how close. */
  const pair = (x: number, big: string, small: string, wide: string) => {
    // Room for the widest the number gets, so nothing shuffles as it counts.
    g.font = `800 ${50 * u}px ${h.font.display}`;
    const room = g.measureText(wide).width;
    words(h, big, x + room, y, 50, h.ink, { face: "display", align: "right" });
    const w = words(h, small, x + room + 8 * u, y, 22, alpha(h.ink, 0.78));
    return x + room + 8 * u + w + 34 * u;
  };
  let x = L.x0;
  x = pair(x, clock, ap ?? "", "12:00");
  x = pair(x, String(Math.round(s.mph)), "mph", "88");
  x = pair(
    x,
    Math.round(s.miles).toLocaleString("en-US"),
    "miles",
    Math.round(f.chase.miles).toLocaleString("en-US").replace(/\d/g, "8"),
  );
  if (s.near) {
    const c = look.ef[s.near.ef] ?? h.ink;
    const room = L.x1 - x;
    const t = `${far(s.near.mi)} mi ${s.near.dir}`;
    g.font = `800 ${50 * u}px ${h.font.display}`;
    const w = g.measureText(t).width;
    const fit = Math.min(1, room / (w + 74 * u));
    words(h, t, L.x1, y, 50 * fit, h.ink, { face: "display", align: "right" });
    words(h, s.near.ef, L.x1 - w * fit - 14 * u, y, 30 * fit, c, {
      face: "display",
      align: "right",
    });
  }

  /* The day's curve: up when a tornado was near. */
  const n = 150;
  const c = curve(f, n);
  const W = L.x1 - L.x0;
  const base = L.y1 - 4 * u;
  const H = 40 * u;
  const at = (i: number): [number, number] => [
    L.x0 + (W * i) / (n - 1),
    base - H * c[i],
  ];
  const line = () => {
    g.beginPath();
    for (let i = 0; i < n; i++) g.lineTo(...at(i));
  };
  const ink = g.createLinearGradient(0, base, 0, base - H);
  ink.addColorStop(0, look.route);
  ink.addColorStop(0.55, look.gold);
  ink.addColorStop(1, look.torn);
  const px = L.x0 + W * clamp01(s.p);
  line();
  g.strokeStyle = "rgba(255,255,255,0.3)";
  g.lineWidth = 3 * u;
  g.lineJoin = "round";
  g.stroke();
  g.save();
  g.beginPath();
  g.rect(L.x0 - 4 * u, base - H - 12 * u, px - L.x0 + 4 * u, H + 20 * u);
  g.clip();
  line();
  g.lineTo(L.x1, base);
  g.lineTo(L.x0, base);
  g.closePath();
  g.globalAlpha = k * 0.3;
  g.fillStyle = ink;
  g.fill();
  g.globalAlpha = k;
  line();
  g.strokeStyle = ink;
  g.lineWidth = 5 * u;
  g.stroke();
  g.restore();
  for (const m of s.marks) {
    const i = Math.round(clamp01(m.p) * (n - 1));
    const [mx, my] = at(i);
    g.beginPath();
    g.arc(mx, my, 5.5 * u, 0, TAU);
    g.fillStyle = m.p <= s.p ? (look.ef[m.ef] ?? h.ink) : "rgba(20,26,38,1)";
    g.fill();
    g.lineWidth = 2 * u;
    g.strokeStyle = look.ef[m.ef] ?? h.ink;
    g.stroke();
  }
  const now = lerp(
    c[Math.floor(clamp01(s.p) * (n - 1))],
    c[Math.min(n - 1, Math.floor(clamp01(s.p) * (n - 1)) + 1)],
    (clamp01(s.p) * (n - 1)) % 1,
  );
  g.beginPath();
  g.arc(px, base - H * now, 9 * u, 0, TAU);
  g.fillStyle = "#fff";
  g.shadowColor = "#fff";
  g.shadowBlur = 16 * u;
  g.fill();
  g.restore();
}

/** A few words tied to something in the air by a thin line. */
export function note(
  h: HudCtx,
  L: Lay,
  look: Look,
  p: Pt,
  big: string,
  small: string,
  k: number,
  side: -1 | 1,
  lift = 52,
) {
  if (k <= 0) return;
  const { g, u } = h;
  g.save();
  g.globalAlpha = k;
  const e = pop(k);
  const ex = p.x + side * 34 * u * e;
  const ey = p.y - lift * u * e;
  const x = ex + side * 40 * u * e;
  for (const [c, w] of [
    [`${INK}0.6)`, 6],
    ["#ffffff", 2.2],
  ] as const) {
    g.strokeStyle = c;
    g.lineWidth = w * u;
    g.beginPath();
    g.moveTo(p.x, p.y);
    g.lineTo(ex, ey);
    g.lineTo(x, ey);
    g.stroke();
  }
  g.beginPath();
  g.arc(p.x, p.y, 6 * u, 0, TAU);
  g.fillStyle = "#fff";
  g.fill();
  const align = side > 0 ? "left" : "right";
  words(h, big, x + side * 10 * u, ey + 6 * u, 44, h.ink, {
    face: "display",
    align,
  });
  words(h, small, x + side * 10 * u, ey + 34 * u, 22, look.gold, { align });
  g.restore();
}

/** The circle of ground turned to wind, and how fast the air in it is turning. */
export function lens(
  h: HudCtx,
  look: Look,
  ring: (Pt | null)[],
  k: number,
  spin: number | null,
  caption: boolean,
  car: Pt | null,
) {
  const pts = ring.filter((p): p is Pt => !!p);
  if (k <= 0 || pts.length < ring.length) return;
  const { g, u } = h;
  g.save();
  g.globalAlpha = clamp01(k * 1.4);
  for (const [c, w] of [
    [`${INK}0.55)`, 9],
    [look.gold, 3.6],
  ] as const) {
    g.strokeStyle = c;
    g.lineWidth = w * u;
    g.beginPath();
    pts.forEach((p) => g.lineTo(p.x, p.y));
    g.closePath();
    g.stroke();
  }
  if (caption && k > 0.6) {
    // Under the near edge, where the ground is empty.
    const low = pts.reduce((p, c) => (c.y > p.y ? c : p));
    const mid = pts.reduce((s, p) => s + p.x, 0) / pts.length;
    const x = Math.min(h.w - 250 * u, Math.max(250 * u, mid));
    // Gone with the circle when it leaves the picture.
    g.globalAlpha =
      clamp01((k - 0.6) / 0.4) *
      (1 - smooth(110 * u, 230 * u, Math.abs(x - mid)));
    let y = low.y + 32 * u;
    // The car is often right there: then they go under it.
    if (car)
      y +=
        Math.max(0, car.y + 50 * u - y) *
        (1 - smooth(120 * u, 200 * u, Math.abs(car.x - x))) *
        (1 - smooth(70 * u, 130 * u, car.y - y));
    if (spin != null && spin > 60) {
      y += 14 * u;
      words(h, `${Math.round(spin)} mph of rotation`, x, y, 44, h.ink, {
        face: "display",
        align: "center",
      });
      y += 30 * u;
    }
    words(h, "Storm-relative velocity", x, y, 22, look.gold, {
      align: "center",
    });
  }
  g.restore();
}

/** A gold edge running out over the ground. What of it is behind the camera (null) is left out. */
export function wave(h: HudCtx, look: Look, edge: (Pt | null)[], k: number) {
  if (k <= 0) return;
  const { g, u } = h;
  g.save();
  g.globalAlpha = clamp01(k);
  for (const [c, w] of [
    [`${INK}0.55)`, 11],
    [look.gold, 4.4],
  ] as const) {
    g.strokeStyle = c;
    g.lineWidth = w * u;
    g.beginPath();
    let on = false;
    for (const p of edge) {
      // Far out of the picture a line is only work for the graphics card.
      if (!p || Math.abs(p.x) > h.w * 6 || Math.abs(p.y) > h.h * 6) on = false;
      else if (on) g.lineTo(p.x, p.y);
      else {
        g.moveTo(p.x, p.y);
        on = true;
      }
    }
    g.stroke();
  }
  g.restore();
}

/** A tornado to be marked: its place on the picture, its rating, and its name if it is the near one. */
export type Mark = Pt & { ef: string; name: string | null; k: number };

/**
 * Each tornado's rating beside it. Two side by side lean apart, easing over as they close in,
 * and where there still isn't room the lesser one gives way.
 */
export function badges(h: HudCtx, look: Look, list: Mark[]) {
  const { g, u } = h;
  const took: [number, number, number, number][] = [];
  const put = (m: Mark, side: -1 | 1, k: number) => {
    if (k < 0.02) return;
    const big = (m.name ? 46 : 32) * u;
    g.font = `800 ${big}px ${h.font.display}`;
    let wide = g.measureText(m.ef).width;
    if (m.name) {
      g.font = `700 ${23 * u}px ${h.font.body}`;
      wide = Math.max(wide, Math.min(330 * u, g.measureText(m.name).width));
    }
    const x = m.x + side * 22 * u;
    const box: [number, number, number, number] = [
      side > 0 ? x : x - wide,
      m.y - big * 0.8,
      side > 0 ? x + wide : x,
      m.y + (m.name ? 34 : 4) * u,
    ];
    const area = (box[2] - box[0]) * (box[3] - box[1]);
    let under = 0;
    for (const b of took)
      under +=
        Math.max(0, Math.min(b[2], box[2]) - Math.max(b[0], box[0])) *
        Math.max(0, Math.min(b[3], box[3]) - Math.max(b[1], box[1]));
    const a = k * (1 - clamp01((under / area) * 5));
    if (a < 0.02) return;
    if (k > 0.5) took.push(box);
    const align = side > 0 ? "left" : "right";
    g.save();
    g.globalAlpha = a;
    words(h, m.ef, x, m.y, m.name ? 46 : 32, look.ef[m.ef] ?? h.ink, {
      face: "display",
      align,
    });
    if (m.name)
      words(h, m.name, x, m.y + 28 * u, 23, h.ink, { align, max: 330 * u });
    g.restore();
  };
  const near = (a: number, b: number, v: number) =>
    1 - clamp01((Math.abs(v) - a * u) / ((b - a) * u));
  list.forEach((m, i) => {
    const side = m.x > h.w * 0.56 ? -1 : 1;
    let c = 0;
    let away: -1 | 1 = side;
    list.forEach((o, q) => {
      if (q === i) return;
      const n = near(170, 300, m.x - o.x) * near(60, 110, m.y - o.y) * o.k;
      if (n <= c) return;
      c = n;
      const d = m.x - o.x;
      // Drawn on the same spot, the first takes its own side and the other the far one.
      away =
        Math.abs(d) < 14 * u
          ? i < q
            ? side
            : ((o.x > h.w * 0.56 ? 1 : -1) as -1 | 1)
          : d < 0
            ? -1
            : 1;
    });
    if (away === side) return put(m, side, m.k);
    put(m, side, m.k * clamp01(1 - 2 * c));
    put(m, away, m.k * clamp01(2 * c - 1));
  });
}

export type Event = {
  /** Seconds of film. */
  at: number;
  until: number;
  kick: string;
  text: string;
  ef: string;
};

/** What just happened, one line over the numbers. */
export function event(
  h: HudCtx,
  L: Lay,
  look: Look,
  e: Event,
  sec: number,
  k: number,
) {
  const a = Math.min((sec - e.at) / 0.35, (e.until - sec) / 0.3);
  if (a <= 0 || k <= 0) return;
  const { g, u } = h;
  g.save();
  g.globalAlpha = clamp01(a) * k;
  g.translate((pop(a) - 1) * 60 * u, 0);
  const y = L.dock.y - 34 * u;
  const c = look.ef[e.ef] ?? look.gold;
  // Dusk behind the words, so the map's own names never run into them.
  g.font = `800 ${46 * u}px ${h.font.display}`;
  const far = Math.min(
    L.x1 - L.x0,
    Math.max(g.measureText(e.text).width, 360 * u) + 90 * u,
  );
  g.save();
  g.translate(L.x0 - 20 * u, y - 26 * u);
  g.scale(far, 78 * u);
  const s = g.createRadialGradient(0.36, 0, 0, 0.36, 0, 0.72);
  s.addColorStop(0, `${INK}0.72)`);
  s.addColorStop(0.55, `${INK}0.5)`);
  s.addColorStop(1, `${INK}0)`);
  g.fillStyle = s;
  g.fillRect(-0.4, -1, 1.6, 2);
  g.restore();
  g.fillStyle = c;
  rr(g, L.x0, y - 62 * u, 7 * u, 70 * u, 3.5 * u);
  g.fill();
  words(h, e.kick, L.x0 + 24 * u, y - 40 * u, 24, look.gold, { space: 0.4 });
  words(h, e.text, L.x0 + 24 * u, y + 2 * u, 46, h.ink, {
    face: "display",
    max: L.x1 - L.x0 - 30 * u,
  });
  g.restore();
}

/** The title, as large as the sky allows, on a picture of its own (it stands behind the storms). */
export function skyTitle(
  w: number,
  ht: number,
  L: Lay,
  title: string,
  font: HudCtx["font"],
  ink: string,
  gold: string,
) {
  const c = document.createElement("canvas");
  const k = Math.min(1, 1440 / Math.max(w, ht));
  c.width = Math.round(w * k);
  c.height = Math.round(ht * k);
  const g = c.getContext("2d")!;
  g.scale(k, k);
  const { u } = L;
  const t = niceTitle(title).toUpperCase();
  const words2 = t.split(/\s+/);
  const max = L.x1 - L.x0;
  const width = (s: string, px: number) => {
    g.font = `800 ${px}px ${font.display}`;
    return g.measureText(s).width;
  };
  // One, two or three lines: whichever lets the letters be largest.
  const room = (L.shape === "wide" ? 0.3 : 0.27) * ht;
  let best = { px: 0, lines: [t] };
  const cuts: string[][] = [[t]];
  for (let i = 1; i < words2.length; i++) {
    cuts.push([words2.slice(0, i).join(" "), words2.slice(i).join(" ")]);
    for (let j = i + 1; j < words2.length; j++)
      cuts.push([
        words2.slice(0, i).join(" "),
        words2.slice(i, j).join(" "),
        words2.slice(j).join(" "),
      ]);
  }
  for (const lines of cuts) {
    const clean = lines.map((l) => l.replace(/^[–-]\s*|\s*[–-]$/g, ""));
    if (clean.some((l) => !l)) continue;
    const wide = Math.max(...clean.map((l) => width(l, 100)));
    const px = Math.min(
      (max / wide) * 100,
      room / (clean.length * 0.92),
      230 * u,
    );
    if (px > best.px * 1.04) best = { px, lines: clean };
  }
  g.textAlign = "center";
  g.font = `800 ${best.px}px ${font.display}`;
  let y = L.y0 + (L.shape === "wide" ? 10 : 26) * u + best.px * 0.8;
  best.lines.forEach((l, i) => {
    g.shadowColor = "rgba(0,0,0,0.45)";
    g.shadowBlur = 26 * u;
    g.fillStyle = i === best.lines.length - 1 && i > 0 ? gold : ink;
    g.fillText(l, w / 2, y);
    y += best.px * 0.92;
  });
  return c;
}

/** The line under the opening picture. */
export function opening(h: HudCtx, L: Lay, f: Film, look: Look, k: number) {
  if (k <= 0) return;
  const { g, u } = h;
  g.save();
  g.globalAlpha = k;
  const mid = h.w / 2;
  // Names on the map under the words would be read along with them.
  g.save();
  g.translate(mid, L.y1 - 50 * u);
  g.scale(Math.min(mid, 460 * u), 130 * u);
  const s = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  s.addColorStop(0, `${INK}0.82)`);
  s.addColorStop(0.55, `${INK}0.6)`);
  s.addColorStop(1, `${INK}0)`);
  g.fillStyle = s;
  g.fillRect(-1, -1, 2, 2);
  g.restore();
  words(h, "Storm Chase Replay", mid, L.y1 - 58 * u, 58, look.gold, {
    face: "display",
    align: "center",
  });
  words(h, day(f.chase.day, true), mid, L.y1 - 16 * u, 27, h.ink, {
    align: "center",
    weight: 600,
  });
  g.restore();
}

/** The day going backwards. */
export function rewind(h: HudCtx, L: Lay, f: Film, t: number, k: number) {
  if (k <= 0) return;
  const { g, u } = h;
  g.save();
  g.globalAlpha = k;
  const z = stamp((f.chase.T0 + t) * 1000, f.chase.tz);
  const y = L.y1 - 40 * u;
  const w = words(h, z.time, h.w / 2 + 34 * u, y, 84, h.ink, {
    face: "display",
    align: "center",
  });
  g.fillStyle = "#fff";
  const x = h.w / 2 + 34 * u - w / 2 - 74 * u;
  for (const d of [0, 26 * u]) {
    g.beginPath();
    g.moveTo(x + d + 26 * u, y - 52 * u);
    g.lineTo(x + d, y - 29 * u);
    g.lineTo(x + d + 26 * u, y - 6 * u);
    g.closePath();
    g.fill();
  }
  g.restore();
}

/** The close: the whole route, and the day in numbers. */
export function close(
  h: HudCtx,
  L: Lay,
  f: Film,
  look: Look,
  extra: { tall: number | null; spin: number | null },
  k: number,
  age: number,
) {
  if (k <= 0) return;
  const { g, u, w } = h;
  const all = dayStats(f).map((s) => ({
    ...s,
    l: {
      MILES: "miles driven",
      TORNADO: "tornado",
      TORNADOES: "tornadoes",
      STRONGEST: "strongest",
      "CLOSEST, MILES": "miles from the closest",
    }[s.l]!,
  }));
  if (extra.tall)
    all.push({ v: extra.tall, dec: 0, t: "", l: "feet, tallest storm" });
  if (extra.spin)
    all.push({ v: extra.spin, dec: 0, t: "", l: "mph, fastest rotation" });
  const cols = L.shape === "wide" ? all.length : all.length <= 4 ? 2 : 3;
  const rows = Math.ceil(all.length / cols);
  const rowH = 128 * u;
  const top = L.y1 - rows * rowH - 150 * u;
  g.save();
  g.globalAlpha = clamp01(k);
  const s = g.createLinearGradient(0, top - 150 * u, 0, h.h);
  s.addColorStop(0, `${INK}0)`);
  s.addColorStop(0.38, `${INK}0.8)`);
  s.addColorStop(1, `${INK}0.96)`);
  g.fillStyle = s;
  g.fillRect(0, top - 150 * u, w, h.h - top + 150 * u);
  g.translate(0, (1 - pop(k)) * 40 * u);
  fitType(h, niceTitle(f.chase.title), 84, L.x1 - L.x0);
  g.textAlign = "left";
  g.fillStyle = h.ink;
  g.fillText(niceTitle(f.chase.title), L.x0, top + 62 * u);
  words(h, day(f.chase.day, true), L.x0, top + 102 * u, 27, look.gold, {
    weight: 600,
    edge: 0,
  });
  const cw = (L.x1 - L.x0) / cols;
  all.forEach((q, i) => {
    const x = L.x0 + cw * (i % cols);
    const y = top + 150 * u + rowH * Math.floor(i / cols) + 60 * u;
    const kk = pop(age / 1.2 - i * 0.09);
    const v = (
      q.l.startsWith("feet") ? Math.round((q.v * kk) / 1000) * 1000 : q.v * kk
    ).toLocaleString("en-US", {
      minimumFractionDigits: q.dec,
      maximumFractionDigits: q.dec,
    });
    const c = q.l === "strongest" ? (look.ef[q.t] ?? h.ink) : h.ink;
    g.globalAlpha = clamp01(k) * clamp01(kk * 3);
    words(h, q.t || v, x, y, 82, c, {
      face: "display",
      max: cw - 26 * u,
      edge: 0,
    });
    words(h, q.l, x + 2 * u, y + 34 * u, 23, alpha(h.ink, 0.78), {
      weight: 600,
      max: cw - 20 * u,
      edge: 0,
    });
  });
  g.restore();
}

/* ---------- The car */

type V3 = [number, number, number];

/**
 * A little chase truck, solid from every side. `e`, `n` and `z` are the picture's pixels for one
 * car length east, north and up.
 */
export function truck(
  h: HudCtx,
  p: Pt,
  e: Pt,
  n: Pt,
  z: Pt,
  head: number,
  color: string,
  /** Toward the sun, and how dark it is out (0 day, 1 night). */
  sun: V3,
  night: number,
  beat: number,
) {
  const { g, u } = h;
  const a = (head * Math.PI) / 180;
  const fx = Math.sin(a);
  const fy = Math.cos(a);
  // Right, ahead and up from the truck to the picture.
  const to = (r: number, f: number, t: number): Pt => {
    const E = fx * f + fy * r;
    const N = fy * f - fx * r;
    return {
      x: p.x + e.x * E + n.x * N + z.x * t,
      y: p.y + e.y * E + n.y * N + z.y * t,
    };
  };
  g.save();
  /* A ring of light on the ground, so the eye always finds it. */
  g.strokeStyle = color;
  g.lineWidth = 3.5 * u;
  g.globalAlpha = (1 - beat) * 0.8;
  g.beginPath();
  for (let i = 0; i <= 40; i++) {
    const q = (i / 40) * TAU;
    const r = 0.75 + beat * 1.6;
    const c = to(Math.cos(q) * r, Math.sin(q) * r, 0);
    g.lineTo(c.x, c.y);
  }
  g.stroke();
  g.globalAlpha = 1;
  if (night > 0.02) {
    /* Headlights on the road. */
    g.globalCompositeOperation = "lighter";
    for (const s of [-0.15, 0.15]) {
      const from = to(s, 0.5, 0.05);
      const end = to(s * 2.4, 3.4, 0);
      const l = g.createLinearGradient(from.x, from.y, end.x, end.y);
      l.addColorStop(0, `rgba(255,240,205,${0.62 * night})`);
      l.addColorStop(1, "rgba(255,240,205,0)");
      g.fillStyle = l;
      g.beginPath();
      const w = [
        to(s - 0.05, 0.5, 0),
        to(s * 2.4 - 0.75, 3.4, 0),
        to(s * 2.4 + 0.75, 3.4, 0),
        to(s + 0.05, 0.5, 0),
      ];
      w.forEach((c) => g.lineTo(c.x, c.y));
      g.fill();
    }
    g.globalCompositeOperation = "source-over";
  }
  /* Its shadow. */
  g.fillStyle = "rgba(0,0,0,0.5)";
  g.beginPath();
  for (const [r, f] of [
    [-0.3, -0.56],
    [0.3, -0.56],
    [0.3, 0.56],
    [-0.3, 0.56],
  ]) {
    const c = to(r, f, 0);
    g.lineTo(c.x, c.y);
  }
  g.fill();

  const n3 = parseInt(color.slice(1, 7), 16);
  const base: V3 = [(n3 >> 16) & 255, (n3 >> 8) & 255, n3 & 255];
  const shade = (c: V3, nr: V3) => {
    // The face's direction in the world, then how much sun it gets.
    const E = fx * nr[1] + fy * nr[0];
    const N = fy * nr[1] - fx * nr[0];
    const d = Math.max(0, E * sun[0] + N * sun[1] + nr[2] * sun[2]);
    const k = lerp(
      0.42 + 0.2 * nr[2],
      0.5 + 0.62 * d + 0.18 * nr[2],
      1 - night * 0.55,
    );
    return `rgb(${c.map((v) => Math.round(Math.min(255, v * k + 14))).join(",")})`;
  };
  const face = (q: V3[], c: V3, nr: V3, edge = true) => {
    const s = q.map((v) => to(...v));
    let area = 0;
    s.forEach((v, i) => {
      const o = s[(i + 1) % s.length];
      area += v.x * o.y - o.x * v.y;
    });
    // Drawn from outside only: the far sides stay hidden.
    if (area > 0) return;
    g.beginPath();
    s.forEach((v) => g.lineTo(v.x, v.y));
    g.closePath();
    g.fillStyle = shade(c, nr);
    g.fill();
    if (edge) {
      g.lineWidth = 1.4 * u;
      g.strokeStyle = "rgba(3,6,12,0.75)";
      g.stroke();
    }
  };
  /** A box that may be narrower on top: x (half width), y (back, front), z (bottom, top). */
  const box = (
    x: [number, number],
    b: [number, number],
    t: [number, number],
    q: [number, number],
    c: V3,
    roof: V3 = c,
  ) => {
    const [x0, x1] = x;
    const [z0, z1] = q;
    const P: V3[] = [
      [-x0, b[0], z0],
      [x0, b[0], z0],
      [x0, b[1], z0],
      [-x0, b[1], z0],
      [-x1, t[0], z1],
      [x1, t[0], z1],
      [x1, t[1], z1],
      [-x1, t[1], z1],
    ];
    const s = (i: number[]) => i.map((j) => P[j]);
    face(s([0, 1, 5, 4]), c, [0, -1, 0.1]);
    face(s([2, 3, 7, 6]), c, [0, 1, 0.1]);
    face(s([1, 2, 6, 5]), c, [1, 0, 0.1]);
    face(s([3, 0, 4, 7]), c, [-1, 0, 0.1]);
    face(s([4, 5, 6, 7]), roof, [0, 0, 1]);
  };
  const dark: V3 = [26, 30, 38];
  const glass: V3 = [92, 116, 146];
  box([0.27, 0.27], [-0.5, 0.52], [-0.5, 0.52], [0.05, 0.13], dark);
  box([0.26, 0.255], [-0.52, 0.54], [-0.5, 0.5], [0.13, 0.31], base);
  box([0.235, 0.195], [-0.44, 0.26], [-0.36, 0.1], [0.31, 0.47], glass, base);
  /* Lights: white ahead, red behind. */
  const lamp = (r: number, f: number, t: number, c: string, s: number) => {
    const q = to(r, f, t);
    const l = g.createRadialGradient(q.x, q.y, 0, q.x, q.y, s * u);
    l.addColorStop(0, c);
    l.addColorStop(1, "rgba(0,0,0,0)");
    g.globalCompositeOperation = "lighter";
    g.fillStyle = l;
    g.beginPath();
    g.arc(q.x, q.y, s * u, 0, TAU);
    g.fill();
    g.globalCompositeOperation = "source-over";
  };
  // Only the ends that face us.
  const front = to(0, 0.5, 0.2);
  const back = to(0, -0.5, 0.2);
  const s = lerp(11, 24, night);
  if (back.y >= front.y)
    for (const r of [-0.2, 0.2])
      lamp(r, -0.53, 0.24, "rgba(255,40,30,0.95)", s);
  else
    for (const r of [-0.2, 0.2])
      lamp(r, 0.55, 0.22, "rgba(255,246,220,0.95)", s * 1.2);
  g.restore();
}
