"use client";

import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useState,
  type ComponentType,
} from "react";
import type { MapCtl } from "@/features/map/WeatherMap";
import type { MapProvider } from "@/features/map/provider";
import type { TvSettings, TvView } from "@/lib/tv/settings";
import { inColors } from "@/lib/colors/cv";
import type { MapArea } from "./def";

/** The calls the TV makes on the shared map (both map libraries have them). */
export type TvMap = {
  addSource: (id: string, s: object) => void;
  removeSource: (id: string) => void;
  getSource: (id: string) => unknown;
  addLayer: (l: object, before?: string) => void;
  removeLayer: (id: string) => void;
  getLayer: (id: string) => unknown;
  getStyle?: () => { glyphs?: string } | undefined;
  setPaintProperty: (id: string, k: string, v: unknown) => void;
  setLayoutProperty: (id: string, k: string, v: unknown) => void;
  setFilter: (id: string, f: unknown) => void;
  jumpTo: (o: object) => void;
  easeTo: (o: object) => void;
  flyTo: (o: object) => void;
  stop: () => void;
  resize: () => void;
  getCenter: () => { lng: number; lat: number };
  getZoom: () => number;
  getPitch: () => number;
  getBearing: () => number;
  addImage: (id: string, img: unknown, o?: object) => void;
  hasImage: (id: string) => boolean;
  removeImage: (id: string) => void;
  on: (t: string, f: (...a: unknown[]) => void) => void;
  off: (t: string, f: (...a: unknown[]) => void) => void;
  getCanvas: () => HTMLCanvasElement;
  setProjection: (p: unknown) => void;
  cameraForBounds: (
    b: [[number, number], [number, number]],
    o?: object,
  ) => { center: unknown; zoom: number } | undefined;
};

/** The lower 48, west to east and south to north. */
export const CONUS: [number, number, number, number] = [
  -124.8, 24.4, -66.9, 49.4,
];

export type Tier = "high" | "mid" | "low";
export type Cam = {
  center: [number, number];
  zoom: number;
  pitch?: number;
  bearing?: number;
};

export type SceneTitle = { kick: string; title: string; sub?: string };

export type SceneCtx = {
  id: string;
  map: TvMap | null;
  ctl: MapCtl | null;
  provider: MapProvider | null;
  /** The shared map has loaded. */
  ready: boolean;
  secs: number;
  opt: Record<string, string | number | boolean>;
  portrait: boolean;
  tier: Tier;
  calm: boolean;
  settings: TvSettings;
  /** The owner's start view for this screen's map (Admin → Weather Center TV → Screens). */
  view?: TvView;
  /** Admin preview: the map takes touches and the camera holds still. */
  editing?: boolean;
  /** Call once the scene has drawn (the transition waits for it, up to 1.5 s). */
  done: () => void;
  /** Change the lower third (counts, names). */
  title: (t: Partial<SceneTitle>) => void;
};

export const SceneContext = createContext<SceneCtx | null>(null);
export const useScene = () => useContext(SceneContext)!;

export { clipSecs, mapArea, type MapArea } from "./def";

export type SceneDef = {
  id: string;
  group: string;
  /** Admin name. */
  name: string;
  kick: string;
  title: string;
  sub?: string;
  secs: number;
  /** Where the shared map sits ("none" hides it). */
  map: MapArea;
  /** Designs (`opt.look`) that put the map somewhere else. */
  maps?: Record<string, MapArea>;
  /** Off on low-tier devices (3D, globes). */
  heavy?: boolean;
  /** Starts switched off (the owner turns it on in Admin → Weather Center TV). */
  off?: boolean;
  /** Made for Jay's Social Corner only: never in the Weather Center TV rotation or its admin list; the Social Corner and `?scene=` still play it. */
  social?: boolean;
  /** Draws its own title and banner (the shared lower third stays hidden). */
  own?: boolean;
  /** A screen that plays one story start to finish (a build-up, a count): its length in seconds, or a function of the options when the owner can change the pace. The Social Corner makes a clip exactly that long; the TV plays it round and round. */
  clip?: number | ((opt: Record<string, string | number | boolean>) => number);
  /** The free map engine only (its own 3D drawing needs it), whatever basemap is picked. */
  gl?: "maplibre";
  /** A map without hills: a film that crosses whole states would load over a thousand files of them. */
  flat?: boolean;
  /** Its own sky and light fill the picture: no shade over the map's corners. */
  open?: boolean;
  /** Options the screen can change while it plays (Social Corner: no reload; `window.__sswxStory`). */
  live?: string[];
  /** Shows one place (Jay's Social Corner lets the owner pick it: `o.lat`, `o.lon`, `o.name`). */
  place?: boolean;
  /** Built-in options this screen reads (the admin can override them). */
  opt?: Record<string, string | number | boolean>;
  /** Scene options the admin can set (shown in Admin → Weather Center TV). */
  opts?: {
    key: string;
    label: string;
    /** "field" and "run": picked from the model's live list (Admin lists them from /api/models/run).
     * "day": a calendar day picked from `list` (a feed of the days that have a record); the picker
     * also sets the "hidden" option `n` (how many targets that day had, for the clip's length).
     * "chase": a chase from the owner's Chase Log, picked from `list` ("" is the latest one).
     * "multi": a checkbox group over `choices`, stored as the picked values joined by commas. */
    type:
      | "select"
      | "text"
      | "number"
      | "field"
      | "run"
      | "day"
      | "chase"
      | "hidden"
      | "multi";
    /** For "day": the feed of days that have a record (`{ days: [day, n, quiet, score][] }`). For
     * "chase": `{ chases: { day, title, miles, tornadoes, strongest }[] }`. */
    list?: string;
    choices?: [string, string][];
    model?: string;
    def: string | number;
  }[];
  load: () => Promise<{ default: ComponentType }>;
};

