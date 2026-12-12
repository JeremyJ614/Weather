import { unproject } from "@/lib/map/usAlbers";

/**
 * Severe Weather History's tracks and warnings as real map geometry (upgrade list A2). The
 * server hands every shape over as an SVG path on the 975×610 national canvas; on a real
 * basemap we turn those back into longitude and latitude so the map can draw them itself, sharp
 * at any zoom, instead of laying one picture over it. Pure functions: they run in
 * `geo.worker.ts`, or on the page when workers are unavailable.
 */
export type LineIn = { d: string; c: string; w: number };
export type FillIn = { d: string; fill: string; line: string; lw: number };
export type PickIn = { d: string; c: string; fill?: boolean };
export type GeoIn = { lines?: LineIn[]; fills?: FillIn[]; picked?: PickIn[] };

type Props = Record<string, string | number>;
export type Feat = {
  type: "Feature";
  properties: Props;
  geometry: { type: "MultiLineString" | "MultiPolygon"; coordinates: unknown };
};
export type FC = { type: "FeatureCollection"; features: Feat[] };
export type GeoOut = {
  lines: FC;
  fills: FC;
  pickLines: FC;
  pickFills: FC;
};

const TOKEN = /([ML])(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)|Z/g;
const r5 = (n: number) => Math.round(n * 1e5) / 1e5;

/** A canvas path ("M1 2L3 4Z") as lists of [longitude, latitude] points. */
export function pathPoints(d: string): { pts: number[][]; closed: boolean }[] {
  const out: { pts: number[][]; closed: boolean }[] = [];
  let cur: number[][] | null = null;
  TOKEN.lastIndex = 0;
  for (let m = TOKEN.exec(d); m; m = TOKEN.exec(d)) {
    if (m[0] === "Z") {
      if (cur) out.push({ pts: cur, closed: true });
      cur = null;
      continue;
    }
    const { lon, lat } = unproject(+m[2], +m[3]);
    if (m[1] === "M" && cur) out.push({ pts: cur, closed: false });
    if (m[1] === "M" || !cur) cur = [];
    cur.push([r5(lon), r5(lat)]);
  }
  if (cur) out.push({ pts: cur, closed: false });
  return out;
}

const line = (d: string, p: Props): Feat | null => {
  const parts = pathPoints(d)
    .map((r) => r.pts)
    .filter((p) => p.length >= 2);
  return parts.length
    ? {
        type: "Feature",
        properties: p,
        geometry: { type: "MultiLineString", coordinates: parts },
      }
    : null;
};
const area = (d: string, p: Props): Feat | null => {
  const rings = pathPoints(d)
    .filter((r) => r.pts.length >= 3)
    .map((r) => [[...r.pts, r.pts[0]]]);
  return rings.length
    ? {
        type: "Feature",
        properties: p,
        geometry: { type: "MultiPolygon", coordinates: rings },
      }
    : null;
};
const fc = (f: (Feat | null)[]): FC => ({
  type: "FeatureCollection",
  features: f.filter((x): x is Feat => x !== null),
});

export function toGeoJson(g: GeoIn): GeoOut {
  const picked = g.picked ?? [];
  return {
    // Draw order is feature order: the page sends the weakest first.
    lines: fc((g.lines ?? []).map((l) => line(l.d, { c: l.c, w: l.w }))),
    fills: fc(
      (g.fills ?? []).map((p) => area(p.d, { f: p.fill, l: p.line, lw: p.lw })),
    ),
    pickLines: fc(
      picked.filter((p) => !p.fill).map((p) => line(p.d, { c: p.c, w: 2.4 })),
    ),
    pickFills: fc(
      picked.filter((p) => p.fill).map((p) => area(p.d, { c: p.c })),
    ),
  };
}
