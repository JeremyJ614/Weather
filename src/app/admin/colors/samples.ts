import { inColors } from "@/lib/colors/cv";
import type { Group } from "@/lib/colors/registry";
import { KIND_TITLE, levelIndex, probStep, type Kind } from "@/lib/colors/spc";
import { outageKey } from "@/lib/hazards/outages";
import { geoPath, linePath, type Geometry } from "@/lib/map/geo";
import { project } from "@/lib/map/usAlbers";
import { hazardKind } from "@/lib/hazards/style";
import { tierOf } from "@/lib/tropical/style";
import { COLOR as WARN } from "@/lib/warnings/style";
import {
  FIELD_BANDS,
  OUTDOOR_BANDS,
  OUTMAP_BANDS,
  type FieldId,
} from "@/lib/engines/colors";

/**
 * What the color editor's previews draw (Fix-It List #17, W7): real archived days, each chosen
 * so every color in its group shows at once, and today's own maps. Every shape carries its color
 * key, so an edit shows before it is saved. The files in /public/samples were cut down from
 * public NOAA and Drought Monitor archives; see docs/04-DECISIONS.md.
 */
export type Shape = {
  /** Its color key; `#rrggbb` when a live map drew it in a color the group doesn't have. */
  k: string;
  d: string;
  /** An outlook's risk area: solid fill and strong edge, `sig` hatched, `dashed` for thunder. */
  risk?: boolean;
  sig?: boolean;
  dashed?: boolean;
  /** Fill opacity; a line has none. */
  o?: number;
  /** Line width in screen pixels; set for lines. */
  w?: number;
};
export type Dot = { k: string; x: number; y: number; r: number };
export type View = { x: number; y: number; w: number };
export type Sample = {
  /** The graphic's title and the line under it. */
  head: string;
  sub?: string;
  /** Top right: when it was issued or is valid. */
  issued?: string;
  /** Whose data it is, under the logo. */
  source?: string;
  /** What to say when nothing is drawn today. */
  note?: string;
  /** Label the bigger towns when the map is framed on a region (on unless the map is busy). */
  cities?: boolean;
  view?: View;
  /** Drawn clipped to the US (land products). */
  under: Shape[];
  /** Drawn over the states, unclipped (oceans, tracks). */
  over: Shape[];
  dots: Dot[];
  /** Numbered markers (x, y on the canvas) whose key list doubles as the legend. */
  marks?: { k: string; label: string; x: number; y: number }[];
};

const json = <T>(url: string) =>
  fetch(inColors(url)).then((r) =>
    r.ok ? (r.json() as Promise<T>) : Promise.reject(),
  );

/**
 * A square frame around some shapes, never tighter than `min` canvas units across; the whole
 * country when they fill most of it.
 */
export function frame(paths: string[], min = 250): View | undefined {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const d of paths)
    for (const m of d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)) {
      const [x, y] = [Number(m[1]), Number(m[2])];
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  if (!(x1 > x0)) return undefined;
  // Room at the top and bottom for the title card and the key, with the shapes between them.
  const w = Math.max(min, (x1 - x0) * 1.16, (y1 - y0) * 1.7);
  if (w > 820) return undefined;
  return {
    x: (x0 + x1) / 2 - w / 2,
    y: (y0 + y1) / 2 - w * 0.035 - (w * 305) / 975,
    w,
  };
}

const CAT = ["TSTM", "MRGL", "SLGT", "ENH", "MDT", "HIGH"];
type SpcFeat = { label: string; geometry: Geometry };
/** Which categorical contour is each palette's first level, for the maps SPC's own don't fill. */
const FROM: Partial<Record<Kind, number>> = {
  hailLikelihood: 1,
  windLikelihood: 1,
  tornadoIntensity: 2,
  windIntensity: 2,
  hailIntensity: 3,
};

/**
 * The High Risk of 15 March 2025, framed on the Deep South like the outlook graphic the owner
 * sent. The overview, the tornado chances and the probability scale are that day's real
 * outlook; the others show each of their levels in its shapes, and say so.
 */