/* ---------- Feeds: one shared cache, refreshed only while something on screen reads it. */
type Entry = { t: number; data: unknown; p?: Promise<unknown> };
const cache = new Map<string, Entry>();

export async function feed<T>(url: string, maxAge = 120_000): Promise<T> {
  const e = cache.get(url);
  if (e && Date.now() - e.t < maxAge && e.data !== undefined)
    return e.data as T;
  if (e?.p) return e.p as Promise<T>;
  const p = fetch(inColors(url))
    .then((r) =>
      r.ok ? r.json() : Promise.reject(new Error(String(r.status))),
    )
    .then((d) => {
      cache.set(url, { t: Date.now(), data: d });
      return d;
    })
    .catch((err) => {
      const old = cache.get(url);
      cache.set(url, { t: old?.t ?? 0, data: old?.data });
      if (old?.data !== undefined) return old.data;
      throw err;
    });
  cache.set(url, { t: e?.t ?? 0, data: e?.data, p });
  return p as Promise<T>;
}

/** Reads a JSON feed (cached across scenes), refreshing every `ms` while mounted and visible. */
export function useFeed<T>(url: string | null, ms = 120_000) {
  const [data, setData] = useState<T | null>(() => {
    const e = url ? cache.get(url) : undefined;
    return (e?.data as T) ?? null;
  });
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!url) return;
    let live = true;
    let misses = 0;
    let again: ReturnType<typeof setTimeout> | undefined;
    const pull = () => {
      if (document.hidden) return;
      clearTimeout(again);
      feed<T>(url, ms)
        .then((d) => {
          misses = 0;
          if (!live) return;
          setData(d);
          setFailed(false);
        })
        .catch(() => {
          if (!live) return;
          setFailed(true);
          // One missed answer used to leave the page empty until its next turn, which for a slow
          // feed is 15 minutes to a day: it asks again after 5 seconds, then 10, 20, 40…
          again = setTimeout(pull, Math.min(ms, 5000 * 2 ** misses++));
        });
    };
    pull();
    const t = setInterval(pull, ms);
    // Opened behind another tab: nothing was asked for then, so ask now.
    const back = () =>
      !document.hidden && cache.get(url)?.data === undefined && pull();
    document.addEventListener("visibilitychange", back);
    return () => {
      live = false;
      clearInterval(t);
      clearTimeout(again);
      document.removeEventListener("visibilitychange", back);
    };
  }, [url, ms]);
  return { data, failed };
}

/* ---------- Map kit: everything a scene adds is removed when it leaves. */
export type Kit = {
  m: TvMap;
  src: (id: string, spec: object) => void;
  layer: (spec: { id: string; [k: string]: unknown }, before?: string) => void;
  image: (id: string, img: unknown, o?: object) => void;
  /** A bold label font the basemap's glyph server really has (a missing one blanks the layer's
   * whole source on Mapbox). */
  bold: () => string[];
  /** Jump to `from`, then drift slowly to `to` over the scene. */
  /** `follow`: the screen's subject moves day to day (chase targets, the day's sounding), so a saved
   * start view lends only its tilt, turn and zoom; the camera centers on the subject. */
  /** `fixed`: the design frames the map itself, whatever start view is saved. */
  shot: (
    from: Cam,
    to?: Cam,
    o?: { follow?: boolean; fixed?: boolean },
  ) => void;
  /** The camera that fits [w, s, e, n] in the picture, leaving room for the title and cards. */
  fit: (
    b: [number, number, number, number],
    pad?: { top?: number; bottom?: number; left?: number; right?: number },
  ) => Cam;
  clear: () => void;
};

