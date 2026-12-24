import { readMapConfig } from "@/features/map/config";
import { firstColor } from "@/features/map/styles/first";
import type { StyleId } from "@/features/map/styles/types";
import type { Colors } from "@/lib/colors/pick";
import { lobeAt, MAP_H, MAP_W, unprojectIn } from "@/lib/map/usAlbers";
import { pathPoints, type Feat, type GeoIn } from "./geoWork";
import type { SvgGeo } from "./svgGeo";

/**
 * The first drawing of a national map (bug 462): the country and the page's data on a plain
 * canvas, in the same projection and framing the real map opens with. It needs no map library,
 * no worker and no tiles, so the data shows the moment it lands; the real map then fades in
 * under shapes that are already in place.
 */
export type Box = { x: number; y: number; w: number };
export type Bounds = [[number, number], [number, number]];

/** The lower 48 with a little sea around it: where a national map opens. */
export const CONUS: Bounds = [
  [-125.5, 24],
  [-66, 49.8],
];
/** The margin around it, a share of the map's width so every drawing of it lines up. */
export const conusPad = (w: number) => w / 97.5;

/** Part of the pages' Albers canvas as west, south, east, north. */
export function boxBounds(v: Box): Bounds {
  const h = (v.w * MAP_H) / MAP_W;
  // Its corners belong with its middle: a frame around Texas has one over the Hawaii inset.
  const lobe = lobeAt(v.x + v.w / 2, v.y + h / 2);
  const q = [
    unprojectIn(lobe, v.x, v.y),
    unprojectIn(lobe, v.x + v.w, v.y),
    unprojectIn(lobe, v.x, v.y + h),
    unprojectIn(lobe, v.x + v.w, v.y + h),
  ];
  const lon = q.map((p) => p.lon);
  const lat = q.map((p) => p.lat);
  return [
    [Math.min(...lon), Math.min(...lat)],
    [Math.max(...lon), Math.max(...lat)],
  ];
}

const mx = (lon: number) => (lon + 180) / 360;
const my = (lat: number) =>
  (1 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / Math.PI) / 2;

/** The view MapLibre's `fitBounds` picks for a flat, north-up map. */
export type Cam = {
  x: number;
  y: number;
  /** The whole world's width in pixels at this zoom. */
  k: number;
  zoom: number;
  w: number;
  h: number;
};
export function camFor(
  [[w0, s], [e, n]]: Bounds,
  w: number,
  h: number,
  pad = 0,
) {
  const [x0, x1, y0, y1] = [mx(w0), mx(e), my(n), my(s)];
  const k = Math.min((w - pad * 2) / (x1 - x0), (h - pad * 2) / (y1 - y0));
  return {
    x: (x0 + x1) / 2,
    y: (y0 + y1) / 2,
    k,
    zoom: Math.log2(k / 512),
    w,
    h,
  } satisfies Cam;
}
/** The place under a point on the drawing. */
export function camPlace(c: Cam, px: number, py: number) {
  const x = c.x + (px - c.w / 2) / c.k;
  const y = c.y + (py - c.h / 2) / c.k;
  return {
    lon: x * 360 - 180,
    lat: (Math.atan(Math.exp((1 - 2 * y) * Math.PI)) * 360) / Math.PI - 90,
  };
}

/** Mercator x,y pairs. */
type Run = Float32Array;
type Size = (zoom: number) => number;
export type Item =
  | { t: "fill"; c: string; o: number; runs: Run[]; hatch?: boolean }
  | {
      t: "line";
      c: string;
      o: number;
      w: Size;
      runs: Run[];
      dash?: boolean;
      /** Only from this zoom in. */
      from?: number;
    }
  | { t: "dot"; at: Run; p: Record<string, string | number> }
  | { t: "text"; at: Run; p: Record<string, string | number | number[]> };

const run = (pts: number[][]): Run => {
  const r = new Float32Array(pts.length * 2);
  pts.forEach(([lon, lat], i) => {
    r[i * 2] = mx(lon);
    r[i * 2 + 1] = my(Math.max(-85, Math.min(85, lat)));
  });
  return r;
};
const runsOf = (d: string) => pathPoints(d).map((p) => run(p.pts));

/** Straight lines between stops, held flat past the ends (a map style's `interpolate`). */
const ramp =
  (...stops: [number, number][]): Size =>
  (z) => {
    if (z <= stops[0][0]) return stops[0][1];
    for (let i = 1; i < stops.length; i++) {
      const [z1, v1] = stops[i];
      const [z0, v0] = stops[i - 1];
      if (z <= z1) return v0 + ((v1 - v0) * (z - z0)) / (z1 - z0);
    }
    return stops[stops.length - 1][1];
  };