async function spc(kind: Kind | "prob"): Promise<Sample> {
  const j = await json<{ cat: SpcFeat[]; torn: SpcFeat[] }>(
    "/samples/spc-20250315.json",
  );
  const from = kind === "prob" ? undefined : FROM[kind];
  const level = (label: string): number | null => {
    if (kind === "prob") return probStep(label, false);
    if (kind === "cat") return levelIndex("cat", false, label);
    if (kind === "tornadoLikelihood") return levelIndex("torn", false, label);
    const i = CAT.indexOf(label) - from!;
    return i < 0 ? null : i;
  };
  const under = (kind === "tornadoLikelihood" ? j.torn : j.cat).flatMap((f) => {
    const i = level(f.label);
    const d = i === null ? "" : geoPath(f.geometry, 0.25, 1);
    if (i === null || !d) return [];
    return [
      {
        k: kind === "prob" ? `prob:${i}` : `spc:${kind}:${i}`,
        d,
        risk: true,
        dashed: kind === "cat" ? i === 0 : kind === "prob" && i === 1,
        sig: /Intensity$/.test(kind) && i > 0,
      },
    ];
  });
  return {
    head:
      kind === "cat"
        ? "Severe Weather Outlook"
        : kind === "prob"
          ? "Severe Weather Probability"
          : KIND_TITLE[kind],
    sub:
      from === undefined
        ? "15 March 2025"
        : "Example in 15 March 2025's shapes",
    issued:
      from === undefined ? "Issued 15 March 2025 at 11:34 AM CDT" : undefined,
    source: "NOAA SPC",
    view: { x: 492, y: 346, w: 285 },
    under,
    over: [],
    dots: [],
  };
}

/** An engine's bands, nested in the shapes of SPC's 6 May 2024 contours so every band shows. */
async function engineAreas(id: string, n: number): Promise<Sample> {
  const j = await json<{ features: SpcFeat[] }>("/samples/spc-20240506.json");
  const from = CAT.length - n;
  const under = j.features.flatMap((f) => {
    const i = CAT.indexOf(f.label) - from;
    const d = i >= 0 ? geoPath(f.geometry, 0.4, 2) : "";
    return d ? [{ k: `engine:${id}:${i}`, d, risk: true }] : [];
  });
  return {
    head: "",
    sub: "Example areas",
    source: "StormSync engines",
    view: frame(under.slice(1).map((u) => u.d)),
    under,
    over: [],
    dots: [],
  };
}

async function tornadoes(): Promise<Sample> {
  const j = await json<{ tracks: { ef: string; c: number[][] }[] }>(
    "/samples/tornadoes-20110427.json",
  );
  const n = (ef: string) => (ef === "EFU" ? -1 : Number(ef[2]));
  return {
    head: "Tornado Tracks",
    sub: "27 April 2011 Super Outbreak",
    source: "NOAA surveys",
    view: { x: 548, y: 330, w: 240 },
    under: [],
    over: j.tracks
      .sort((a, b) => n(a.ef) - n(b.ef))
      .map((t) => ({
        k: `ef:${t.ef}`,
        d: linePath({ type: "LineString", coordinates: t.c }, 0.05),
        w: 1.6 + Math.max(0, n(t.ef)) * 0.7,
      }))
      .filter((s) => s.d),
    dots: [],
  };
}

/** Warnings of the 26–28 April 2024 outbreak, outlined by their strongest impact tag. */
async function warnTags(): Promise<Sample> {
  const j = await json<{
    warnings: { k: "TO" | "SV" | "FF"; t?: string; c: number[][] }[];
  }>("/samples/warnings-20240426.json");
  const name = {
    TO: "Tornado Warning",
    SV: "Severe Thunderstorm Warning",
    FF: "Flash Flood Warning",
  };
  const rank = { FF: 0, SV: 1, TO: 2 };
  const ws = j.warnings.sort((a, b) => rank[a.k] - rank[b.k]);
  const shape = (c: number[][]) =>
    geoPath({ type: "Polygon", coordinates: [c] }, 0.4);
  return {
    head: "Warnings by Impact Tag",
    sub: "26–28 April 2024",
    source: "NWS",
    cities: false,
    view: { x: 360, y: 150, w: 330 },
    under: ws.map((w) => ({ k: `warn:${name[w.k]}`, d: shape(w.c), o: 0.45 })),
    over: ws
      .filter((w) => w.t)
      .map((w) => ({ k: `warntag:${w.t}`, d: shape(w.c), w: 1.8 }))
      .filter((s) => s.d),
    dots: [],
  };
}

type Base = {
  states: { id: string; d: string }[];
  labels: { abbr: string; x: number; y: number }[];
};
const OFFSHORE = new Set(["AK", "HI", "PR", "DC"]);
const WARN_KINDS = Object.keys(WARN);
const WARN_MAPS = 3;

