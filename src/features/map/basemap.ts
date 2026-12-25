import { STYLE_META } from "./styles/meta";
import type { Colors } from "@/lib/colors/pick";
import type { MapProvider } from "./provider";
import {
  DATA_ANCHOR,
  TERRAIN_SOURCE,
  TERRAIN_STRETCH,
  attachStyle,
  buildStyle,
  type Layer,
  type Spec,
  type StyleId,
  type StyleOpts,
} from "./styles";

/**
 * Basemap runtime for WeatherMap (docs/13 §2): page layers land under the borders and labels,
 * a style can be swapped without losing a page's sources, layers or images, and 3D terrain and
 * the globe view can be toggled. Written against the calls both map libraries share.
 */
type Img = [string, unknown, unknown];
type LooseMap = {
  getStyle: () => { sources?: Record<string, unknown>; layers?: Layer[] };
  getLayer: (id: string) => unknown;
  addLayer: (layer: unknown, before?: string) => unknown;
  addImage: (id: string, img: unknown, opts?: unknown) => unknown;
  hasImage: (id: string) => boolean;
  setStyle: (s: unknown, o?: unknown) => unknown;
  setTerrain: (t: unknown) => unknown;
  setProjection: (p: unknown) => unknown;
  setPaintProperty: (...a: unknown[]) => unknown;
  setLayoutProperty: (...a: unknown[]) => unknown;
  setFilter: (...a: unknown[]) => unknown;
  once: (type: string, fn: () => void) => unknown;
  on: (type: string, fn: () => void) => unknown;
  addSource: (id: string, src: unknown) => unknown;
  getSource: (id: string) => unknown;
  /** MapLibre only (Mapbox keeps its ground on the style). */
  getTerrain?: () => unknown;
  terrain?: { tileManager?: { releaseAllRTT?: () => void } } | null;
  style?: { hasTransitions?: () => boolean };
  triggerRepaint?: () => void;
  easeTo: (o: Record<string, unknown>) => unknown;
  getPitch: () => number;
  isStyleLoaded: () => boolean | void;
};

export type Basemap = {
  style: StyleId;
  /** Ids the basemap itself owns; anything else was added by the page. */
  baseLayers: Set<string>;
  baseSources: Set<string>;
  images: Map<string, Img>;
  detach: () => void;
};

const ON_TOP = new Set(["symbol", "circle"]);

/** The 3D ground each MapLibre map was asked for, kept apart from whether it is up right now. */
const GROUND = new WeakMap<object, { want: object | null }>();
/** Under this tilt 3D ground looks just like the flat map and costs several times the drawing. */
const TILT = 8;

/**
 * 3D ground on MapLibre. It bakes everything that lies on the ground into one picture per tile
 * and bakes again only when it hears of a change, and a canvas source changes its pixels without
 * a word: on a fast phone the ground was baked before a screen's data arrived and stayed empty,
 * on every one of the five open basemaps (bug 529). So the ground is up only while the camera is
 * tilted enough to see it, and each time a live canvas is read again the baked pictures go too.
 */
function liveGround(m: LooseMap) {
  const g: { want: object | null } = { want: null };
  GROUND.set(m, g);
  // Up before the first tilted frame, so nothing jumps; down once the camera rests flat.
  m.on("pitchstart", () => {
    if (g.want && !m.getTerrain?.()) raise(m, g.want);
  });
  m.on("moveend", () => level(m, g.want));
  // A fade is baked at its first instant and never again, so a radar loop showed the frame before
  // the one its clock named, and a layer brought back from nothing stayed invisible (bug 534).
  // The ground bakes again on every frame of a fade, and once more when it has ended.
  let fading = false;
  m.on("render", () => {
    if (!m.getTerrain?.()) return;
    const now = !!m.style?.hasTransitions?.();
    if (now || fading) m.terrain?.tileManager?.releaseAllRTT?.();
    if (fading && !now) m.triggerRepaint?.();
    fading = now;
  });
  // A loop's next frame lands at once: one bake a step instead of one for every screen refresh.
  const paint = m.setPaintProperty.bind(m);
  m.setPaintProperty = (...a) => {
    if (a[1] === "raster-opacity" && m.getTerrain?.())
      paint(a[0], "raster-opacity-transition", { duration: 0, delay: 0 });
    return paint(...a);
  };
  const addSource = m.addSource.bind(m);
  m.addSource = (id, src) => {
    const r = addSource(id, src);
    if ((src as { type?: string }).type !== "canvas") return r;
    const live = m.getSource(id) as
      { prepare?: () => void; _playing?: boolean } | undefined;
    const read = live?.prepare?.bind(live);
    if (live && read)
      live.prepare = () => {
        const fresh = live._playing;
        read();
        if (fresh) m.terrain?.tileManager?.releaseAllRTT?.();
      };
    return r;
  };
}

