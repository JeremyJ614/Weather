"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import type { Map as MapboxMap } from "mapbox-gl";
import type { Map as MaplibreMap } from "maplibre-gl";
import type { Colors } from "@/lib/colors/pick";
import type { MapView } from "@/lib/map/settings";
import { CardButtons } from "@/features/share/LazyCardButtons";
import type { MapKey } from "@/features/share/card";
import type { Pin } from "./snapshot";
import { claimMapbox, mapboxToken, type MapProvider } from "./provider";
import { readMapConfig } from "./config";
import { isOpenStyle, type StyleId, type StyleOpts } from "./styles/types";
import type { Basemap } from "./basemap";
import { capDots, mapDots, setUp } from "./warm";

type Runtime = typeof import("./runtime");

export type AnyMap = MapboxMap | MaplibreMap;
/** Swap the basemap, turn 3D terrain or the globe view on and off (TV, admin view editor). */
export type MapCtl = {
  swap: (
    style: StyleId,
    o?: { terrain?: boolean; readable?: boolean },
  ) => Promise<void>;
  /** `times`: how many times taller than usual, for a map seen from far away. */
  terrain: (on: boolean, times?: number) => void;
  globe: (on: boolean) => void;
};
export type ReadyMap = {
  map: AnyMap;
  provider: MapProvider;
  style: StyleId;
  ctl: MapCtl;
};

type Props = {
  /** [longitude, latitude] */
  center: [number, number];
  zoom: number;
  /** Accessible name for the map region. */
  label: string;
  className?: string;
  /** Runs once the style has loaded; add sources and layers here. */
  onReady?: (ready: ReadyMap) => void;
  /** The two share buttons (on unless a page turns them off); `file` names the PNG. */
  actions?: boolean;
  /** Where they sit: the bottom corner (default) or the top right, clear of the credit line. */
  actionsAt?: "top" | "bottom";
  file?: string;
  /** For its pictures: what the colors mean, the time on the map, the names laid over it. */
  legend?: MapKey;
  when?: string;
  pins?: Pin[];
  /** Runs before a picture is taken (a globe that turns on its own stops for it). */
  onShare?: () => void;
  /** A page's own share card, drawn around the map's picture; `plain`: only the map and its key. */
  card?: (shot: HTMLCanvasElement, plain: boolean) => Promise<Blob>;
  /** Admin → Maps page id; defaults to the first part of the address. */
  page?: string;
  /** Forces a basemap (previews, Satellite Studio). */
  style?: StyleId;
  /** Color overrides on top of the saved ones (the color editor's live preview). */
  colors?: Colors;
  /** "maplibre" skips Mapbox (free tiles, no map load spent): homepage TV. */
  prefer?: MapProvider;
  /** No hills and no 3D ground: not one elevation file is loaded (the chase films). */
  flat?: boolean;
  /** Opens with this view instead of the page's saved one (Admin → Maps view editor). */
  view?: MapView;
  /** Hears that this phone can't start the map (no WebGL), so a page can draw its own. */
  onFail?: () => void;
};

/**
 * The one map every page uses. Picks Mapbox or MapLibre (see provider.ts), loads the chosen
 * library on demand, and switches to MapLibre if Mapbox fails before its style loads
 * (for example on a preview URL the token does not allow). The basemap comes from Admin → Maps
 * (docs/13 §2): the page's setting, else the app default, unless the viewer picked one here.
 */