/**
 * Every Warnings-map color on the Severe Weather History map, a third per map: each warning
 * type fills one state, picked evenly across the country (west to east in bands, north to
 * south), with a numbered marker that matches the legend.
 */
async function warnMap(part: number): Promise<Sample> {
  const b = await json<Base>("/api/maps/base");
  const at = new Map(b.labels.map((l) => [l.abbr, l]));
  const per = Math.ceil(WARN_KINDS.length / WARN_MAPS);
  const kinds = WARN_KINDS.slice(part * per, (part + 1) * per);
  // Serpentine order through four bands, so neighbors in the list are neighbors on the map.
  const states = b.states
    .filter((st) => !OFFSHORE.has(st.id) && at.has(st.id))
    .map((st) => ({ ...st, ...at.get(st.id)! }));
  const ys = states.map((st) => st.y).sort((a, c) => a - c);
  const band = (y: number) =>
    Math.min(3, Math.floor((ys.indexOf(y) / ys.length) * 4));
  states.sort((a, c) => {
    const ba = band(a.y);
    const bc = band(c.y);
    return ba !== bc ? ba - bc : ba % 2 ? c.x - a.x : a.x - c.x;
  });
  const picked = kinds.map(
    (k, i) =>
      [
        k,
        states[Math.floor(((i + 0.5) * states.length) / kinds.length)],
      ] as const,
  );
  const first = part * per + 1;
  return {
    head: `Warning Colors ${first}–${first + kinds.length - 1}`,
    sub: `One state each, ${WARN_KINDS.length} in all`,
    source: "NWS",
    under: picked.map(([k, st]) => ({ k: `warn:${k}`, d: st.d, o: 0.85 })),
    over: [],
    dots: [],
    marks: picked.map(([k, st], i) => ({
      k: `warn:${k}`,
      label: `${first + i}. ${k}`,
      x: st.x,
      y: st.y,
    })),
  };
}

/** Groups whose colors are spread over several example maps, picked with chips. */
export function samplesFor(
  id: string,
): { label: string; load: () => Promise<Sample> }[] | null {
  if (id !== "warnings") return null;
  return Array.from({ length: WARN_MAPS }, (_, i) => ({
    label: `Map ${i + 1}`,
    load: () => warnMap(i),
  }));
}

async function drought(): Promise<Sample> {
  const j = await json<{ features: { dm: number; geometry: Geometry }[] }>(
    "/samples/usdm-20220816.json",
  );
  return {
    head: "U.S. Drought Monitor",
    sub: "16 August 2022",
    source: "NDMC · USDA · NOAA",
    under: j.features
      .map((f) => ({ k: `usdm:${f.dm}`, d: geoPath(f.geometry, 0.6), o: 0.9 }))
      .filter((s) => s.d),
    over: [],
    dots: [],
  };
}

async function fire(): Promise<Sample> {
  const [j, live] = await Promise.all([
    json<{ features: { key: string; geometry: Geometry }[] }>(
      "/samples/fire.json",
    ),
    json<{
      features: {
        geometry: { coordinates: number[] };
        properties: { contain?: string; r?: number };
      }[];
    }>("/api/fire/map?layer=fires").catch(() => ({ features: [] })),
  ]);
  const order = ["ELEV", "CRIT", "EXTM", "IsoDryT", "SctDryT"];
  return {
    head: "Fire Weather Outlook",
    sub: "7 Apr 2022 and 17 Aug 2020, with today's fires",
    source: "NOAA SPC · NIFC",
    under: j.features
      .sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key))
      .map((f) => ({
        k: `fire:${f.key}`,
        d: geoPath(f.geometry, 0.6),
        o: f.key.endsWith("DryT") ? 0.6 : 0.85,
      }))
      .filter((s) => s.d),
    over: [],
    dots: live.features
      .filter((f) => f.properties.contain)
      .map((f) => ({
        k: `fire:contain:${f.properties.contain}`,
        ...project(f.geometry.coordinates[0], f.geometry.coordinates[1]),
        r: Math.min(6, (f.properties.r ?? 4) * 0.45),
      })),
  };
}

