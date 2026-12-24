import { CITIES } from "@/lib/geo/cities";
import { townsIn } from "@/lib/geo/towns";
import { latOf, lonOf } from "@/lib/radar/glide";
import { frame, sees, spanOf, spot, type Box, type Cam } from "../map/camera";
import type { Spot } from "./feeds";

/** How much country a map board shows. */
export const AREAS = [
  { id: "local", name: "Local", note: "About 110 miles across", miles: 110 },
  { id: "region", name: "Region", note: "About 340 miles across", miles: 340 },
  { id: "wide", name: "Several states", note: "About 950 miles", miles: 950 },
  { id: "usa", name: "Whole country", note: "The lower 48", miles: 0 },
] as const;
export type AreaId = (typeof AREAS)[number]["id"];

/** The lower 48 themselves, for framing. */
const LAND: Box = [...spot(-125.2, 49.8), ...spot(-66.4, 24.2)] as Box;

/** The camera a board settles on. `left`: pixels its panel takes off the left side. */
export function aim(
  area: AreaId,
  place: Spot,
  w: number,
  h: number,
  o: { left?: number; tilt?: number } = {},
): Cam {
  const tall = h > w;
  const left = tall ? 0 : (o.left ?? 0);
  const tilt = o.tilt ?? 11;
  if (area === "usa")
    return frame(
      LAND,
      w,
      h,
      tall
        ? { left: 30, right: 30, top: 330, bottom: 260 }
        : { left: 60 + left, right: 60, top: 150, bottom: 70 },
      0,
    );
  const miles = AREAS.find((a) => a.id === area)!.miles * (tall ? 0.66 : 1);
  const [x, y] = spot(place.lon, place.lat);
  return {
    x,
    y,
    span: spanOf(miles, place.lat),
    tilt,
    turn: 0,
    ox: left ? left / w / 2 : tall ? 0 : 0.045,
    oy: tall ? 0.02 : 0.025,
  };
}

export type Town = {
  name: string;
  st: string;
  lat: number;
  lon: number;
  pop: number;
  main?: boolean;
};
export const degreesOf = (b: Box): [number, number, number, number] => [
  lonOf(b[0]),
  latOf(b[3]),
  lonOf(b[2]),
  latOf(b[1]),
];
/** The towns a view has, biggest first, the show's own place at the front. */
export async function townsFor(view: Box, place: Spot): Promise<Town[]> {
  const [w, s, e, n] = degreesOf(view);
  const near = e - w < 9 ? await townsIn([w, s, e, n]).catch(() => null) : null;
  const all: Town[] = (near?.length ? near : CITIES).filter(
    (t) => t.lat > s && t.lat < n && t.lon > w && t.lon < e,
  );
  const name = place.label.split(",")[0].trim();
  const st = /,\s*([A-Z]{2})\b/.exec(place.label)?.[1] ?? "";
  const main: Town = {
    name,
    st,
    lat: place.lat,
    lon: place.lon,
    pop: 1e9,
    main: true,
  };
  return [
    main,
    ...all
      .filter(
        (t) =>
          t.name !== name &&
          Math.hypot(t.lat - place.lat, t.lon - place.lon) > 0.02,
      )
      .sort((a, b) => b.pop - a.pop),
  ];
}
/** States a view touches, for the Census's close-up borders and the airports' measurements. */
export function statesOf(towns: Town[]) {
  const n = new Map<string, number>();
  for (const t of towns) if (t.st) n.set(t.st, (n.get(t.st) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).map(([s]) => s);
}
export const viewOf = (c: Cam, w: number, h: number) => sees(c, w / h);

export type Rect = { x: number; y: number; w: number; h: number };
/**
 * Which towns get a tag: the show's own first, then by size, each clear of the others, of the
 * edges and of the panels in `keep`.
 */
export function pickTowns<T extends { x: number; y: number }>(
  list: T[],
  o: {
    most: number;
    /** Room each tag needs. */
    w: number;
    h: number;
    keep: Rect[];
    edge: Rect;
  },
): T[] {
  const out: T[] = [];
  for (const t of list) {
    if (out.length >= o.most) break;
    const r = { x: t.x - o.w / 2, y: t.y - o.h * 0.62, w: o.w, h: o.h };
    if (
      r.x < o.edge.x ||
      r.y < o.edge.y ||
      r.x + r.w > o.edge.x + o.edge.w ||
      r.y + r.h > o.edge.y + o.edge.h
    )
      continue;
    if (o.keep.some((k) => over(k, r))) continue;
    if (out.some((q) => Math.abs(q.x - t.x) < o.w && Math.abs(q.y - t.y) < o.h))
      continue;
    out.push(t);
  }
  return out;
}
const over = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
