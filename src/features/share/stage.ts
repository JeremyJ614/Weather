import type { Map as MaplibreMap } from "maplibre-gl";
import { readMapConfig } from "@/features/map/config";
import { grabInto } from "@/features/map/snapshot";
import type { StyleId } from "@/features/map/styles/types";
import { nationalFor, styleFor } from "@/lib/map/settings";

/**
 * The map in a share picture (W5): the page's own basemap (Admin → Maps), drawn off screen at the
 * picture's size and framing, so a share never depends on how the map happens to sit on the phone.
 * Pages add their data as real map layers, or draw over it with `at`. MapLibre only: it spends no
 * Mapbox load. Loaded when someone taps Share.
 */
export type Stage = {
  map: MaplibreMap;
  /** A place's spot on the picture, in the units `w` and `h` were given in. */
  at: (lon: number, lat: number) => [number, number];
  /** Waits for tiles and labels (at most `ms`). */
  settle: (ms?: number) => Promise<void>;
  /** Draws the map as it stands into `g` at (x, y). */
  draw: (g: CanvasRenderingContext2D, x: number, y: number) => Promise<void>;
  close: () => void;
};

/** The basemap a page's share is drawn on: its national map's look, else the page's map. */
export function shareStyle(page: string, national = true): StyleId | null {
  const s = readMapConfig().settings;
  const look = national ? nationalFor(s, page) : styleFor(s, page);
  return look === "flat" ? null : look;
}

export async function openStage(o: {
  style: StyleId;
  /** Size in the card's units, and how many pixels each one gets. */
  w: number;
  h: number;
  scale?: number;
  /** [west, south, east, north] to frame, with room around it. */
  bounds?: [number, number, number, number];
  padding?:
    number | { top: number; bottom: number; left: number; right: number };
  camera?: {
    center: [number, number];
    zoom: number;
    pitch?: number;
    bearing?: number;
  };
  pitch?: number;
  bearing?: number;
  terrain?: boolean;
  globe?: boolean;
}): Promise<Stage> {
  const [ml, R] = await Promise.all([
    import("maplibre-gl"),
    import("@/features/map/runtime"),
    import("maplibre-gl/dist/maplibre-gl.css"),
  ]);
  ml.setWorkerUrl(`/vendor/maplibre/${ml.getVersion()}/maplibre-gl-worker.mjs`);
  const cfg = readMapConfig();
  const box = document.createElement("div");
  // On the page but out of sight: a map needs a laid-out box to draw in.
  box.style.cssText = `position:fixed;left:0;top:0;width:${o.w}px;height:${o.h}px;transform:translateX(-200vw);pointer-events:none;contain:strict`;
  box.setAttribute("aria-hidden", "true");
  document.body.append(box);
  let map: MaplibreMap | null = null;
  const close = () => {
    map?.remove();
    map = null;
    box.remove();
  };
  try {
    const low = document.documentElement.dataset.tier === "low";
    const terrain = !!o.terrain && !low;
    const m = new ml.Map({
      container: box,
      style: R.buildStyle("maplibre", o.style, cfg.colors, {
        terrain,
        readable: true,
        accent: cfg.settings.accent[o.style] ? R.themeAccent() : undefined,
      }) as never,
      ...(o.bounds
        ? {
            bounds: o.bounds,
            fitBoundsOptions: {
              padding: o.padding ?? 24,
              pitch: o.pitch ?? 0,
              bearing: o.bearing ?? 0,
            },
          }
        : (o.camera ?? {})),
      interactive: false,
      attributionControl: false,
      fadeDuration: 0,
      pixelRatio: o.scale ?? 2,
      // The browser's own limit is far above a phone's memory: 2160 across is all a share needs.
      maxCanvasSize: [4096, 4096],
    });
    map = m;
    await new Promise<void>((ok, no) => {
      // Every tile if they come; one that never does costs a patch of ground, not the picture.
      let styled = false;
      m.once("style.load", () => (styled = true));
      const t = setTimeout(
        () => (styled ? ok() : no(new Error("map timed out"))),
        30000,
      );
      m.once("load", () => {
        clearTimeout(t);
        ok();
      });
    });
    // Page layers go under the borders and names, as on the live maps.
    R.startBasemap(m, o.style, "maplibre");
    if (terrain) R.setTerrain(m, true, o.style, o.pitch ?? 0);
    if (o.globe) R.setGlobe(m, "maplibre", true);
    return {
      map: m,
      at: (lon, lat) => {
        const p = m.project([lon, lat]);
        return [p.x, p.y];
      },
      settle: (ms = 9000) =>
        new Promise<void>((ok) => {
          const t = setTimeout(ok, ms);
          m.once("idle", () => {
            clearTimeout(t);
            ok();
          });
          m.triggerRepaint();
        }),
      draw: async (g, x, y) => {
        const done = await grabInto(m, (src) =>
          g.drawImage(src, x, y, o.w, o.h),
        );
        if (!done) throw new Error("map did not draw");
      },
      close,
    };
  } catch (e) {
    close();
    throw e;
  }
}