async function hazards(): Promise<Sample> {
  const j = await json<{
    features: { geometry: Geometry; properties: { label?: string } }[];
  }>("/api/hazards/map?layer=cpc");
  return {
    head: "Hazards Outlook",
    sub: "The kinds in today's outlook",
    source: "NOAA CPC",
    under: j.features
      .map((f) => ({
        k: `haz:${hazardKind(String(f.properties.label ?? ""))}`,
        d: geoPath(f.geometry, 0.6),
        o: 0.55,
      }))
      .filter((s) => s.d),
    over: [],
    dots: [],
  };
}

/** Canvas points of a circle `nm` nautical miles around a spot. */
const circle = (lat: number, lon: number, nm: number) =>
  Array.from({ length: 28 }, (_, i) => {
    const a = (i / 28) * 2 * Math.PI;
    return project(
      lon + ((nm / 60) * Math.cos(a)) / Math.cos((lat * Math.PI) / 180),
      lat + (nm / 60) * Math.sin(a),
    );
  });

/** Convex hull (monotone chain), counter-clockwise on screen. */
function hull(p: { x: number; y: number }[]) {
  const s = [...p].sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (
    o: { x: number; y: number },
    a: { x: number; y: number },
    b: { x: number; y: number },
  ) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (pts: typeof s) => {
    const h: typeof s = [];
    for (const q of pts) {
      while (h.length >= 2 && cross(h[h.length - 2], h[h.length - 1], q) <= 0)
        h.pop();
      h.push(q);
    }
    return h.slice(0, -1);
  };
  return [...half(s), ...half([...s].reverse())];
}

const pathOf = (pts: { x: number; y: number }[], close = true) =>
  pts
    .map((q, i) => `${i ? "L" : "M"}${q.x.toFixed(1)} ${q.y.toFixed(1)}`)
    .join("") + (close ? "Z" : "");

const ring = (lat: number, lon: number, rx: number, ry: number) =>
  pathOf(
    Array.from({ length: 36 }, (_, i) => {
      const a = (i / 36) * 2 * Math.PI;
      return project(lon + rx * Math.cos(a), lat + ry * Math.sin(a));
    }),
  );

/** Florida and Georgia coast, south to north, for the example watches and warnings. */
const WEST = [
  [25.14, -80.92],
  [25.86, -81.39],
  [26.14, -81.8],
  [26.33, -81.85],
  [26.7, -82.25],
  [27.1, -82.46],
  [27.6, -82.75],
  [28.15, -82.8],
  [28.95, -82.75],
  [29.14, -83.04],
  [29.33, -83.16],
  [29.7, -83.45],
  [30.06, -83.98],
  [29.92, -84.37],
  [29.73, -84.88],
  [29.67, -85.22],
];
const EAST = [
  [25.25, -80.4],
  [25.77, -80.13],
  [26.12, -80.1],
  [26.7, -80.03],
  [27.2, -80.17],
  [27.47, -80.3],
  [27.86, -80.45],
  [28.4, -80.6],
  [29.23, -81.01],
  [29.65, -81.2],
  [30.24, -81.38],
  [30.71, -81.44],
  [31.31, -81.3],
  [32.03, -80.85],
  [32.5, -80.3],
];
const coast = (pts: number[][], a: number, b: number) =>
  pathOf(
    pts.slice(a, b + 1).map(([lat, lon]) => project(lon, lat)),
    false,
  );

