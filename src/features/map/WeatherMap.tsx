"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import dynamic from "next/dynamic";
import { Download, Share2 } from "lucide-react";
import type { Map as MapboxMap } from "mapbox-gl";
import type { Map as MaplibreMap } from "maplibre-gl";
import type { Colors } from "@/lib/colors/pick";
import { claimMapbox, mapboxToken, type MapProvider } from "./provider";
import { readMapConfig } from "./config";
import type { StyleId, StyleOpts } from "./styles/types";
import type { Basemap } from "./basemap";

type Runtime = typeof import("./runtime");
const StylePicker = dynamic(
  () => import("./StylePicker").then((m) => m.StylePicker),
  { ssr: false },
);

export type AnyMap = MapboxMap | MaplibreMap;
/** Swap the basemap, turn 3D terrain or the globe view on and off (TV, admin view editor). */
export type MapCtl = {
  swap: (
    style: StyleId,
    o?: { terrain?: boolean; readable?: boolean },
  ) => Promise<void>;
  terrain: (on: boolean) => void;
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
  /** Download/Share buttons (on unless a page turns them off); `file` names the PNG. */
  actions?: boolean;
  file?: string;
  /** Any other page's own share card, drawn around the map's picture. */
  card?: (shot: HTMLCanvasElement) => Promise<Blob>;
  /** Admin → Maps page id; defaults to the first part of the address. */
  page?: string;
  /** Forces a basemap (previews, Satellite Studio). */
  style?: StyleId;
  /** The style menu (on unless a page turns it off). */
  picker?: boolean;
  /** Color overrides on top of the saved ones (the color editor's live preview). */
  colors?: Colors;
  /** "maplibre" skips Mapbox (free tiles, no map load spent): homepage TV. */
  prefer?: MapProvider;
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
  file,
  card,
  page: pageProp,
  style: forced,
  picker = true,
  colors: extra,
  prefer,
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
  const [globe, setGlobeOn] = useState(false);
  const [readable, setReadable] = useState(true);
  const live = useRef<AnyMap | null>(null);
  const base = useRef<Basemap | null>(null);
  const rt = useRef<Runtime | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async (share: boolean) => {
    if (!live.current || busy) return;
    setBusy(true);
    try {
      const { mapPng, grab, saveOrShare } = await import("./snapshot");
      const blob = card
        ? await card(await grab(live.current))
        : await mapPng(live.current, label);
      const name =
        file ??
        `sswx-${label
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .slice(0, 40)}`;
      await saveOrShare(blob, name, label, share);
    } catch {
      /* closed the share sheet, or the map wasn't drawn yet */
    } finally {
      setBusy(false);
    }
  };
  // The first values are used to create the map; later changes are the page's to apply.
  const init = useRef({ center, zoom, onReady, forced, page, extra, prefer });
  const opts = (s: StyleId, t = terrain): StyleOpts => ({
    terrain: t,
    readable,
    accent: readMapConfig().settings.accent[s]
      ? rt.current?.themeAccent()
      : undefined,
    phone: window.matchMedia("(max-width: 639px)").matches,
  });

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let map: AnyMap | null = null;
    let disposed = false;
    const { center, zoom, onReady, forced, page, extra, prefer } = init.current;
    const low = document.documentElement.dataset.tier === "low";
    const params = new URLSearchParams(location.search);
    const cfg = readMapConfig();
    const colors = extra ? { ...cfg.colors, ...extra } : cfg.colors;
    // Set once the basemap code has loaded (below), before either map starts.
    let first: StyleId = "vip-gold";
    let t3d = false;
    let o: StyleOpts = {};

    const ready = (m: AnyMap, p: MapProvider) => {
      if (disposed) return;
      live.current = m;
      const R = rt.current!;
      base.current = R.startBasemap(m, first);
      if (t3d) R.setTerrain(m, true, first);
      setProvider(p);
      setStyle(first);
      setTerrainOn(t3d);
      const b = base.current!;
      const ctl: MapCtl = {
        swap: (next, so = {}) =>
          new Promise<void>((done) => {
            if (b.style === next) return done();
            const t = !low && (so.terrain ?? R.terrainByDefault(next));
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
              },
              () => {
                R.setTerrain(m, t, next);
                done();
              },
            );
          }),
        terrain: (on) => R.setTerrain(m, on && !low, b.style),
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
      ml.setWorkerUrl(
        `/vendor/maplibre/${ml.getVersion()}/maplibre-gl-worker.mjs`,
      );
      const m = new ml.Map({
        container: el,
        style: rt.current!.buildStyle("maplibre", first, colors, o) as never,
        center,
        zoom,
        maxPitch: 80,
        fadeDuration: low ? 0 : 300,
        attributionControl: { compact: true },
      });
      map = m;
      let up = false;
      m.once("load", () => {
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
      const m = new mb.Map({
        container: el,
        accessToken: token,
        style: rt.current!.buildStyle("mapbox", first, colors, o) as never,
        center,
        zoom,
        projection: "mercator",
        maxPitch: 80,
        antialias: !low,
        fadeDuration: low ? 0 : 300,
        attributionControl: true,
      });
      map = m;
      let loaded = false;
      m.once("load", () => {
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
      first = R.firstStyle(page, forced, cfg.settings);
      t3d = !low && R.terrainByDefault(first);
      o = {
        terrain: t3d,
        readable: true,
        accent: cfg.settings.accent[first] ? R.themeAccent() : undefined,
        phone: window.matchMedia("(max-width: 639px)").matches,
      };
      const token = mapboxToken();
      // `?maplibre=1` tries the fallback maps without spending a Mapbox load.
      const useMapbox =
        prefer !== "maplibre" &&
        params.get("maplibre") !== "1" &&
        (await claimMapbox(
          token,
          process.env.NEXT_PUBLIC_SUPABASE_URL,
          process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
        ));
      if (disposed) return;
      if (useMapbox && token) await startMapbox(token);
      else await startMaplibre();
    })().catch(() => !disposed && setFailed(true));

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

  const pickStyle = (next: StyleId) => {
    const m = live.current,
      b = base.current;
    const R = rt.current;
    if (!m || !b || !R || !provider || next === b.style) return;
    const low = document.documentElement.dataset.tier === "low";
    const t3d =
      !low && (terrain || R.terrainByDefault(next)) && next !== "classic";
    R.swapBasemap(m, b, provider, next, colorsNow(), opts(next, t3d), () => {
      R.setTerrain(m, t3d, next);
      if (globe) R.setGlobe(m, provider, true);
    });
    setStyle(next);
    setTerrainOn(t3d);
    R.rememberStyle(page, next);
  };
  const toggleTerrain = (on: boolean) => {
    const m = live.current,
      b = base.current;
    if (!m || !b || !rt.current) return;
    rt.current.setTerrain(m, on, b.style);
    setTerrainOn(on);
  };
  const toggleGlobe = (on: boolean) => {
    if (!live.current || !provider || !rt.current) return;
    rt.current.setGlobe(live.current, provider, on);
    setGlobeOn(on);
  };
  const toggleReadable = (on: boolean) => {
    const m = live.current as unknown as {
      setPaintProperty: (l: string, k: string, v: number) => void;
    } | null;
    if (!m) return;
    const paint = on
      ? {
          "raster-brightness-max": 0.5,
          "raster-saturation": -0.6,
          "raster-contrast": 0.1,
        }
      : {
          "raster-brightness-max": 1,
          "raster-saturation": 0,
          "raster-contrast": 0,
        };
    for (const [k, v] of Object.entries(paint))
      m.setPaintProperty("goes", k, v);
    setReadable(on);
  };
  const low =
    typeof document !== "undefined" &&
    document.documentElement.dataset.tier === "low";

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
        <div className="absolute bottom-9 left-2 z-10 flex gap-1.5">
          {([false, true] as const).map((share) => (
            <button
              key={String(share)}
              type="button"
              disabled={busy}
              onClick={() => save(share)}
              aria-label={share ? "Share this map" : "Download this map"}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line bg-bg/80 px-2.5 text-xs font-bold text-text backdrop-blur"
            >
              {share ? (
                <Share2 className="size-4 text-accent" aria-hidden />
              ) : (
                <Download className="size-4 text-accent" aria-hidden />
              )}
              {share ? "Share" : "Download"}
            </button>
          ))}
        </div>
      )}
      {picker && provider && style && !forced && (
        <StylePicker
          style={style}
          onStyle={pickStyle}
          terrain={terrain}
          onTerrain={low || style === "classic" ? undefined : toggleTerrain}
          globe={globe}
          onGlobe={low ? undefined : toggleGlobe}
          readable={readable}
          onReadable={toggleReadable}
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
