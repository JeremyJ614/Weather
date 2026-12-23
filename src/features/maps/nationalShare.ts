import type { Map as MaplibreMap } from "maplibre-gl";
import { S, card, type Bare, type Tile } from "@/features/share/card";
import { SW } from "@/features/share/studio";
import { openStage, shareStyle, type Stage } from "@/features/share/stage";
import type { StyleId } from "@/features/map/styles/types";
import { lobeAt, unprojectIn } from "@/lib/map/usAlbers";
import { lit } from "@/lib/colors/lit";
import type { Warped } from "@/lib/map/albersWarp";
import { warpedUrl } from "@/lib/map/albersWarp";
import type { GeoIn } from "./geoWork";
import type { SvgGeo } from "./svgGeo";
import type { MapDetail, Swatch } from "./UsMap";

/**
 * The share picture of every national map (W5), in the owner's tall design: the page's name, a
 * lit dial with what the map says beside it, the data on the page's own basemap in the lit
 * frame, its scale, the numbers and a panel or two that explain it. Drawn when someone taps
 * Share; every number is one the page shows.
 */
export type Panel = { label: string; text?: string; bullets?: string[] };
export type Story = {
  /** The page's name, big along the top. */
  page: string;
  /** The dial: how full, what it reads, and the words over the headline. */
  dial: { frac: number; big: string; small: string; kicker: string };
  /** The headline beside the dial, in `color` when the data has one. */
  name: string;
  color?: string;
  body?: string;
  tiles?: Tile[] | (() => Promise<Tile[]>);
  panels?: Panel[];
  /** Risk areas to name the biggest cities of, highest level first. */
  where?: { areas: { d: string; level: number }[]; names: string[] };
  /** Frame the picture on these paths (a state's tornadoes), not the page's whole region. */
  fit?: string[];
  source: string;
};
export type NationalCard = {
  title: string;
  sub: string | null;
  legend: Swatch[];
  scale: boolean;
  active: string | null;
  story?: Story;
  details?: MapDetail[];
  /** The basemap, with what's drawn on it; or the app's own flat drawing. */
  map:
    | {
        style: StyleId;
        vec: SvgGeo | null;
        geo: GeoIn | null;
        pic: Warped | null;
        tilt: boolean;
        /** The part of the country the page is framed on; the lower 48 without it. */
        bounds?: Box;
      }
    | { flat: CanvasImageSource };
  /** Only the map, its title and its key (W18). */
  plain?: boolean;
};

type Box = [number, number, number, number];

/** Where a page's drawing is framed (its Albers viewBox), as a map box; none for the country. */
export function viewBox(v: { x: number; y: number; w: number; h?: number }) {
  if (v.w > 880) return undefined;
  const h = v.h ?? (v.w * 610) / 975;
  const lobe = lobeAt(v.x + v.w / 2, v.y + h / 2);
  const pts = [0, 0.5, 1].flatMap((a) =>
    [0, 0.5, 1].map((b) => unprojectIn(lobe, v.x + v.w * a, v.y + h * b)),
  );
  const lon = pts.map((q) => q.lon);
  const lat = pts.map((q) => q.lat);
  return [
    Math.min(...lon),
    Math.min(...lat),
    Math.max(...lon),
    Math.max(...lat),
  ] as Box;
}

/** The box around some of the drawing's paths, with room around it. */
async function around(ds: string[]): Promise<Box | undefined> {
  const { flatten } = await import("./svgGeo");
  const pts = ds.flatMap((d) => flatten(d).flatMap((p) => p.pts));
  if (!pts.length) return undefined;
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const lo = (v: number[]) => v.reduce((a, b) => Math.min(a, b));
  const hi = (v: number[]) => v.reduce((a, b) => Math.max(a, b));
  const w = Math.max(40, hi(xs) - lo(xs)) * 1.24;
  const h = Math.max(26, hi(ys) - lo(ys)) * 1.24;
  return viewBox({
    x: (hi(xs) + lo(xs) - w) / 2,
    y: (hi(ys) + lo(ys) - h) / 2,
    w,
    h,
  });
}

/** The lower 48, a little inside the picture's edges. */
const CONUS: Box = [-125.2, 24.2, -66.4, 49.7];