async function tropical(): Promise<Sample> {
  const j = await json<{
    points: { t: string; lat: number; lon: number; kt: number }[];
  }>("/samples/milton-2024.json");
  const pts = j.points;
  const over: Shape[] = [];
  // Outlook areas first, so the storm sits on top.
  over.push(
    { k: "trop:risk:low", d: ring(25.4, -87.4, 1.6, 1.0), o: 0.3 },
    { k: "trop:risk:medium", d: ring(32.2, -74.2, 1.9, 1.2), o: 0.3 },
    { k: "trop:risk:high", d: ring(24.3, -93.4, 2.0, 1.3), o: 0.3 },
  );
  for (const k of ["low", "medium", "high"])
    over.push({
      k: `trop:risk:${k}`,
      d: over.find((s) => s.k === `trop:risk:${k}`)!.d,
      w: 1.5,
    });
  // A cone the way NHC sizes one: circles that grow with lead time (2024 Atlantic sizes)
  // around the track from the morning Milton peaked, wrapped in one outline.
  const start = pts.findIndex((p) => p.t === "2024100812");
  const nm = [10, 26, 39, 53, 67, 81, 99];
  const cone = pathOf(
    hull(
      nm.flatMap((r, i) => {
        const p = pts[start + i * 2];
        return p ? circle(p.lat, p.lon, r) : [];
      }),
    ),
  );
  over.push(
    { k: "trop:cone", d: cone, o: 0.3 },
    { k: "trop:cone", d: cone, w: 1 },
  );
  over.push(
    { k: "trop:ww:TWR", d: coast(WEST, 0, 3), w: 4 },
    { k: "trop:ww:HWR", d: coast(WEST, 3, 10), w: 4 },
    { k: "trop:ww:HWA", d: coast(WEST, 10, 15), w: 4 },
    { k: "trop:ww:TWR", d: coast(EAST, 0, 4), w: 4 },
    { k: "trop:ww:HWR", d: coast(EAST, 4, 10), w: 4 },
    { k: "trop:ww:TWR", d: coast(EAST, 10, 12), w: 4 },
    { k: "trop:ww:TWA", d: coast(EAST, 12, 14), w: 4 },
  );
  const xy = pts.map((p) => project(p.lon, p.lat));
  for (let i = 1; i < pts.length; i++)
    over.push({
      k: `trop:${tierOf(pts[i - 1].kt).key}`,
      d: pathOf([xy[i - 1], xy[i]], false),
      w: 2.5,
    });
  return {
    head: "Hurricane Milton",
    sub: "October 2024, cone and areas drawn in",
    source: "NOAA NHC",
    view: { x: 450, y: 330, w: 530 },
    under: [],
    over,
    dots: pts.map((p, i) => ({
      k: `trop:${tierOf(p.kt).key}`,
      ...xy[i],
      r: 2.6,
    })),
  };
}

/**
 * The chase check video's colors (N1) on 17 May 2026, the outlook's A+ day: both targets with
 * their 50 mile rings, every tornado, wind and hail report, every warning by kind and the
 * surveyed tornado tracks, read through the video's own day feed (cached for good).
 */
async function chaseCheck(): Promise<Sample> {
  const d = await json<{
    targets: { lat: number; lon: number; place: string }[];
    reports: { la: number; lo: number; k: "t" | "w" | "h" }[];
    warnings: { k: "TO" | "SV" | "FF"; ring: [number, number][] }[];
    tracks: { pts: [number, number][] }[];
  }>("/api/tv/chase?day=2026-05-17&v=2");
  const KEY = { t: "tv:cv:tor", w: "tv:cv:wind", h: "tv:cv:hail" } as const;
  const WK = { TO: "tv:cv:wTO", SV: "tv:cv:wSV", FF: "tv:cv:wFF" } as const;
  const over: Shape[] = [];
  for (const w of [...d.warnings].sort(
    (a, b) => Number(a.k === "TO") - Number(b.k === "TO"),
  )) {
    const path = pathOf(w.ring.map(([x, y]) => project(x, y)));
    over.push({ k: WK[w.k], d: path, o: 0.18 }, { k: WK[w.k], d: path, w: 1 });
  }
  for (const tr of d.tracks)
    over.push({
      k: "tv:cv:survey",
      d: pathOf(
        tr.pts.map(([x, y]) => project(x, y)),
        false,
      ),
      w: 2.5,
    });
  d.targets.slice(0, 2).forEach((t, i) =>
    over.push({
      k: i ? "tv:cv:t2" : "tv:cv:t1",
      d: pathOf(circle(t.lat, t.lon, 43.4)),
      w: 2,
    }),
  );
  // The model's scan around the first target, and the tape to the storm closest to it.
  const t1 = d.targets[0];
  const off = (r: { la: number; lo: number }) =>
    Math.hypot(r.la - t1.lat, (r.lo - t1.lon) * 0.74);
  const by = t1 && [...d.reports].sort((a, b) => off(a) - off(b))[0];
  if (t1)
    over.push({
      k: "tv:cv:scan",
      d: pathOf(circle(t1.lat, t1.lon, 56)),
      w: 1.5,
    });
  if (by)
    over.push({
      k: "tv:cv:close",
      d: pathOf([project(t1.lon, t1.lat), project(by.lo, by.la)], false),
      w: 2.5,
    });
  // The storm clouds behind the numbers, up in the corner the day leaves free.
  const cloud: [number, number, number][] = [
    [44.6, -106.4, 88],
    [45.5, -104.4, 112],
    [44.9, -102.2, 96],
    [44.4, -104.2, 84],
  ];
  over.unshift(
    ...cloud.map(([la, lo, r]) => ({
      k: "tv:cv:sky",
      d: pathOf(circle(la, lo, r)),
      o: 0.4,
    })),
  );
  const marks = d.targets.slice(0, 2).map((t, i) => ({
    k: i ? "tv:cv:t2" : "tv:cv:t1",
    label: `Target ${i + 1} · ${t.place.replace(/^near /i, "")}`,
    ...project(t.lon, t.lat),
  }));
  return {
    head: "Chase Check",
    sub: "17 May 2026",
    source: "NOAA SPC · NWS",
    view: { x: 470, y: 170, w: 420 },
    under: [],
    over,
    dots: d.reports.map((r) => ({
      k: KEY[r.k],
      ...project(r.lo, r.la),
      r: r.k === "t" ? 3 : 2,
    })),
    marks,
  };
}

