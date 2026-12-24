import type { Colors } from "@/lib/colors/pick";
import {
  aim,
  pickTowns,
  statesOf,
  townsFor,
  viewOf,
  type AreaId,
  type Rect,
  type Town,
} from "../data/area";
import type { Ctx } from "../data/feeds";
import { inkAt, type Ink } from "../map/inks";
import { between, project, spot, type Box, type Cam } from "../map/camera";
import type { Sheet } from "../map/relief";
import {
  alpha,
  back,
  clear,
  easeIO,
  glass,
  plain,
  pop,
  ramp,
  rr,
  SAFE,
  TAU,
  txt,
  wide,
  type Frame,
} from "../kit/pen";

/** What every board of the show is made of (Newsroom 9.1). */
export type Opt = {
  id: string;
  label: string;
  choices: readonly { id: string; name: string }[];
  start: string;
};
export type Opts = Record<string, string>;
export type Told = (done: number, of: number) => void;
export type Board<D = unknown> = {
  id: string;
  name: string;
  about: string;
  group: "show" | "now" | "next" | "risk";
  /** Seconds it stays on when its words don't say otherwise. */
  secs: number;
  /** Downloads more than a couple of megabytes: made when asked for, not just for a look. */
  heavy?: boolean;
  opts?: readonly Opt[];
  load: (c: Ctx, o: Opts, told: Told) => Promise<D>;
  /** `t` seconds into the scene, out of `secs`. */
  draw: (f: Frame, d: D, t: number, secs: number, o: Opts) => void;
  words: (d: D, c: Ctx, o: Opts) => string;
  /** One line under its monitor on the desk. */
  fact?: (d: D) => string;
};
/** Keeps a board's own data type while it is written, and lets the show hold them all. */
export const board = <D>(b: Board<D>) => b as unknown as Board;
export const AREA: Opt = {
  id: "area",
  label: "How much map",
  choices: [
    { id: "local", name: "Local" },
    { id: "region", name: "Region" },
    { id: "wide", name: "Several states" },
    { id: "usa", name: "Whole country" },
  ],
  start: "region",
};
export const areaOf = (o: Opts) => (o.area ?? "region") as AreaId;

/* ---------- time */

const fmts = new Map<string, Intl.DateTimeFormat>();
export function when(ms: number, tz: string, o: Intl.DateTimeFormatOptions) {
  const key = tz + JSON.stringify(o);
  let f = fmts.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone: tz, ...o });
    fmts.set(key, f);
  }
  return f.format(ms);
}
export const clock = (ms: number, tz: string) =>
  when(ms, tz, { hour: "numeric", minute: "2-digit" });
export const hourOf = (ms: number, tz: string) =>
  when(ms, tz, { hour: "numeric" });
export const dayName = (ms: number, tz: string) =>
  when(ms, tz, { weekday: "long" });
export const dateLine = (ms: number, tz: string) =>
  when(ms, tz, { weekday: "long", month: "long", day: "numeric" });
export const zoneName = (ms: number, tz: string) =>
  (/[A-Z]{2,4}$/.exec(
    when(ms, tz, { timeZoneName: "short", hour: "numeric" }),
  ) ?? [""])[0];
export const hour24 = (ms: number, tz: string) =>
  +when(ms, tz, { hour: "2-digit", hourCycle: "h23" }).slice(0, 2);
export const ymdOf = (ms: number, tz: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(ms);

/** How dark it is at a place: 0 by day, 1 at night, sliding through dusk and dawn. */
export function nightAt(ms: number, lat: number, lon: number) {
  const d = ms / 86400_000 - 10957.5;
  const g = ((357.529 + 0.98560028 * d) * Math.PI) / 180;
  const l =
    ((280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) *
      Math.PI) /
    180;
  const e = 0.40909;
  const dec = Math.asin(Math.sin(e) * Math.sin(l));
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l));
  const side =
    ((18.697374558 + 24.06570982441908 * d) * 15 + lon) * (Math.PI / 180);
  const up =
    Math.sin((lat * Math.PI) / 180) * Math.sin(dec) +
    Math.cos((lat * Math.PI) / 180) * Math.cos(dec) * Math.cos(side - ra);
  return 1 - ramp(-0.13, 0.09, up);
}