/**
 * The size national maps are laid out at, and the pixels each unit gets. Smaller than the card
 * and drawn sharper, so names and lines come out big enough to read in a phone's feed.
 */
export const NW = 720;
export const NH = 470;
export const NK = (SW * S) / NW;

/** The page's data on its basemap, `h` tall and the card's full width. */
export async function nationalStage(
  o: Extract<NationalCard["map"], { style: StyleId }>,
  h = NH,
  bounds = o.bounds ?? CONUS,
): Promise<Stage> {
  const st = await openStage({
    style: o.style,
    w: NW,
    h,
    scale: NK,
    bounds,
    padding: 10,
    ...(o.tilt ? { pitch: 40, terrain: true } : {}),
  });
  const m = st.map as MaplibreMap;
  try {
    if (o.pic) {
      const url = await warpedUrl(o.pic);
      if (url) {
        m.addSource("usmap", {
          type: "image",
          url,
          coordinates: o.pic.coordinates,
        });
        m.addLayer({
          id: "usmap",
          type: "raster",
          source: "usmap",
          paint: { "raster-opacity": 0.96, "raster-fade-duration": 0 },
        });
      }
    }
    if (o.vec) {
      const L = await import("./svgLayers");
      m.on("styleimagemissing", (e: { id: string }) => {
        if (e.id.startsWith("sswx-l:")) L.labelMissing(m, e.id);
      });
      L.ensureHatch(m);
      // Hairlines (tornado paths) need more weight in a picture seen small in a feed.
      L.paintSvgGeo(m, {
        ...o.vec,
        lines: {
          ...o.vec.lines,
          features: o.vec.lines.features.map((f) => ({
            ...f,
            properties: {
              ...f.properties,
              w: Math.max(Number(f.properties?.w ?? 1), 1.9),
            },
          })),
        } as SvgGeo["lines"],
      });
    }
    if (o.geo) {
      const [{ geoJson }, { paintGeo }] = await Promise.all([
        import("./geoFeed"),
        import("./geoLayers"),
      ]);
      paintGeo(m, await geoJson(o.geo));
    }
    await st.settle();
    return st;
  } catch (e) {
    st.close();
    throw e;
  }
}

/** The map alone, for a page that frames it in its own card. */
export async function nationalMap(o: NationalCard["map"], h = NH) {
  const c = document.createElement("canvas");
  c.width = NW * NK;
  c.height = Math.round(h * NK);
  const g = c.getContext("2d")!;
  g.scale(NK, NK);
  if ("flat" in o) {
    const k = Math.min(NW / 975, h / 610);
    g.drawImage(
      o.flat,
      (NW - 975 * k) / 2,
      (h - 610 * k) / 2,
      975 * k,
      610 * k,
    );
    return c;
  }
  const st = await nationalStage(o, h);
  try {
    await st.draw(g, 0, 0);
  } finally {
    st.close();
  }
  return c;
}

/** The biggest cities inside each risk level, highest level first. */
async function citiesIn(w: NonNullable<Story["where"]>) {
  const all = (await fetch("/api/maps/cities")
    .then((r) => (r.ok ? r.json() : []))
    .catch(() => [])) as [string, number, number][];
  const g = document.createElement("canvas").getContext("2d");
  if (!g) return [];
  const zones = w.areas.map((a) => ({ p: new Path2D(a.d), level: a.level }));
  const by = new Map<number, string[]>();
  for (const [name, x, y] of all.slice(0, 300)) {
    const level = zones.reduce(
      (m, z) => (z.level > m && g.isPointInPath(z.p, x, y) ? z.level : m),
      0,
    );
    if (level) by.set(level, [...(by.get(level) ?? []), name]);
  }
  return [...by]
    .sort((a, b) => b[0] - a[0])
    .slice(0, 4)
    .map(
      ([level, names]) =>
        `${w.names[level - 1] ?? `Level ${level}`}: ${names.slice(0, 7).join(", ")}`,
    );
}

