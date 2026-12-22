"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { Map as MaplibreMap, Marker } from "maplibre-gl";
import { WeatherMap, type ReadyMap } from "@/features/map/WeatherMap";
import { useTier } from "@/features/motion/useTier";
import type { Outlook, Storm } from "@/lib/tropical/nhc";
import s from "./TropicsGlobe.module.css";

/**
 * Live 3D globe for the tropics (W6-12): the latest satellite wrapped around a globe (NASA
 * GIBS: yesterday's true color everywhere, with GOES East and West GeoColor on top, true color
 * by day blended with infrared at night, refreshed every 10 minutes), NHC's cones, tracks and
 * warnings drawn on it, and each storm a spinning hurricane mark sized by strength. It opens on
 * the whole tropics, flies to the strongest storm and slowly orbits it until someone touches
 * the globe; the chips fly to any other storm. Low end phones and reduced motion get the flat
 * map without the orbit.
 */

const GIBS = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best";
const tiles = (layer: string, time: string, level: number, ext: string) =>
  `${GIBS}/${layer}/default/${time}/GoogleMapsCompatible_Level${level}/{z}/{y}/{x}.${ext}`;

/** GeoColor's newest frame that is surely out: 40 minutes ago, on the 10 minute mark. */
export function geoColorTime(now: number) {
  const t = Math.floor((now - 40 * 60_000) / 600_000) * 600_000;
  return new Date(t).toISOString().replace(/\.\d{3}Z$/, "Z");
}
/** Yesterday's daily true color (today's is still filling in). */
export function trueColorDay(now: number) {
  return new Date(now - 86_400_000).toISOString().slice(0, 10);
}

/** How big a storm's mark is, by its winds (knots). */
export const markSize = (kt: number) =>
  kt >= 96 ? 64 : kt >= 64 ? 52 : kt >= 34 ? 40 : 30;

function HurricaneMark({ color, size }: { color: string; size: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden>
      <defs>
        <radialGradient id="tg-eye" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={color} stopOpacity="0.55" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="32" cy="32" r="30" fill="url(#tg-eye)" />
      <g className={s.spin}>
        <path
          d="M32 6c-9 0-17 6-19 14 5-5 11-7 17-6-9 3-15 10-15 18 0 9 7 16 17 16 9 0 17-6 19-14-5 5-11 7-17 6 9-3 15-10 15-18 0-9-7-16-17-16Z"
          fill={color}
          fillOpacity="0.9"
          stroke="#fff"
          strokeOpacity="0.85"
          strokeWidth="1.5"
        />
        <circle cx="32" cy="32" r="5" fill="#05070f" />
      </g>
    </svg>
  );
}