// The same curves as the map layers' (geoLayers.ts, svgLayers.ts).
const growGeo = ramp([3, 0.8], [6, 1], [9, 1.5], [12, 2.4]);
const growNat = ramp([3, 1], [6, 1.5], [10, 2.4]);
const between = (a: number, b: number) => ramp([3, a], [10, b]);

/** Tracks and warnings (`geoLayers.ts`), in the map's own layer order. */
export function listGeo(g: GeoIn): Item[] {
  const out: Item[] = [];
  const edges: Item[] = [];
  for (const f of g.fills ?? []) {
    const runs = runsOf(f.d);
    out.push({ t: "fill", c: f.fill, o: 0.5, runs });
    edges.push({
      t: "line",
      c: f.line,
      o: 0.92,
      w: (z) => f.lw * 0.9 * growGeo(z),
      runs,
    });
  }
  out.push(...edges);
  // Same color and weight, one stroke: a season is a handful of strokes, not thousands.
  const groups = new Map<string, { c: string; w: number; runs: Run[] }>();
  for (const l of g.lines ?? []) {
    const key = `${l.c}|${l.w}`;
    let at = groups.get(key);
    if (!at) groups.set(key, (at = { c: l.c, w: l.w, runs: [] }));
    at.runs.push(...runsOf(l.d));
  }
  const sets = [...groups.values()];
  for (const s of sets)
    out.push({
      t: "line",
      c: "#04060a",
      o: 0.55,
      w: (z) => s.w * growGeo(z) + 1.6,
      runs: s.runs,
      from: 4,
    });
  for (const s of sets)
    if (s.w >= 2.3)
      out.push({
        t: "line",
        c: s.c,
        o: 0.22,
        w: (z) => s.w * 2.4 * growGeo(z),
        runs: s.runs,
      });
  for (const s of sets)
    out.push({
      t: "line",
      c: s.c,
      o: 1,
      w: (z) => s.w * growGeo(z),
      runs: s.runs,
    });
  const line = (c: string, o: number, w: Size, runs: Run[]): Item => ({
    t: "line",
    c,
    o,
    w,
    runs,
  });
  for (const p of g.picked ?? []) {
    const runs = runsOf(p.d);
    if (p.fill)
      out.push(
        { t: "fill", c: p.c, o: 0.72, runs },
        line(p.c, 0.45, between(8, 14), runs),
        line("#ffffff", 1, between(1.6, 2.6), runs),
      );
    else
      out.push(
        line(p.c, 0.45, between(9, 16), runs),
        line("#ffffff", 0.95, between(4.4, 8), runs),
        line(p.c, 1, between(2.4, 5), runs),
      );
  }
  return out;
}

/** A page's own drawing, already read as geometry (`svgGeo.ts`). */
export function listVec(v: SvgGeo): Item[] {
  const out: Item[] = [];
  const rings = (f: Feat) =>
    (f.geometry.coordinates as number[][][][]).flat().map(run);
  for (const f of v.fills.features)
    out.push({
      t: "fill",
      c: String(f.properties.f),
      o: Number(f.properties.o),
      runs: rings(f),
    });
  for (const f of v.hatch.features)
    out.push({
      t: "fill",
      c: "#000",
      o: Number(f.properties.o),
      runs: rings(f),
      hatch: true,
    });
  for (const f of v.lines.features) {
    const { c, o, w, dash, bl } = f.properties;
    out.push({
      t: "line",
      c: String(c),
      o: Number(o) * (bl ? 0.6 : 1),
      w: (z) => Number(w) * growNat(z),
      runs: (f.geometry.coordinates as number[][][]).map(run),
      dash: dash === 1,
    });
  }
  for (const f of v.dots.features)
    out.push({
      t: "dot",
      at: run([f.geometry.coordinates as number[]]),
      p: f.properties,
    });
  for (const f of v.labels.features)
    out.push({
      t: "text",
      at: run([f.geometry.coordinates as number[]]),
      p: f.properties,
    });
  return out;
}

/** The country: its outline and state lines. */
export type Land = { nation: Run[]; states: Run[] };
export const landOf = (b: {
  nation: string;
  states: { d: string }[];
}): Land => ({
  nation: runsOf(b.nation),
  states: b.states.flatMap((s) => runsOf(s.d)),
});