/**
 * The history globe's colors on the US map: the 2005 Atlantic season's real tracks (from the
 * globe's own IBTrACS files), Katrina as the picked storm, land, coastline and the equator's
 * color as the Tropic of Cancer guide.
 */
async function tropGlobe(): Promise<Sample> {
  const { loadTracks } = await import("@/features/tropical/history/data");
  const t = await loadTracks();
  const S = t.storms;
  const line = (i: number) =>
    linePath({
      type: "LineString",
      coordinates: Array.from({ length: S.n[i] }, (_, k) => {
        const p = S.o[i] + k;
        return [t.lon[p], t.lat[p]];
      }),
    } as Geometry);
  const season = [...Array(t.count).keys()].filter(
    (i) => S.y[i] === 2005 && S.b[i] === 0,
  );
  const katrina = season.find((i) => S.name[i] === "Katrina");
  const under: Shape[] = [
    { k: "trop:globe:land", d: "M0 0H1200V800H0Z", o: 1 },
  ];
  const over: Shape[] = [
    {
      k: "trop:globe:equator",
      d: linePath({
        type: "LineString",
        coordinates: [
          [-130, 23.4],
          [-60, 23.4],
        ],
      } as Geometry),
      w: 1,
    },
    ...season
      .filter((i) => i !== katrina)
      .map((i) => ({ k: "trop:globe:north", d: line(i), w: 1.2 })),
    ...(katrina === undefined
      ? []
      : [
          { k: "trop:globe:pick", d: line(katrina), w: 7 },
          { k: "trop:TD", d: line(katrina), w: 2 },
        ]),
  ];
  return {
    head: "2005 Atlantic Season",
    sub: "Katrina picked",
    source: "NOAA IBTrACS",
    under,
    over,
    dots: [],
  };
}

/** Rainfall risk levels in SPC's 15 March 2025 shapes: most days WPC draws only one or two. */
async function rainRisk(): Promise<Sample> {
  const s = await spc("hailLikelihood");
  return {
    ...s,
    head: "Excessive Rainfall Risk",
    source: "NOAA WPC",
    under: s.under.flatMap((u) => {
      const i = Number(u.k.split(":")[2]);
      return i ? [{ ...u, k: `ero:${i - 1}` }] : [];
    }),
  };
}

/** The example map for a group, or null when it has none. */
export function sampleFor(id: string): (() => Promise<Sample>) | null {
  const field = id.slice(7) as FieldId;
  if (id.startsWith("engine-") && field in FIELD_BANDS)
    return () => engineAreas(field, FIELD_BANDS[field].levels.length);
  if (id.startsWith("engine-") && field in OUTDOOR_BANDS)
    return () =>
      engineAreas(
        field,
        OUTDOOR_BANDS[field as keyof typeof OUTDOOR_BANDS].levels.length,
      );
  if (id === "engine-outmap")
    return () => engineAreas("outmap", OUTMAP_BANDS.labels.length);
  if (id.startsWith("spc-")) {
    const k = id.slice(4) as Kind;
    return k in KIND_TITLE ? () => spc(k) : null;
  }
  switch (id) {
    case "prob":
      return () => spc("prob");
    case "ero":
      return rainRisk;
    case "ef":
      return tornadoes;
    case "warntags":
      return warnTags;
    case "usdm":
      return drought;
    case "fire":
      return fire;
    case "hazards":
      return hazards;
    case "tropical":
      return tropical;
    case "engine-tor":
      return () => engineAreas(id.slice(7), 4);
    case "engine-surge":
    case "engine-firstT":
      return () => engineAreas(id.slice(7), 3);
    case "engine-prob":
      return () => engineAreas("prob", 5);
    case "trop-globe":
      return tropGlobe;
    case "tv-video-chase":
      return chaseCheck;
    case "engine-boundpt":
      return () => engineAreas(id.slice(7), 4);
    default:
      return null;
  }
}