export function makeKit(
  m: TvMap,
  secs: number,
  calm: boolean,
  view?: TvView,
): Kit {
  const layers: string[] = [];
  const sources: string[] = [];
  const images: string[] = [];
  return {
    m,
    src(id, spec) {
      if (m.getSource(id)) return;
      m.addSource(id, spec);
      sources.push(id);
    },
    layer(spec, before) {
      if (m.getLayer(spec.id)) return;
      m.addLayer(spec, before);
      layers.push(spec.id);
    },
    bold() {
      const g = m.getStyle?.()?.glyphs ?? "";
      return g.startsWith("mapbox://")
        ? ["DIN Pro Bold", "Arial Unicode MS Bold"]
        : ["Noto Sans Bold"];
    },
    image(id, img, o) {
      if (m.hasImage(id)) return;
      m.addImage(id, img, o);
      images.push(id);
    },
    fit(b, pad = {}) {
      const c = m.getCanvas();
      const h = c.clientHeight || 600;
      const w = c.clientWidth || 400;
      const padding = {
        top: Math.round(h * (pad.top ?? 0.14)),
        bottom: Math.round(h * (pad.bottom ?? 0.12)),
        left: Math.round(w * (pad.left ?? 0.03)),
        right: Math.round(w * (pad.right ?? 0.03)),
      };
      try {
        const r = m.cameraForBounds(
          [
            [b[0], b[1]],
            [b[2], b[3]],
          ],
          { padding },
        );
        if (r) {
          const cc = r.center as
            { lng?: number; lat?: number } | [number, number];
          const center: [number, number] = Array.isArray(cc)
            ? cc
            : [cc.lng ?? -96, cc.lat ?? 38];
          return { center, zoom: r.zoom };
        }
      } catch {
        /* not drawn yet */
      }
      return { center: [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], zoom: 3.3 };
    },
    shot(from, to, o) {
      if (view && o?.follow) {
        const at = to ?? from;
        const lift = view.zoom - at.zoom;
        // Keep the owner's look (tilt, turn, how close) but never frame closer than the subject's fit.
        const zoom = at.zoom + Math.min(Math.max(lift, -1), 1.2);
        from = {
          center: at.center,
          zoom: zoom - 0.4,
          pitch: view.pitch * 0.6,
          bearing: view.bearing + 8,
        };
        to = {
          center: at.center,
          zoom,
          pitch: view.pitch,
          bearing: view.bearing,
        };
      } else if (view && !o?.fixed) {
        // The owner's start view: begin there, and keep the screen's own motion from it.
        const d = to && {
          x: to.center[0] - from.center[0],
          y: to.center[1] - from.center[1],
          z: to.zoom - from.zoom,
          b: (to.bearing ?? 0) - (from.bearing ?? 0),
        };
        from = { ...view };
        to = d && {
          center: [view.center[0] + d.x, view.center[1] + d.y],
          zoom: view.zoom + d.z,
          pitch: view.pitch,
          bearing: view.bearing + d.b,
        };
      }
      m.stop();
      m.jumpTo({ pitch: 0, bearing: 0, ...from });
      if (!to || calm) return;
      m.easeTo({
        pitch: 0,
        bearing: 0,
        ...to,
        duration: Math.max(4000, secs * 1000 + 1500),
        easing: (t: number) => t,
        essential: true,
      });
    },
    clear() {
      try {
        m.stop();
      } catch {
        /* removed */
      }
      for (const id of layers.reverse())
        try {
          if (m.getLayer(id)) m.removeLayer(id);
        } catch {
          /* style swapping */
        }
      for (const id of sources)
        try {
          if (m.getSource(id)) m.removeSource(id);
        } catch {
          /* still used */
        }
      for (const id of images)
        try {
          if (m.hasImage(id)) m.removeImage(id);
        } catch {
          /* gone */
        }
    },
  };
}