/** Sea, land, state lines and coast of each basemap, from its own editable colors. */
const PAPER: Record<StyleId, [string, string, string, string]> = {
  "vip-gold": ["vip:water", "vip:hypso:1", "vip:state", "vip:accent"],
  "golden-slate": ["slate:water", "slate:land", "slate:state", "slate:accent"],
  "data-glass": ["glass:water", "glass:land", "glass:state", "glass:accent"],
  "satellite-3d": ["goes:bg", "lights:land", "sat:state", "sat:accent"],
  "satellite-night": ["goes:bg", "lights:land", "sat:state", "sat:accent"],
  "dot-matrix": ["dots:bg", "dots:land", "dots:state", "dots:accent"],
  "night-lights": ["lights:bg", "lights:land", "lights:state", "lights:accent"],
  goes: ["goes:bg", "lights:land", "goes:state", "goes:accent"],
  "storm-gray": ["gray:water", "gray:relief:0", "gray:state", "gray:shore"],
  titanium: ["titan:deep:1", "titan:relief:0", "titan:state", "titan:coast"],
  "true-earth": ["earth:bg", "golden:relief:0", "earth:state", "earth:nation"],
  "paper-relief": ["paper:water", "paper:land", "paper:state", "paper:shore"],
  "golden-hour": [
    "golden:water",
    "golden:relief:0",
    "golden:state",
    "golden:state",
  ],
};
export function paperOf(style: StyleId, own?: Colors) {
  const colors = own ?? readMapConfig().colors;
  const [sea, land, state, coast] = PAPER[style].map((k) =>
    firstColor(colors, `map:${k}`),
  );
  return { sea, land, state, coast };
}

/**
 * The same first drawing as an SVG file, for a page to send with its HTML: the data is on
 * screen before any of the app's code has run. Lines keep their screen width at any size, and
 * each shape is written once however many strokes it gets.
 */
export function quickSvg(
  cam: Cam,
  paper: ReturnType<typeof paperOf>,
  land: Land,
  items: Item[],
) {
  const { k, w, h } = cam;
  const ox = w / 2 - cam.x * k;
  const oy = h / 2 - cam.y * k;
  const n = (v: number) => Math.round(v * 10) / 10;
  const defs: string[] = [];
  const ids = new Map<Run[], number>();
  /** Writes a shape once and returns its id; points a hair apart only make the file bigger. */
  const shape = (runs: Run[], near: number) => {
    const had = ids.get(runs);
    if (had !== undefined) return had;
    let d = "";
    for (const r of runs) {
      let [x, y] = [n(r[0] * k + ox), n(r[1] * k + oy)];
      d += `M${x} ${y}`;
      let first = true;
      for (let i = 2; i < r.length; i += 2) {
        const [a, b] = [n(r[i] * k + ox), n(r[i + 1] * k + oy)];
        // A line's last point always stays, or a short track would be left out.
        if (i < r.length - 2 && Math.abs(a - x) + Math.abs(b - y) < near)
          continue;
        const [dx, dy] = [n(a - x), n(b - y)];
        d += `${first ? "l" : dx < 0 ? "" : " "}${dx}${dy < 0 ? "" : " "}${dy}`;
        first = false;
        [x, y] = [a, b];
      }
    }
    ids.set(runs, defs.length);
    defs.push(
      `<path id="s${defs.length}" d="${d}" vector-effect="non-scaling-stroke"/>`,
    );
    return defs.length - 1;
  };
  const line = (id: number, c: string, width: number, o: number) =>
    `<use href="#s${id}" fill="none" stroke="${c}" stroke-width="${n(width)}" stroke-opacity="${o}"/>`;
  const nation = shape(land.nation, 1.8);
  const body =
    line(nation, paper.coast, 7, 0.16) +
    `<use href="#s${nation}" fill="${paper.land}"/>` +
    items
      .map((it) =>
        it.t === "line" && !(it.from && cam.zoom < it.from)
          ? line(shape(it.runs, 0.8), it.c, it.w(cam.zoom), it.o)
          : it.t === "fill" && !it.hatch
            ? `<use href="#s${shape(it.runs, 0.8)}" fill="${it.c}" fill-opacity="${it.o}" fill-rule="evenodd"/>`
            : "",
      )
      .join("") +
    line(shape(land.states, 1.8), paper.state, 0.7, 0.6) +
    line(nation, paper.coast, 1, 0.85);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" stroke-linecap="round" stroke-linejoin="round">` +
    `<defs>${defs.join("")}</defs><rect width="${w}" height="${h}" fill="${paper.sea}"/>${body}</svg>`
  );
}