const raise = (m: LooseMap, t: object | null) => {
  try {
    m.setTerrain(t);
  } catch {
    /* style still loading */
  }
};
const level = (m: LooseMap, want: object | null) => {
  const up = !!m.getTerrain?.();
  const should = !!want && m.getPitch() >= TILT;
  if (up !== should) raise(m, should ? want : null);
};

/** Call once right after the first load, before the page adds anything. */
export function startBasemap(
  map: unknown,
  style: StyleId,
  provider: MapProvider,
): Basemap {
  const m = map as LooseMap;
  if (provider === "maplibre") liveGround(m);
  const s = m.getStyle();
  const b: Basemap = {
    style,
    baseLayers: new Set((s.layers ?? []).map((l) => l.id)),
    baseSources: new Set(Object.keys(s.sources ?? {})),
    images: new Map(),
    detach: attachStyle(style, map),
  };
  const addLayer = m.addLayer.bind(m);
  m.addLayer = (layer, before) => {
    const l = layer as Layer;
    if (before === undefined && !ON_TOP.has(l.type) && m.getLayer(DATA_ANCHOR))
      return addLayer(layer, DATA_ANCHOR);
    return addLayer(layer, before);
  };
  const addImage = m.addImage.bind(m);
  m.addImage = (id, img, opts) => {
    b.images.set(id, [id, img, opts]);
    return addImage(id, img, opts);
  };
  // A page timer can fire while a new style loads, and a page's effect after its map was closed
  // (the map is gone, the page still holds it): skip that one update instead of throwing.
  for (const k of [
    "setPaintProperty",
    "setLayoutProperty",
    "setFilter",
  ] as const) {
    const f = m[k].bind(m);
    m[k] = (...a: unknown[]) => {
      if (!(m as { style?: unknown }).style) return m;
      try {
        return f(...a);
      } catch (e) {
        if (/not done loading|does not exist/i.test(String(e))) return m;
        throw e;
      }
    };
  }
  return b;
}