const SPC_QUERY: Record<Kind, string> = {
  cat: "hazard=cat&intensity=0",
  tornadoLikelihood: "hazard=torn&intensity=0",
  tornadoIntensity: "hazard=torn&intensity=1",
  hailLikelihood: "hazard=hail&intensity=0",
  hailIntensity: "hazard=hail&intensity=1",
  windLikelihood: "hazard=wind&intensity=0",
  windIntensity: "hazard=wind&intensity=1",
};

/** Today's outlook on the same graphic, framed on its risk areas. */
async function spcToday(kind: Kind | "prob"): Promise<Sample> {
  const j = await json<{
    valid: string | null;
    note?: string | null;
    polys: { d: string; sig?: boolean; l: number }[];
  }>(
    kind === "prob"
      ? "/api/spc/probability?day=1"
      : `/api/spc/outlook?day=1&${SPC_QUERY[kind]}`,
  );
  const quiet = (l: number) =>
    kind === "cat" ? l === 0 : kind === "prob" && l === 1;
  const under = j.polys.map((p) => ({
    k: kind === "prob" ? `prob:${p.l}` : `spc:${kind}:${p.l}`,
    d: p.d,
    risk: true,
    sig: p.sig,
    dashed: quiet(p.l),
  }));
  return {
    head:
      kind === "cat"
        ? "Severe Weather Outlook"
        : kind === "prob"
          ? "Severe Weather Probability"
          : KIND_TITLE[kind],
    sub: new Date().toLocaleDateString("en-US", {
      day: "numeric",
      month: "long",
      year: "numeric",
    }),
    issued: j.valid ? `Valid ${j.valid}` : undefined,
    source: "NOAA SPC",
    note: j.note ?? undefined,
    view: frame(under.filter((u) => !u.dashed).map((u) => u.d)),
    under,
    over: [],
    dots: [],
  };
}

type Feed = {
  valid?: string | null;
  polys?: { c?: string; k?: string; d: string }[];
  dots?: { lat: number; lon: number; key: string }[];
  reports?: { lat: number; lon: number; kind: string }[];
};

/** A live map that draws a group's colors: its address, title, whose data, and the line under the title. */
type FeedOf = [url: string, head: string, source: string, sub?: string];
const FEEDS: Record<string, FeedOf[]> = {
  qpf: [["/api/maps/layer?p=t3", "Rainfall, Next 3 Days", "NOAA WPC"]],
  ero: [["/api/maps/layer?p=ero1", "Excessive Rainfall Risk", "NOAA WPC"]],
  cpc: [
    ["/api/maps/layer?p=610t", "6–10 Day Temperature", "NOAA CPC"],
    ["/api/maps/layer?p=610p", "6–10 Day Precipitation", "NOAA CPC"],
  ],
  drought: [["/api/maps/layer?p=dm", "Monthly Drought Outlook", "NOAA CPC"]],
  warnings: [["/api/warnings/map", "Active Warnings", "NWS"]],
  tropical: [["/api/tropical/preview", "Tropical Outlook", "NOAA NHC"]],
  climo: [
    ["/api/climo/preview", "Tornado Climatology", "NOAA SPC", "1950 to today"],
  ],
  lightning: [
    ["/api/lightning/preview", "Lightning Hotspots", "NOAA GLM", "Live"],
  ],
  sky: [["/api/sky/preview", "Stargazing", "NOAA NWS", "Tonight"]],
  shelters: [
    [
      "/api/disaster/shelters?preview=1",
      "Storm Shelters",
      "FEMA · local",
      "Open and registered",
    ],
  ],
  gauges: [
    [
      "/api/rivers/preview",
      "River Gauges",
      "NOAA NWPS",
      "At action stage or higher",
    ],
  ],
  replay: [
    ["/api/archive/preview", "Chase Replay", "NWS", "Greenfield, 21 May 2024"],
  ],
  reports: [["/api/reports?hours=48", "Storm Reports", "NWS", "Last 48 hours"]],
};
/** Engine groups with a live map (Weather Engines). */
const ENGINE_FEEDS = new Set(
  "tor rainbow outmap boundpt prob firstT surge blind pyrocb llj nst pyro tctor stp scp dcp ltg rwrap blizz ice mode hodo lake first sunset bound".split(
    " ",
  ),
);
/** Feeds whose areas are drawn as outlook graphics. */
const RISKY = new Set(["ero", "drought", "tropical"]);