function hatch(g: CanvasRenderingContext2D) {
  const n = 8;
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const p = c.getContext("2d");
  if (!p) return "rgba(0,0,0,0.35)";
  p.strokeStyle = "rgba(0,0,0,0.6)";
  p.lineWidth = 1.6;
  p.beginPath();
  for (const o of [-n, 0, n]) {
    p.moveTo(o, n);
    p.lineTo(o + n, 0);
  }
  p.stroke();
  return g.createPattern(c, "repeat") ?? "rgba(0,0,0,0.35)";
}

/** Draws the country and the page's shapes; `g` is already scaled to CSS pixels. */
export function drawQuick(
  g: CanvasRenderingContext2D,
  cam: Cam,
  paper: ReturnType<typeof paperOf>,
  land: Land | null,
  items: Item[],
) {
  const { k, w, h } = cam;
  const ox = w / 2 - cam.x * k;
  const oy = h / 2 - cam.y * k;
  const trace = (runs: Run[]) => {
    g.beginPath();
    for (const r of runs) {
      g.moveTo(r[0] * k + ox, r[1] * k + oy);
      for (let i = 2; i < r.length; i += 2)
        g.lineTo(r[i] * k + ox, r[i + 1] * k + oy);
    }
  };
  g.globalAlpha = 1;
  g.fillStyle = paper.sea;
  g.fillRect(0, 0, w, h);
  g.lineJoin = g.lineCap = "round";
  if (land) {
    trace(land.nation);
    g.strokeStyle = paper.coast;
    g.globalAlpha = 0.16;
    g.lineWidth = 7;
    g.stroke();
    g.globalAlpha = 1;
    g.fillStyle = paper.land;
    g.fill();
  }
  for (const it of items) {
    if (it.t === "fill") {
      trace(it.runs);
      g.globalAlpha = it.o;
      g.fillStyle = it.hatch ? hatch(g) : it.c;
      g.fill("evenodd");
    } else if (it.t === "line") {
      if (it.from && cam.zoom < it.from) continue;
      trace(it.runs);
      const width = it.w(cam.zoom);
      g.globalAlpha = it.o;
      g.strokeStyle = it.c;
      g.lineWidth = width;
      g.setLineDash(it.dash ? [width * 2, width * 2.5] : []);
      g.lineCap = it.dash ? "butt" : "round";
      g.stroke();
      g.setLineDash([]);
      g.lineCap = "round";
    }
  }
  if (land) {
    // Borders over the data, as on the real map.
    trace(land.states);
    g.globalAlpha = 0.6;
    g.strokeStyle = paper.state;
    g.lineWidth = 0.7;
    g.stroke();
    trace(land.nation);
    g.globalAlpha = 0.85;
    g.strokeStyle = paper.coast;
    g.lineWidth = 1;
    g.stroke();
  }
  for (const it of items) {
    if (it.t !== "dot" && it.t !== "text") continue;
    const x = it.at[0] * k + ox;
    const y = it.at[1] * k + oy;
    if (x < -40 || y < -40 || x > w + 40 || y > h + 40) continue;
    const n = (key: string) => Number(it.p[key]) || 0;
    if (it.t === "dot") {
      g.beginPath();
      g.arc(x, y, n("r"), 0, Math.PI * 2);
      g.globalAlpha = n("fo");
      g.fillStyle = String(it.p.f);
      g.fill();
      if (!n("so")) continue;
      g.globalAlpha = n("so");
      g.strokeStyle = String(it.p.s);
      g.lineWidth = n("sw");
      g.stroke();
      continue;
    }
    const z = n("z");
    const [dx, dy] = it.p.off as number[];
    const at: [string, number, number] = [
      String(it.p.t),
      x + dx * z,
      y + (dy + 0.32) * z,
    ];
    g.font = `${it.p.fw || 700} ${z}px ${it.p.ff || "sans-serif"}`;
    g.textAlign = String(it.p.a) as CanvasTextAlign;
    g.textBaseline = "middle";
    if (n("hw")) {
      g.globalAlpha = n("o") * (Number(it.p.ho ?? 1) || 0);
      g.strokeStyle = String(it.p.h);
      g.lineWidth = n("hw") * 2;
      g.strokeText(...at);
    }
    g.globalAlpha = n("o");
    g.fillStyle = String(it.p.c);
    g.fillText(...at);
  }
  g.globalAlpha = 1;
}