export function WeatherMap({
  center,
  zoom,
  label,
  className = "",
  onReady,
  actions = true,
  actionsAt = "bottom",
  file,
  legend,
  when,
  pins,
  onShare,
  card,
  page: pageProp,
  style: forced,
  colors: extra,
  prefer,
  flat,
  view: viewProp,
  onFail,
}: Props) {
  const box = useRef<HTMLDivElement>(null);
  const path = usePathname();
  const page = pageProp ?? (path.split("/")[1] || "home");
  /** Saved basemap colors plus the editor's live ones (read in effects and handlers only). */
  const colorsNow = () => {
    const c = readMapConfig().colors;
    return extra ? { ...c, ...extra } : c;
  };
  const [provider, setProvider] = useState<MapProvider | null>(null);
  const [failed, setFailed] = useState(false);
  const [style, setStyle] = useState<StyleId | null>(null);
  const [terrain, setTerrainOn] = useState(false);
  const live = useRef<AnyMap | null>(null);
  const base = useRef<Basemap | null>(null);
  const rt = useRef<Runtime | null>(null);
  /** The picture the share buttons give: the card, or only the map and its key. */
  // Read the moment the picture is taken: a looping map moves on while one is being made.
  const shown = useRef({ when, pins });
  useEffect(() => {
    shown.current = { when, pins };
  });
  const make = async (plain: boolean) => {
    if (!live.current) throw new Error("the map isn't up yet");
    onShare?.();
    const { drawPins, mapShot } = await import("./snapshot");
    const shot = await mapShot(live.current);
    const at = shown.current;
    if (at.pins?.length) drawPins(live.current, shot, at.pins);
    return card
      ? card(shot, plain)
      : (await import("@/features/share/liveCard")).liveCard(
          shot,
          { label, when: at.when, key: legend },
          plain,
        );
  };
  // The first values are used to create the map; later changes are the page's to apply.
  const init = useRef({
    center,
    zoom,
    onReady,
    forced,
    page,
    extra,
    prefer,
    flat,
    viewProp,
    onFail,
  });
  const opts = (s: StyleId, t = terrain): StyleOpts => ({
    terrain: t,
    readable: true,
    accent: readMapConfig().settings.accent[s]
      ? rt.current?.themeAccent()
      : undefined,
    phone: window.matchMedia("(max-width: 639px)").matches,
    flat,
  });

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let map: AnyMap | null = null;
    let disposed = false;
    const { onReady, forced, page, extra, prefer, flat, viewProp, onFail } =
      init.current;
    const low = document.documentElement.dataset.tier === "low";
    const params = new URLSearchParams(location.search);
    const cfg = readMapConfig();
    const colors = extra ? { ...cfg.colors, ...extra } : cfg.colors;
    // Set once the basemap code has loaded (below), before either map starts.
    let first: StyleId = "vip-gold";
    let t3d = false;
    let o: StyleOpts = {};
    // The owner's view for this page (Admin → Maps): 3D, globe, and where the camera opens.
    // Read once the runtime has loaded (below), before either map starts.
    let v: MapView = {};
    let globeOn = false;
    let cam: MapView["camera"] | null = null;
    let center = init.current.center;
    let zoom = init.current.zoom;
    let pitch = 0;
    let bearing = 0;

    const ready = (m: AnyMap, p: MapProvider) => {
      if (disposed) return;
      live.current = m;
      setFailed(false);
      const R = rt.current!;
      base.current = R.startBasemap(m, first, p);
      if (t3d) R.setTerrain(m, true, first, cam ? pitch : undefined);
      if (globeOn && p === "maplibre") R.setGlobe(m, p, true);
      setProvider(p);
      setStyle(first);
      setTerrainOn(t3d);
      const b = base.current!;
      const ctl: MapCtl = {
        swap: (next, so = {}) =>
          new Promise<void>((done) => {
            if (b.style === next) return done();
            const t = !low && !flat && (so.terrain ?? R.terrainByDefault(next));
            R.swapBasemap(
              m,
              b,
              p,
              next,
              colors,
              {
                terrain: t,
                readable: so.readable ?? true,
                phone: window.matchMedia("(max-width: 639px)").matches,
                flat,
              },
              () => {
                R.setTerrain(m, t, next);
                done();
              },
            );
          }),
        terrain: (on, times) =>
          R.setTerrain(m, on && !low && !flat, b.style, undefined, times),
        globe: (on) => R.setGlobe(m, p, on),
      };
      onReady?.({ map: m, provider: p, style: first, ctl });
    };

    const startMaplibre = async () => {
      const [ml] = await Promise.all([
        import("maplibre-gl"),
        import("maplibre-gl/dist/maplibre-gl.css"),
      ]);
      if (disposed) return;
      setUp(ml);
      const m = new ml.Map({
        container: el,
        style: rt.current!.buildStyle("maplibre", first, colors, o) as never,
        center,
        zoom,
        pitch,
        bearing,
        maxPitch: 80,
        pixelRatio: mapDots(),
        fadeDuration: low ? 0 : 300,
        attributionControl: { compact: true },
      });
      map = m;
      let up = false;
      // The style, not "load": that one waits for every tile, so a single slow or missing tile
      // left the map on screen with none of the page's data (bug 460).
      m.once("style.load", () => {
        up = true;
        ready(m, "maplibre");
      });
      // Only a style that never loads is a failed map; a missing tile later is not (bug 152).
      m.on("error", () => {
        if (!up) setFailed(true);
      });
    };

    const startMapbox = async (token: string) => {
      const [{ default: mb }] = await Promise.all([
        import("mapbox-gl"),
        import("mapbox-gl/dist/mapbox-gl.css"),
      ]);
      if (disposed) return;
      capDots();
      // One worker on a phone: each one evaluates the 1.1 MB worker script again (W8-4).
      if (window.matchMedia("(max-width: 639px)").matches)
        (mb as unknown as { workerCount: number }).workerCount = 1;
      const m = new mb.Map({
        container: el,
        accessToken: token,
        style: rt.current!.buildStyle("mapbox", first, colors, o) as never,
        center,
        zoom,
        pitch,
        bearing,
        projection: globeOn ? "globe" : "mercator",
        maxPitch: 80,
        antialias: !low,
        fadeDuration: low ? 0 : 300,
        // The credits fold into a small "i" (fix list 9); the Mapbox logo stays, as its terms ask.
        attributionControl: false,
      });
      m.addControl(new mb.AttributionControl({ compact: true }));
      map = m;
      let loaded = false;
      m.once("style.load", () => {
        loaded = true;
        ready(m, "mapbox");
      });
      m.on("error", () => {
        if (loaded || disposed) return;
        loaded = true; // fall back once
        m.remove();
        map = null;
        void startMaplibre();
      });
    };

    (async () => {
      const R = (rt.current ??= await import("./runtime"));
      v = viewProp ?? R.viewFor(cfg.settings, page);
      globeOn = !low && !!v.globe;
      cam = (globeOn ? v.globeCamera : v.camera) ?? null;
      center = cam?.center ?? init.current.center;
      // Globe View without a saved camera opens far enough out to look like a globe.
      zoom =
        cam?.zoom ??
        (globeOn ? Math.min(init.current.zoom, 2) : init.current.zoom);
      pitch = cam?.pitch ?? 0;
      bearing = cam?.bearing ?? 0;
      first = R.firstStyle(page, forced, cfg.settings);
      t3d = !low && !flat && (v.terrain ?? R.terrainByDefault(first));
      o = {
        terrain: t3d,
        sun: first === "golden-hour" ? await R.liveSun(...center) : undefined,
        readable: true,
        accent: cfg.settings.accent[first] ? R.themeAccent() : undefined,
        phone: window.matchMedia("(max-width: 639px)").matches,
        flat,
      };
      const token = mapboxToken();
      // `?maplibre=1` tries the fallback maps without spending a Mapbox load.
      const useMapbox =
        prefer !== "maplibre" &&
        params.get("maplibre") !== "1" &&
        !isOpenStyle(first) &&
        (await claimMapbox(
          token,
          process.env.NEXT_PUBLIC_SUPABASE_URL,
          process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
        ));
      if (disposed) return;
      if (useMapbox && token) await startMapbox(token);
      else await startMaplibre();
    })().catch(() => {
      if (disposed) return;
      setFailed(true);
      onFail?.();
    });

    return () => {
      disposed = true;
      base.current?.detach();
      map?.remove();
    };
  }, []);

  // The color editor's live preview: rebuild the basemap as colors change (debounced).
  const colorSig = extra ? JSON.stringify(extra) : "";
  useEffect(() => {
    if (!colorSig || !live.current || !base.current || !provider || !style)
      return;
    const t = setTimeout(() => {
      const m = live.current,
        b = base.current;
      if (m && b && rt.current)
        rt.current.swapBasemap(
          m,
          b,
          provider,
          b.style,
          colorsNow(),
          opts(b.style),
          () => {},
        );
    }, 350);
    return () => clearTimeout(t);
    // Only a change of the edited colors rebuilds; the rest is read at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [colorSig]);

  // A page (or the admin preview) that forces a style can change it later.
  useEffect(() => {
    const m = live.current,
      b = base.current;
    const R = rt.current;
    if (!forced || !m || !b || !R || !provider || forced === b.style) return;
    R.swapBasemap(
      m,
      b,
      provider,
      forced,
      colorsNow(),
      opts(forced, false),
      () => {
        R.setTerrain(m, false, forced);
      },
    );
    setStyle(forced);
    // Only the forced style drives this; colors and options are read at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [forced, provider]);

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border border-line bg-surface ${className}`}
      role="region"
      aria-label={label}
      data-map
      data-provider={provider ?? undefined}
      data-style={style ?? undefined}
    >
      {/* Not absolutely positioned: the map libraries set position: relative on this element. */}
      <div ref={box} className="h-full w-full" />
      {actions && provider && (
        <CardButtons
          make={make}
          title={label}
          file={
            file ??
            `sswx-${label
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, "-")
              .slice(0, 40)}`
          }
          label="Share"
          look={actionsAt === "top" ? "corner" : "map"}
          className={`absolute z-10 ${actionsAt === "top" ? "top-2 right-2" : "bottom-9 left-2"}`}
        />
      )}
      {failed && (
        <p className="absolute inset-0 grid place-items-center p-4 text-center text-sm text-muted">
          The map could not load. Check your connection and reopen this page.
        </p>
      )}
    </div>
  );
}