/* ---------- the map part of a board */

export type Stage = {
  cam: Cam;
  view: Box;
  towns: Town[];
  states: string[];
  area: AreaId;
  w: number;
  h: number;
  place: Ctx["place"];
  tz: string;
};
/** Points the camera, finds the towns, and gets the ground under them. */
export async function stage(
  c: Ctx,
  area: AreaId,
  o: { left?: number; tilt?: number } = {},
): Promise<Stage> {
  const cam = aim(area, c.place, c.w, c.h, o);
  const view = viewOf(cam, c.w, c.h);
  const towns = await townsFor(view, c.place);
  const states = area === "local" || area === "region" ? statesOf(towns) : [];
  await c.relief.need(view, states);
  return {
    cam,
    view,
    towns,
    states: statesOf(towns),
    area,
    w: c.w,
    h: c.h,
    place: c.place,
    tz: c.tz,
  };
}
/** In from above over the first two seconds, then a slow turn for as long as the board is up. */
export function fly(s: Stage, t: number, secs: number, from = 2.4): Cam {
  const k = 1 - Math.pow(1 - Math.min(1, Math.max(0, t / 2.3)), 3.4);
  const flat = s.area === "usa";
  const along = Math.min(1, t / Math.max(4, secs));
  const rest: Cam = {
    ...s.cam,
    span: s.cam.span * (1 - (flat ? 0.012 : 0.04) * along),
    turn: flat ? 0 : -1.3 + 2.6 * along,
  };
  if (k >= 1) return rest;
  return between(
    {
      ...s.cam,
      span: Math.min(
        s.cam.span * (flat ? 1.22 : from),
        Math.max(0.2, s.cam.span),
      ),
      tilt: s.cam.tilt * 0.1,
      turn: flat ? 0 : -5,
    },
    rest,
    k,
  );
}

export type Tag = {
  town: Town;
  /** Its spot on the web map. */
  mx: number;
  my: number;
  x: number;
  y: number;
  v: number | null;
  big?: string;
  color?: string;
  /** Nothing to see here (a zero): its number steps back. */
  quiet?: boolean;
};
/** Room the title, the bug and a side panel take, so no town is tagged under them. */
export function taken(s: { w: number; h: number }, more: Rect[] = []): Rect[] {
  const tall = s.h > s.w;
  return tall
    ? [{ x: 0, y: 0, w: s.w, h: 290 }, ...more]
    : [
        { x: 0, y: 0, w: 860, h: 292 },
        { x: s.w - 600, y: 0, w: 600, h: 190 },
        ...more,
      ];
}
/** Where the clock of a moving picture sits, and the key across from it. */
export const FEET = (s: { w: number; h: number }, long = false): Rect[] =>
  s.h > s.w
    ? [{ x: 0, y: s.h - 250, w: s.w, h: 250 }]
    : [
        { x: 0, y: s.h - 226, w: long ? 1110 : 890, h: 226 },
        { x: s.w - 570, y: s.h - 250, w: 570, h: 250 },
      ];
/** Chooses the towns that get a tag and works out what each one says. */
export function tagsFor(
  s: Stage,
  values: (number | null)[] | null,
  say:
    | ((v: number, t: Town) => { big: string; color?: string; quiet?: boolean })
    | null,
  o: { most?: number; keep?: Rect[]; w?: number; h?: number } = {},
): Tag[] {
  const list = s.towns.flatMap((town, i): Tag[] => {
    const v = values ? (values[i] ?? null) : null;
    if (values && v === null) return [];
    const [mx, my] = spot(town.lon, town.lat);
    const [x, y] = project(s.cam, mx, my, s.w, s.h);
    return [
      {
        town,
        mx,
        my,
        x,
        y,
        v,
        ...(say && v !== null ? say(v, town) : {}),
      },
    ];
  });
  const tall = s.h > s.w;
  return pickTowns(list, {
    most: o.most ?? (say ? (tall ? 12 : 15) : tall ? 11 : 16),
    w: o.w ?? (say ? (tall ? 210 : 218) : 188),
    h: o.h ?? (say ? (tall ? 138 : 140) : 74),
    keep: taken(s, o.keep),
    edge: { x: 34, y: 30, w: s.w - 68, h: s.h - 76 },
  });
}
const short = (n: string) =>
  n.length > 15
    ? n
        .replace(/^Saint /, "St. ")
        .replace(/^North /, "N. ")
        .replace(/^South /, "S. ")
    : n;