export function TropicsGlobe({
  geo,
  storms,
}: {
  geo: Outlook["geo"];
  storms: Storm[];
}) {
  const tier = useTier();
  const low = tier === "low";
  const map = useRef<MaplibreMap | null>(null);
  const orbit = useRef(0);
  const touched = useRef(false);
  const markers = useRef<Marker[]>([]);
  const order = useMemo(
    () => [...storms].sort((a, b) => b.kt - a.kt),
    [storms],
  );
  // The names are HTML over the globe: its picture draws them itself.
  const pins = useMemo(
    () =>
      order.map((st) => ({
        lon: st.lon,
        lat: st.lat,
        text: `${st.name.toUpperCase()} · ${st.mph} MPH`,
        color: st.color,
      })),
    [order],
  );
  const [focus, setFocus] = useState<string | null>(order[0]?.id ?? null);
  const [mounts, setMounts] = useState<
    { id: string; el: HTMLElement; st: Storm }[]
  >([]);

  const calm = () =>
    low || matchMedia("(prefers-reduced-motion: reduce)").matches;

  const stopOrbit = () => {
    cancelAnimationFrame(orbit.current);
    orbit.current = 0;
  };
  const startOrbit = (around: Storm | null) => {
    const m = map.current;
    if (!m || calm() || touched.current) return;
    stopOrbit();
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(64, now - last);
      last = now;
      if (around) m.setBearing(m.getBearing() + dt * 0.004);
      else {
        const c = m.getCenter();
        m.setCenter([c.lng + dt * 0.004, c.lat]);
      }
      orbit.current = requestAnimationFrame(step);
    };
    orbit.current = requestAnimationFrame(step);
  };
  const flyTo = (st: Storm, first = false) => {
    const m = map.current;
    if (!m) return;
    stopOrbit();
    setFocus(st.id);
    const cam = {
      center: [st.lon, st.lat] as [number, number],
      zoom: low ? 4 : 3.4,
      pitch: low ? 0 : 32,
      bearing: low ? 0 : -12,
    };
    if (calm()) {
      m.jumpTo(cam);
      return;
    }
    m.flyTo({ ...cam, duration: first ? 5200 : 3200, essential: true });
    m.once("moveend", () => startOrbit(st));
  };

  useEffect(
    () => () => {
      stopOrbit();
      markers.current.forEach((k) => k.remove());
    },
    [],
  );

  const ready = async ({ map: any, ctl }: ReadyMap) => {
    const m = any as unknown as MaplibreMap;
    map.current = m;
    if (!low) ctl.globe(true);
    const now = Date.now();
    const before = m.getStyle().layers?.find((l) => l.type === "symbol")?.id;
    const raster = (id: string, url: string, max: number, op: number) => {
      m.addSource(id, {
        type: "raster",
        tiles: [url],
        tileSize: 256,
        maxzoom: max,
        attribution: "NASA GIBS",
      });
      m.addLayer(
        {
          id,
          type: "raster",
          source: id,
          paint: { "raster-opacity": op, "raster-fade-duration": 400 },
        },
        before,
      );
    };
    raster(
      "tg-true",
      tiles(
        "VIIRS_SNPP_CorrectedReflectance_TrueColor",
        trueColorDay(now),
        9,
        "jpg",
      ),
      9,
      0.85,
    );
    const gc = geoColorTime(now);
    raster("tg-west", tiles("GOES-West_ABI_GeoColor", gc, 7, "png"), 7, 0.95);
    raster("tg-east", tiles("GOES-East_ABI_GeoColor", gc, 7, "png"), 7, 0.95);
    const add = (id: string, data: GeoJSON.FeatureCollection) =>
      m.addSource(id, { type: "geojson", data });
    add("tg-cones", geo.cones as GeoJSON.FeatureCollection);
    add("tg-tracks", geo.tracks as GeoJSON.FeatureCollection);
    add("tg-past", geo.past as GeoJSON.FeatureCollection);
    add("tg-warn", geo.warnings as GeoJSON.FeatureCollection);
    add("tg-pts", geo.points as GeoJSON.FeatureCollection);
    m.addLayer({
      id: "tg-cones-fill",
      type: "fill",
      source: "tg-cones",
      paint: { "fill-color": ["get", "color"], "fill-opacity": 0.16 },
    });
    m.addLayer({
      id: "tg-cones-line",
      type: "line",
      source: "tg-cones",
      paint: {
        "line-color": ["get", "color"],
        "line-width": 2,
        "line-dasharray": [2, 1.5],
      },
    });
    m.addLayer({
      id: "tg-warn",
      type: "line",
      source: "tg-warn",
      paint: { "line-color": ["get", "color"], "line-width": 4 },
    });
    m.addLayer({
      id: "tg-past",
      type: "line",
      source: "tg-past",
      paint: {
        "line-color": ["coalesce", ["get", "color"], "#c9cbd6"],
        "line-width": 2,
        "line-opacity": 0.7,
      },
    });
    m.addLayer({
      id: "tg-tracks",
      type: "line",
      source: "tg-tracks",
      paint: { "line-color": "#e8e9f0", "line-width": 2.2 },
    });
    m.addLayer({
      id: "tg-pts",
      type: "circle",
      source: "tg-pts",
      paint: {
        "circle-radius": 4,
        "circle-color": ["get", "color"],
        "circle-stroke-color": "#05070f",
        "circle-stroke-width": 1.5,
      },
    });
    // The storms: spinning marks pinned to the globe.
    const { Marker: Mk } = await import("maplibre-gl");
    const made = order.map((st) => {
      const el = document.createElement("div");
      el.className = s.mark;
      const k = new Mk({ element: el }).setLngLat([st.lon, st.lat]).addTo(m);
      markers.current.push(k);
      return { id: st.id, el, st };
    });
    setMounts(made);
    const stop = () => {
      touched.current = true;
      stopOrbit();
    };
    m.on("mousedown", stop);
    m.on("touchstart", stop);
    m.on("wheel", stop);
    // Open on the whole tropics, then go to the strongest storm.
    m.jumpTo({ center: [-62, 18], zoom: low ? 2 : 1.35, pitch: 0, bearing: 0 });
    if (order[0]) setTimeout(() => flyTo(order[0], true), calm() ? 0 : 1400);
    else startOrbit(null);
  };

  return (
    <div className={s.wrap}>
      <WeatherMap
        center={[-62, 18]}
        zoom={1.35}
        label="The tropics on a live 3D globe"
        className={s.map}
        onReady={ready}
        prefer="maplibre"
        file="sswx-tropics-globe"
        pins={pins}
        onShare={() => {
          touched.current = true;
          stopOrbit();
        }}
      />
      {mounts.map(({ id, el, st }) => (
        <MarkPortal key={id} el={el}>
          <HurricaneMark color={st.color} size={markSize(st.kt)} />
          <span className={s.markName}>
            {st.name.toUpperCase()} · {st.mph} MPH
          </span>
        </MarkPortal>
      ))}
      {order.length > 0 ? (
        <div className={s.chips} role="group" aria-label="Fly to a storm">
          {order.map((st) => (
            <button
              key={st.id}
              type="button"
              className={s.chip}
              aria-pressed={focus === st.id}
              onClick={() => {
                touched.current = false;
                flyTo(st);
              }}
            >
              <i style={{ background: st.color }} aria-hidden />
              {st.name}
              <small>{st.tier}</small>
            </button>
          ))}
        </div>
      ) : (
        <p className={s.quiet}>
          No active storms right now: the globe turns over the tropics.
        </p>
      )}
    </div>
  );
}

function MarkPortal({
  el,
  children,
}: {
  el: HTMLElement;
  children: ReactNode;
}) {
  return createPortal(children, el);
}