/**
 * One live map as a sample. A shape that comes in a saved color is traced back to its key, by
 * the colors that were saved when it was asked for, so edits recolor it.
 */
async function live(
  group: Group,
  saved: Record<string, string>,
  [url, head, source, sub]: FeedOf,
): Promise<Sample> {
  const back = new Map(
    group.entries.map((e) => [(saved[e.key] ?? e.def).toLowerCase(), e.key]),
  );
  const j = await json<Feed>(url);
  const risk = RISKY.has(group.id) || group.id.startsWith("engine-");
  const shapes = (j.polys ?? []).map((p) => ({
    k: p.k ?? back.get(p.c?.toLowerCase() ?? "") ?? p.c ?? "#888888",
    d: p.d,
    ...(risk ? { risk } : { o: 0.8 }),
  }));
  return {
    head,
    sub: sub ?? (j.valid && j.valid !== "None" ? j.valid : "Now"),
    source,
    // Areas with their own keys may lie offshore (waterspouts, storms): never clipped to land.
    under: shapes.filter((_, i) => !j.polys![i].k),
    over: shapes.filter((_, i) => j.polys![i].k),
    dots: [
      ...(j.dots ?? []).map((d) => ({ ...project(d.lon, d.lat), k: d.key })),
      ...(j.reports ?? []).map((d) => ({
        ...project(d.lon, d.lat),
        k: `report:${d.kind}`,
      })),
    ].map((d) => ({ ...d, r: 3.2 })),
  };
}

/** WPC's odds of 4 inches of snow today, or of a quarter inch of ice when there is no snow. */
async function winterOdds(): Promise<Sample> {
  type Odds = {
    features: { geometry: Geometry; properties: { dn: number } }[];
  };
  const get = (kind: string) =>
    json<Odds>(`/api/winter/odds?day=1&kind=${kind}`);
  let [head, j] = ["Chance of 4 Inches of Snow", await get("snow4")];
  if (!j.features.length)
    [head, j] = ["Chance of a Quarter Inch of Ice", await get("ice")];
  const under = j.features
    .map((f) => ({
      k: `winter:prob:${f.properties.dn}`,
      d: geoPath(f.geometry, 0.4, 2),
      risk: true,
    }))
    .filter((x) => x.d);
  return {
    head,
    sub: "Today",
    source: "NOAA WPC",
    note: "WPC has no odds of heavy snow or ice drawn today.",
    under,
    over: [],
    dots: [],
  };
}

/** Counties without power now. */
async function outages(): Promise<Sample> {
  const j = await json<{
    updated: string;
    areas: { features: { geometry: Geometry; properties: { out: number } }[] };
  }>("/api/outages");
  return {
    head: "Power Outages",
    sub: "Customers out by county",
    issued: `Read ${new Date(j.updated).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}`,
    source: "The utilities",
    under: j.areas.features
      .map((f) => ({
        k: outageKey(f.properties.out),
        d: geoPath(f.geometry, 0.4, 0.5),
        o: 0.85,
      }))
      .filter((x) => x.d),
    over: [],
    dots: [],
  };
}

/** Today's maps for a group: usually one, two for CPC (temperature, precipitation). */
export function todayFor(
  group: Group,
  saved: Record<string, string>,
): { label: string; load: () => Promise<Sample> }[] {
  const { id } = group;
  const one = (load: () => Promise<Sample>) => [{ label: "Today", load }];
  if (id === "prob") return one(() => spcToday("prob"));
  if (id.startsWith("spc-") && id.slice(4) in KIND_TITLE)
    return one(() => spcToday(id.slice(4) as Kind));
  if (id === "winter") return one(winterOdds);
  if (id === "outage") return one(outages);
  if (id.startsWith("engine-") && ENGINE_FEEDS.has(id.slice(7)))
    return one(() =>
      live(group, saved, [
        `/api/engines/preview?e=${id.slice(7)}`,
        "",
        "StormSync engines",
      ]),
    );
  const feeds = FEEDS[id] ?? [];
  return feeds.map((f) => ({
    label: feeds.length > 1 ? f[1] : "Today",
    load: () => live(group, saved, f),
  }));
}