/** Runs `setup` on the shared map once it's ready; everything it added goes when the scene does. */
export function useMapScene(
  setup: (k: Kit, ctx: SceneCtx) => void | (() => void),
  deps: unknown[] = [],
) {
  const ctx = useScene();
  const run = useEffectEvent((k: Kit) => setup(k, ctx));
  useEffect(() => {
    if (!ctx.ready || !ctx.map) return;
    const k = makeKit(ctx.map, ctx.secs, ctx.calm || !!ctx.editing, ctx.view);
    let off: void | (() => void);
    let gone = false;
    let timer = 0;
    const go = () => {
      if (gone) return;
      try {
        off = run(k);
      } catch {
        /* a layer the style refused; the scene still shows its cards */
      }
    };
    // A basemap being swapped in (Social Corner, the render server) refuses new sources until its
    // style has loaded: wait for it, so the screen's data is never dropped (N4, bug 317).
    // `isStyleLoaded()` also waits for every tile; only the style itself matters here (both
    // libraries keep it as `style._loaded`, false while a new style loads).
    const m = ctx.map as unknown as { style?: { _loaded?: boolean } };
    const wait = (n: number) => {
      if (gone) return;
      if (m.style?._loaded !== false || n > 100) go();
      else timer = window.setTimeout(() => wait(n + 1), 80);
    };
    wait(0);
    return () => {
      gone = true;
      clearTimeout(timer);
      off?.();
      k.clear();
    };
    // ctx identity changes per scene; deps are the scene's own data.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx.ready, ctx.map, ...deps]);
}

/** Centroid of a GeoJSON geometry's bounding box. */
export function bboxCenter(g: {
  coordinates?: unknown;
}): [number, number] | null {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  const walk = (c: unknown) => {
    if (!Array.isArray(c)) return;
    if (typeof c[0] === "number") {
      const [x, y] = c as number[];
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    } else c.forEach(walk);
  };
  walk(g.coordinates);
  return Number.isFinite(x0) ? [(x0 + x1) / 2, (y0 + y1) / 2] : null;
}

/** The owner's color overrides (Map & data colors), shared by every screen. */
export function useColors() {
  return useFeed<Record<string, string>>("/api/tv/colors", 600_000).data ?? {};
}

/** Time ago in words for "Updated N min ago". */
export function ago(iso?: string | null) {
  if (!iso) return "";
  const m = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (!Number.isFinite(m)) return "";
  return m < 1
    ? "just now"
    : m < 60
      ? `${m} min ago`
      : `${Math.round(m / 60)} h ago`;
}

/**
 * Waits until every listed source has its tiles for the current view (or `cap` ms pass), so a
 * scene's frames all play from memory instead of popping in late (fix list 6). `on(n, of)`
 * reports progress; the returned function cancels. MapLibre loads a raster's tiles even while its
 * layer's opacity is 0, so a stack of hidden frames all fill at once.
 */
export function waitSources(
  m: TvMap,
  ids: string[],
  cap: number,
  on: (n: number, of: number, ready: boolean) => void,
): () => void {
  const mm = m as unknown as { isSourceLoaded: (id: string) => boolean };
  const t0 = performance.now();
  let steady = 0;
  let stop = false;
  const poll = () => {
    if (stop) return;
    let n = 0;
    for (const id of ids)
      try {
        if (mm.isSourceLoaded(id)) n++;
      } catch {
        n++; // gone or refused: nothing to wait for
      }
    const el = performance.now() - t0;
    // A source with no tiles requested yet also reads as loaded: hold for a moment, then ask for two
    // quiet polls in a row.
    steady = n === ids.length && el > 700 ? steady + 1 : 0;
    const ready = steady >= 2 || el > cap;
    on(Math.min(n, ids.length), ids.length, ready);
    if (!ready) timer = window.setTimeout(poll, 150);
  };
  let timer = window.setTimeout(poll, 120);
  return () => {
    stop = true;
    clearTimeout(timer);
  };
}

/** True when every tile a source wants is in (or it has gone, so there is nothing to wait on). */
export function sourceReady(m: TvMap, id: string) {
  try {
    return (
      m as unknown as { isSourceLoaded: (id: string) => boolean }
    ).isSourceLoaded(id);
  } catch {
    return true;
  }
}

/**
 * Upload the latest drawing of canvas sources once, instead of every map frame: a canvas source
 * made with `animate: true` re-reads its pixels on every render, which costs far more than the
 * drawing itself on a phone. Call after each redraw.
 */
export function pushCanvas(m: TvMap, ids: string[]) {
  const mm = m as unknown as {
    getSource: (
      id: string,
    ) => { play?: () => void; pause?: () => void } | undefined;
  };
  for (const id of ids) {
    const src = mm.getSource(id);
    src?.play?.();
    src?.pause?.();
  }
}

/**
 * The frame to show for a playhead `f` over frames that may still be loading: the latest ready
 * frame at or before it, and the share of the next frame to fade in only when that one is ready.
 * A late frame holds the last good picture instead of flashing a gap.
 */
export function heldFrame(ok: boolean[], f: number) {
  let a = Math.min(ok.length - 1, Math.max(0, Math.floor(f)));
  while (a > 0 && !ok[a]) a--;
  const i = Math.floor(f);
  const next = i + 1 < ok.length && ok[i + 1] && a === i ? i + 1 : -1;
  return { a, next, frac: next < 0 ? 0 : f - i };
}