export async function nationalCard(o: NationalCard): Promise<Blob> {
  const st = o.story;
  const frame = st?.fit && "style" in o.map && (await around(st.fit));
  const [map, tiles, cities] = await Promise.all([
    nationalMap(frame ? { ...o.map, bounds: frame } : o.map),
    o.plain
      ? undefined
      : typeof st?.tiles === "function"
        ? st.tiles().catch(() => [])
        : st?.tiles,
    st?.where && !o.plain ? citiesIn(st.where).catch(() => []) : [],
  ]);
  const when = o.sub && (/\d/.test(o.sub) ? `Valid ${o.sub}` : o.sub);
  return poster({
    bare: o.plain && [o.title, when || undefined],
    page: st?.page ?? o.title,
    sub: [st ? o.title : null, when].filter(Boolean).join(" · "),
    story: st,
    legend: o.legend,
    scale: o.scale,
    active: o.active,
    map,
    tiles,
    panels: [
      ...(cities.length ? [{ label: "Who's in it", bullets: cities }] : []),
      ...(o.details?.length
        ? [
            {
              label: "Picked on the map",
              bullets: o.details
                .slice(0, 5)
                .map((d) => [d.title, ...d.lines.slice(0, 3)].join(" · ")),
            },
          ]
        : []),
      ...(st?.panels ?? []),
    ],
    source: st?.source ?? "",
  });
}

/** The tall picture itself, for any page: header, dial, framed map, scale, numbers, panels. */
export async function poster(o: {
  page: string;
  sub: string;
  story?: Pick<Story, "dial" | "name" | "color" | "body">;
  legend: Swatch[];
  scale?: boolean;
  active?: string | null;
  map: HTMLCanvasElement | ImageBitmap;
  maxH?: number;
  tiles?: Tile[];
  panels?: Panel[];
  source: string;
  /** Only the map and its key, under this line (W18). */
  bare?: Bare | false;
}): Promise<Blob> {
  const st = o.story;
  const c = await card(o.page, o.sub, st?.color && lit(st.color), o.bare);
  if (st)
    c.hero({
      ...st.dial,
      color: st.color ?? c.t.accent,
      name: st.name,
      body: st.body,
    });
  if (!st) c.gap(26);
  c.frame(o.map, o.maxH ?? 760);
  if (o.scale && o.legend.length) c.levels(o.legend, o.active ?? null);
  else if (o.legend.length) c.legend(o.legend.map((l) => [l.label, l.color]));
  if (o.tiles?.length) c.tiles(o.tiles, o.tiles.length % 3 === 1 ? 2 : 3);
  for (const p of o.bare ? [] : (o.panels ?? [])) {
    if (c.room < 260) break;
    c.panel(p.label, null, () => {
      if (p.text) c.text(p.text, { size: 21, alpha: 0.9 });
      if (p.text && p.bullets) c.gap(8);
      if (p.bullets) c.bullets(p.bullets);
    });
  }
  return c.finish(
    [o.source && `Source: ${o.source}.`, "weather.sswx.space"]
      .filter(Boolean)
      .join(" "),
  );
}

/**
 * A page's live map drawing (its SVG) on the basemap the page is set to, for cards that lay out
 * their own page around it. Falls back to null when there's nothing to read.
 */
export async function pageMap(
  root: Element,
  page: string,
  h = NH,
): Promise<HTMLCanvasElement> {
  // The drawing itself, not one of the map's button icons.
  const svg = root.matches("svg")
    ? (root as SVGSVGElement)
    : root.querySelector("[data-layer]")?.closest("svg");
  if (!svg) throw new Error("no map drawing");
  const style = shareStyle(page);
  const [{ svgImage }, { svgToGeo }] = await Promise.all([
    import("./svgImage"),
    import("./svgGeo"),
  ]);
  // On a basemap the hidden drawing covers the whole canvas: its page's framing is on `data-view`.
  const own = svg.dataset.view?.split(" ").map(Number);
  const v = own
    ? { x: own[0], y: own[1], width: own[2], height: (own[2] * 610) / 975 }
    : svg.viewBox.baseVal;
  const vec = style ? svgToGeo(svg, NW / v.width) : null;
  if (style && vec)
    return nationalMap(
      {
        style,
        vec,
        geo: null,
        pic: null,
        tilt: false,
        bounds: viewBox({ x: v.x, y: v.y, w: v.width, h: v.height }),
      },
      h,
    ).catch(async () => nationalMap({ flat: await svgImage(svg) }, h));
  return nationalMap({ flat: await svgImage(svg) }, h);
}