/** Towns with a number: the number big, the name under it, both clear over any color. */
export function drawTags(
  f: Frame,
  cam: Cam,
  tags: Tag[],
  t: number,
  o: { from?: number; size?: number } = {},
) {
  if (f.bare) return;
  const { g, look } = f;
  const from = o.from ?? 1.25;
  const size = o.size ?? (f.tall ? 74 : 78);
  tags.forEach((tag, i) => {
    const k = (t - from - i * 0.055) / 0.42;
    if (k <= 0) return;
    const [x, y] = project(cam, tag.mx, tag.my, f.w, f.h);
    const main = !!tag.town.main;
    const rise = (1 - pop(k)) * 26;
    g.save();
    g.globalAlpha *= Math.min(1, k * 2) * (tag.quiet && !main ? 0.55 : 1);
    if (tag.big !== undefined) {
      const name = short(tag.town.name);
      const nw = Math.max(
        wide(f, tag.big, size) + 34,
        wide(f, name, 27, { weight: 700 }) + 30,
      );
      if (main) {
        glass(f, x - nw / 2 - 4, y - size * 0.92 + rise, nw + 8, size + 38, {
          r: 20,
          a: 0.74,
          edge: look.accent,
        });
      } else clear(f, 12, 0.85);
      txt(f, tag.big, x, y - 6 + rise, size, look.ink, { align: "center" });
      // Its color sits beside the number, so the number itself always reads.
      const bw = wide(f, tag.big, size);
      if (tag.color) {
        g.fillStyle = tag.color;
        rr(g, x - bw / 2, y + 2 + rise, bw * pop(k), 6, 3);
        g.fill();
      }
      txt(f, name, x, y + 33 + rise, 27, main ? look.accent : look.ink, {
        align: "center",
        weight: 700,
        max: 220,
      });
      plain(f);
    }
    g.restore();
  });
}
/** Towns by name only, with a dot. */
export function drawNames(
  f: Frame,
  cam: Cam,
  tags: Tag[],
  t: number,
  from = 1.1,
) {
  if (f.bare) return;
  const { g, look } = f;
  tags.forEach((tag, i) => {
    const k = (t - from - i * 0.045) / 0.4;
    if (k <= 0) return;
    const [x, y] = project(cam, tag.mx, tag.my, f.w, f.h);
    const main = !!tag.town.main;
    g.save();
    g.globalAlpha *= Math.min(1, k * 1.8);
    if (main) ring(f, x, y, t);
    clear(f, 9, 0.95);
    g.fillStyle = main ? look.accent : look.ink;
    g.beginPath();
    g.arc(x, y, (main ? 9 : 6) * back(k), 0, TAU);
    g.fill();
    txt(f, short(tag.town.name), x, y + 38, main ? 36 : 30, look.ink, {
      align: "center",
      weight: main ? 800 : 700,
      space: 0.4,
    });
    plain(f);
    g.restore();
  });
}
/** The slow pulse around the show's own place. */
export function ring(f: Frame, x: number, y: number, t: number, s = 1) {
  const { g, look } = f;
  for (const d of [0, 0.5]) {
    const q = (t * 0.42 + d) % 1;
    g.save();
    g.globalAlpha *= (1 - q) * 0.8;
    g.strokeStyle = look.accent;
    g.lineWidth = 4 * (1 - q * 0.6);
    g.beginPath();
    g.ellipse(x, y, (12 + 46 * q) * s, (12 + 42 * q) * s, 0, 0, TAU);
    g.stroke();
    g.restore();
  }
}

/* ---------- shapes laid on the ground */