/** Swaps the basemap, keeping every page source, layer (in order) and image. */
export function swapBasemap(
  map: unknown,
  b: Basemap,
  provider: MapProvider,
  next: StyleId,
  colors: Colors | undefined,
  opts: StyleOpts,
  done: () => void,
) {
  const m = map as LooseMap;
  const cur = m.getStyle();
  const layers = cur.layers ?? [];
  const anchorAt = layers.findIndex((l) => l.id === DATA_ANCHOR);
  // getStyle() drops a canvas source's canvas, and a canvas source carried over without one
  // throws on every frame ("reading 'width'"): hand the live canvas back, or leave it out.
  const lost = new Set<string>();
  const extraSources = Object.fromEntries(
    Object.entries(cur.sources ?? {})
      .filter(([k]) => !b.baseSources.has(k))
      .flatMap(([k, s]) => {
        if ((s as { type?: string }).type !== "canvas") return [[k, s]];
        const live = (
          m as LooseMap & { getSource: (id: string) => unknown }
        ).getSource(k) as { canvas?: HTMLCanvasElement | null } | undefined;
        if (!live?.canvas) {
          lost.add(k);
          return [];
        }
        return [[k, { ...(s as object), canvas: live.canvas }]];
      }),
  ) as Spec["sources"];
  const below: Layer[] = [];
  const above: Layer[] = [];
  layers.forEach((l, i) => {
    if (b.baseLayers.has(l.id)) return;
    if (lost.has((l as { source?: string }).source ?? "")) return;
    const under = anchorAt >= 0 ? i < anchorAt : !ON_TOP.has(l.type);
    (under ? below : above).push(l);
  });
  b.detach();
  const spec = buildStyle(provider, next, colors, opts);
  const finish = (base: { layers: string[]; sources: string[] }) => {
    b.style = next;
    b.baseLayers = new Set(base.layers);
    b.baseSources = new Set(base.sources);
    for (const [id, img, o] of b.images.values())
      if (!m.hasImage(id)) {
        try {
          (m as LooseMap).addImage(id, img, o);
        } catch {
          /* an image the new style already has */
        }
      }
    b.detach = attachStyle(next, map);
    done();
  };
  if (typeof spec === "string") {
    m.setStyle(spec);
    m.once("style.load", () => {
      const st = m.getStyle();
      const base = {
        layers: (st.layers ?? []).map((l) => l.id),
        sources: Object.keys(st.sources ?? {}),
      };
      const add = (
        m as LooseMap & { addSource: (id: string, s: unknown) => void }
      ).addSource;
      for (const [id, src] of Object.entries(extraSources)) {
        try {
          add.call(m, id, src);
        } catch {
          /* already there */
        }
      }
      for (const l of [...below, ...above]) {
        try {
          m.addLayer(l);
        } catch {
          /* a layer whose source failed */
        }
      }
      finish(base);
    });
    return;
  }
  const base = {
    layers: spec.layers.map((l) => l.id),
    sources: Object.keys(spec.sources),
  };
  const at = spec.layers.findIndex((l) => l.id === DATA_ANCHOR);
  const order =
    at >= 0
      ? [
          ...spec.layers.slice(0, at),
          ...below,
          ...spec.layers.slice(at),
          ...above,
        ]
      : [...spec.layers, ...below, ...above];
  // A canvas source carries its live <canvas>, and setStyle deep copies the whole document: the
  // copy walks into the element's DOM and overflows the stack ("Maximum call stack size
  // exceeded" on a phone switching maps under a screen). Canvas sources and their layers sit
  // out the swap and go back in place right after it.
  const held = Object.entries(extraSources).filter(
    ([, src]) => (src as { type?: string }).type === "canvas",
  );
  const heldIds = new Set(held.map(([k]) => k));
  const isHeld = (l: Layer) =>
    heldIds.has((l as { source?: string }).source ?? "");
  const merged: Spec = {
    ...spec,
    sources: {
      ...spec.sources,
      ...Object.fromEntries(
        Object.entries(extraSources).filter(([k]) => !heldIds.has(k)),
      ),
    },
    layers: order.filter((l) => !isHeld(l)),
  };
  const putBack = () => {
    const add = (
      m as LooseMap & { addSource: (id: string, s: unknown) => void }
    ).addSource;
    for (const [id, src] of held)
      try {
        add.call(m, id, src);
      } catch {
        /* already there */
      }
    order.forEach((l, i) => {
      if (!isHeld(l) || m.getLayer(l.id)) return;
      const before = order.slice(i + 1).find((x) => m.getLayer(x.id))?.id;
      try {
        m.addLayer(l, before);
      } catch {
        /* its source didn't come back */
      }
    });
  };
  let settled = false;
  const settle = () => {
    if (settled) return;
    settled = true;
    if (held.length) putBack();
    finish(base);
  };
  m.setStyle(merged);
  // A full reload fires "style.load". A diffed style never does, and "idle" never comes while a
  // screen animates (canvas layers redraw every frame), which held every swap 20 seconds and
  // left the next swap working from stale ids: settle as soon as the style reports loaded.
  m.once("style.load", settle);
  m.once("idle", settle);
  const st = m as unknown as { style?: { _loaded?: boolean } };
  let n = 0;
  const check = () => {
    if (settled) return;
    if (st.style?._loaded !== false) settle();
    else if (n++ < 200) setTimeout(check, 50);
    else settle();
  };
  requestAnimationFrame(check);
}

/** 3D terrain on or off; `keepPitch` (a pitch the owner saved) skips the automatic tilt. */
export function setTerrain(
  map: unknown,
  on: boolean,
  style: StyleId,
  keepPitch?: number,
  /** Raises the ground this many times more: a map of several states needs it to show at all. */
  times = 1,
) {
  const m = map as LooseMap;
  const want = on
    ? {
        source: TERRAIN_SOURCE,
        exaggeration: (TERRAIN_STRETCH[style] ?? 1.45) * times,
      }
    : null;
  const g = GROUND.get(m);
  try {
    if (g) {
      g.want = want;
      // A new style's stretch takes over a ground that is already up.
      if (want && m.getTerrain?.()) raise(m, want);
      level(m, want);
    } else m.setTerrain(want);
    if (keepPitch !== undefined) return;
    if (on && m.getPitch() < 30) m.easeTo({ pitch: 52, duration: 900 });
    if (!on && m.getPitch() > 0) m.easeTo({ pitch: 0, duration: 600 });
  } catch {
    /* style still loading */
  }
}

export function setGlobe(map: unknown, provider: MapProvider, on: boolean) {
  const m = map as LooseMap;
  try {
    if (provider === "mapbox") m.setProjection(on ? "globe" : "mercator");
    else m.setProjection({ type: on ? "globe" : "mercator" });
  } catch {
    /* not supported here */
  }
}

export const terrainByDefault = (s: StyleId) => STYLE_META[s].terrain;