type Geo = { type: string; coordinates: unknown };
export type Area = {
  geometry: Geo;
  fill: string;
  /** How solid, 0 to 1. */
  a?: number;
};
/** Outlook areas or warnings painted flat, to be laid over the hills. */
export function layOut(box: Box, areas: Area[], w = 1500): Sheet {
  const h = Math.round((w * (box[3] - box[1])) / (box[2] - box[0]));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  g.lineJoin = "round";
  const [kx, ky] = [w / (box[2] - box[0]), h / (box[3] - box[1])];
  const path = (geo: Geo) => {
    const polys = (
      geo.type === "MultiPolygon" ? geo.coordinates : [geo.coordinates]
    ) as [number, number][][][];
    g.beginPath();
    for (const poly of polys)
      for (const hole of poly) {
        hole.forEach(([lon, lat], i) => {
          const [x, y] = spot(lon, lat);
          const [px, py] = [(x - box[0]) * kx, (y - box[1]) * ky];
          if (i) g.lineTo(px, py);
          else g.moveTo(px, py);
        });
        g.closePath();
      }
  };
  for (const a of areas) {
    if (!/Polygon$/.test(a.geometry.type)) continue;
    path(a.geometry);
    g.save();
    // What is under it is cleared first, so a higher risk is never muddied by a lower one.
    g.globalCompositeOperation = "destination-out";
    g.fill("evenodd");
    g.restore();
    g.fillStyle = alpha(a.fill, a.a ?? 0.6);
    g.fill("evenodd");
    g.save();
    g.clip("evenodd");
    g.strokeStyle = alpha(a.fill, 0.42);
    g.lineWidth = 18;
    g.stroke();
    g.restore();
    g.strokeStyle = a.fill;
    g.lineWidth = 3.4;
    g.stroke();
  }
  return { art: c, box, alpha: 1 };
}
/** Whether a place is inside a shape. */
export function inside(geo: Geo, lon: number, lat: number) {
  if (!/Polygon$/.test(geo.type)) return false;
  const polys = (
    geo.type === "MultiPolygon" ? geo.coordinates : [geo.coordinates]
  ) as [number, number][][][];
  return polys.some((poly) => {
    let on = false;
    for (const r of poly)
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const [ax, ay] = r[i];
        const [bx, by] = r[j];
        if (
          ay > lat !== by > lat &&
          lon < ((bx - ax) * (lat - ay)) / (by - ay) + ax
        )
          on = !on;
      }
    return on;
  });
}
/** Whether any of a shape is in a view (by its corners). */
export function touches(geo: Geo, view: Box) {
  if (!/Polygon$/.test(geo.type)) return false;
  const polys = (
    geo.type === "MultiPolygon" ? geo.coordinates : [geo.coordinates]
  ) as [number, number][][][];
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const poly of polys) {
    [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [lon, lat] of poly[0] ?? []) {
      const [x, y] = spot(lon, lat);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    if (x0 < view[2] && x1 > view[0] && y0 < view[3] && y1 > view[1])
      return true;
  }
  return false;
}

/* ---------- pieces that sit on the map */

/** The time a moving picture is at: a dial, the clock, the day, and how far through the loop. */
export function dial(
  f: Frame,
  t: number,
  o: {
    ms: number;
    tz: string;
    /** 0 to 1 through the loop. */
    at: number;
    /** "Live", "Forecast". */
    tag: string;
    /** Marks along the bar. */
    marks?: { at: number; label: string }[];
    long?: boolean;
  },
) {
  if (f.bare) return;
  const { g, look } = f;
  const k = ramp(0.5, 1.1, t);
  if (k <= 0) return;
  const w = f.tall ? f.w - 120 : o.long ? 980 : 760;
  const h = 132;
  const x = f.tall ? 60 : SAFE.x;
  const y = f.h - (f.tall ? 210 : SAFE.bottom + h) + (1 - pop(k)) * 60;
  g.save();
  g.globalAlpha *= k;
  glass(f, x, y, w, h, { r: 28 });
  // The dial: real hands, turning with the loop.
  const [cx, cy, r] = [x + 68, y + h / 2, 46];
  g.lineCap = "round";
  g.strokeStyle = alpha(look.ink, 0.22);
  g.lineWidth = 5;
  g.beginPath();
  g.arc(cx, cy, r, 0, TAU);
  g.stroke();
  g.strokeStyle = look.accent;
  g.beginPath();
  g.arc(cx, cy, r, -TAU / 4, -TAU / 4 + TAU * o.at);
  g.stroke();
  const mins =
    hour24(o.ms, o.tz) * 60 +
    +when(o.ms, o.tz, { minute: "2-digit" }) +
    (o.ms % 60_000) / 60_000;
  for (const [turn, len, wt] of [
    [mins / 720, 21, 6],
    [mins / 60, 32, 4],
  ]) {
    const a = turn * TAU - TAU / 4;
    g.strokeStyle = look.ink;
    g.lineWidth = wt;
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
    g.stroke();
  }
  const tx = x + 142;
  txt(f, clock(o.ms, o.tz), tx, y + 72, 66, look.ink, { space: -0.5 });
  txt(f, dayName(o.ms, o.tz), tx, y + 108, 28, look.soft, {
    weight: 700,
    space: 1.2,
  });
  const bx = tx + 262;
  const bw = x + w - 40 - bx;
  txt(f, o.tag.toUpperCase(), bx, y + 46, 25, look.accent, {
    weight: 700,
    space: 3.4,
    max: bw,
  });
  const by = y + 70;
  g.fillStyle = alpha(look.ink, 0.2);
  rr(g, bx, by, bw, 9, 4.5);
  g.fill();
  const lit = g.createLinearGradient(bx, 0, bx + bw, 0);
  lit.addColorStop(0, look.second);
  lit.addColorStop(1, look.accent);
  g.fillStyle = lit;
  rr(g, bx, by, Math.max(9, bw * o.at), 9, 4.5);
  g.fill();
  g.fillStyle = look.ink;
  g.beginPath();
  g.arc(bx + bw * o.at, by + 4.5, 11, 0, TAU);
  g.fill();
  for (const m of o.marks ?? []) {
    g.fillStyle = alpha(look.ink, 0.55);
    g.fillRect(bx + bw * m.at - 1, by + 16, 2, 8);
    txt(f, m.label, bx + bw * m.at, y + 114, 23, look.soft, {
      align: m.at < 0.04 ? "left" : m.at > 0.96 ? "right" : "center",
      weight: 700,
    });
  }
  g.restore();
}

/** Rows of a color and what it means. */
export function key(
  f: Frame,
  t: number,
  rows: { color: string; label: string; note?: string }[],
  o: { x?: number; y?: number; name?: string; w?: number } = {},
) {
  if (f.bare || !rows.length) return;
  const { g, look } = f;
  const row = 50;
  const w = o.w ?? 420;
  const h = rows.length * row + (o.name ? 78 : 34);
  const x = o.x ?? f.w - SAFE.x - w;
  const y = o.y ?? f.h - SAFE.bottom - h;
  const k = ramp(0.7, 1.3, t);
  if (k <= 0) return;
  g.save();
  g.globalAlpha *= k;
  const slide = (1 - pop(k)) * 40;
  glass(f, x + slide, y, w, h, { r: 26 });
  if (o.name)
    txt(f, o.name.toUpperCase(), x + slide + 28, y + 46, 25, look.accent, {
      weight: 700,
      space: 3,
      max: w - 56,
    });
  rows.forEach((r, i) => {
    const q = ramp(0.95 + i * 0.08, 1.35 + i * 0.08, t);
    const ry = y + (o.name ? 66 : 18) + i * row;
    g.save();
    g.globalAlpha *= q;
    g.fillStyle = r.color;
    rr(g, x + slide + 28, ry + 6, 34 * back(q), 34, 9);
    g.fill();
    g.strokeStyle = "rgba(255,255,255,0.55)";
    g.lineWidth = 1.5;
    g.stroke();
    const nw = r.note ? wide(f, r.note, 30, { weight: 700 }) : 0;
    txt(f, r.label, x + slide + 80, ry + 34, 32, look.ink, {
      weight: 700,
      max: w - 112 - nw - (nw ? 14 : 0),
    });
    if (r.note)
      txt(f, r.note, x + slide + w - 28, ry + 34, 30, look.soft, {
        align: "right",
        weight: 700,
      });
    g.restore();
  });
  g.restore();
}

/** A number on the map's own scale, for a tag's underline. */
export const tint = (ink: Ink, v: number) => inkAt(ink, v);
export type { Colors, Ctx, Frame, Rect, Town };
export { easeIO, pop, ramp };
