"use client";

import { useEffect, useRef, useState } from "react";
import type { GeoJSONSource, Map as MaplibreMap } from "maplibre-gl";
import { WeatherMap, type ReadyMap } from "@/features/map/WeatherMap";
import type { MapKey } from "@/features/share/card";
import type { Colors } from "@/lib/colors/pick";
import { fireLook } from "@/lib/fire/style";
import { inColors } from "@/lib/colors/cv";

type Layer = "none" | "day1" | "day2";
const empty = { type: "FeatureCollection" as const, features: [] };

/**
 * Wildfires and an optional SPC fire outlook day (W6F redesign, after Wildfire II): each fire
 * an ember glow sized by acres around a containment-colored core, fires under 25% contained
 * pulsing, and burn areas with a glowing edge.
 */
export function FireMap({
  outlook,
  focus,
  onPick,
  colors = {},
  legend,
}: {
  colors?: Colors;
  /** What the marks' colors mean, for the map's pictures. */
  legend?: MapKey;
  outlook: Layer;
  /** Fly here when it changes (a fire picked from the list). */
  focus: { lat: number; lon: number; acres: number } | null;
  onPick: (id: string | null) => void;
}) {
  const map = useRef<MaplibreMap | null>(null);
  const [ready, setReady] = useState(false);
  const pick = useRef(onPick);
  useEffect(() => {
    pick.current = onPick;
  }, [onPick]);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    let live = true;
    const load = (src: string, url: string) =>
      fetch(inColors(url))
        .then((r) => (r.ok ? r.json() : empty))
        .then((g) => {
          if (live) (m.getSource(src) as GeoJSONSource | undefined)?.setData(g);
        })
        .catch(() => {});
    load("fires", "/api/fire/map?layer=fires");
    load("perims", "/api/fire/map?layer=perimeters");
    return () => {
      live = false;
    };
  }, [ready]);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const src = m.getSource("outlook") as GeoJSONSource | undefined;
    if (outlook === "none") src?.setData(empty);
    else
      fetch(inColors(`/api/fire/map?layer=${outlook}`))
        .then((r) => (r.ok ? r.json() : empty))
        .then((g) => src?.setData(g))
        .catch(() => {});
  }, [outlook, ready]);

  useEffect(() => {
    if (focus && map.current)
      map.current.flyTo({
        center: [focus.lon, focus.lat],
        zoom: focus.acres > 20000 ? 8 : 10,
        duration: 1100,
      });
  }, [focus]);

  // Uncontained fires breathe: a ring grows out and fades (paint only, ~20 fps, off for
  // reduced motion).
  useEffect(() => {
    const m = map.current;
    if (!m || !ready || matchMedia("(prefers-reduced-motion: reduce)").matches)
      return;
    let raf = 0;
    let last = 0;
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      if (t - last < 50 || document.hidden) return;
      last = t;
      const k = (t % 2200) / 2200;
      if (!m.getLayer("fires-pulse")) return;
      m.setPaintProperty("fires-pulse", "circle-radius", [
        "*",
        ["get", "r"],
        1 + k * 1.8,
      ]);
      m.setPaintProperty("fires-pulse", "circle-stroke-opacity", 0.9 * (1 - k));
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [ready]);

  const onReady = ({ map: any }: ReadyMap) => {
    const m = any as unknown as MaplibreMap;
    const burn = fireLook(colors, "burn");
    const edge = fireLook(colors, "burnEdge");
    const ember = fireLook(colors, "ember");
    const core = fireLook(colors, "core");
    m.addSource("outlook", { type: "geojson", data: empty });
    m.addSource("perims", { type: "geojson", data: empty });
    m.addSource("fires", { type: "geojson", data: empty });
    m.addLayer({
      id: "outlook",
      type: "fill",
      source: "outlook",
      paint: { "fill-color": ["get", "color"], "fill-opacity": 0.3 },
    });
    m.addLayer({
      id: "outlook-line",
      type: "line",
      source: "outlook",
      paint: { "line-color": ["get", "color"], "line-width": 1.5 },
    });
    m.addLayer({
      id: "perims",
      type: "fill",
      source: "perims",
      paint: { "fill-color": burn, "fill-opacity": 0.32 },
    });
    m.addLayer({
      id: "perims-glow",
      type: "line",
      source: "perims",
      paint: {
        "line-color": edge,
        "line-width": 7,
        "line-blur": 6,
        "line-opacity": 0.55,
      },
    });
    m.addLayer({
      id: "perims-line",
      type: "line",
      source: "perims",
      paint: { "line-color": edge, "line-width": 1.3 },
    });
    // Ember glow, then a pulse ring on the least contained, then the dot itself.
    m.addLayer({
      id: "fires-glow",
      type: "circle",
      source: "fires",
      paint: {
        "circle-radius": ["*", ["get", "r"], 2.9],
        "circle-color": ember,
        "circle-blur": 1,
        "circle-opacity": [
          "interpolate",
          ["linear"],
          ["get", "acres"],
          10,
          0.45,
          10000,
          0.65,
          100000,
          0.85,
        ],
      },
    });
    m.addLayer({
      id: "fires-pulse",
      type: "circle",
      source: "fires",
      filter: ["==", ["get", "contain"], "low"],
      paint: {
        "circle-radius": ["get", "r"],
        "circle-color": "rgba(0,0,0,0)",
        "circle-stroke-color": ["get", "color"],
        "circle-stroke-width": 1.6,
        "circle-stroke-opacity": 0.8,
      },
    });
    m.addLayer({
      id: "fires",
      type: "circle",
      source: "fires",
      layout: { "circle-sort-key": ["get", "acres"] },
      paint: {
        "circle-radius": ["get", "r"],
        "circle-color": ["get", "color"],
        "circle-opacity": 0.95,
        "circle-stroke-color": core,
        "circle-stroke-width": 1.4,
        "circle-stroke-opacity": 0.85,
      },
    });
    // A hot center, so each fire reads as an ember rather than a flat dot.
    m.addLayer({
      id: "fires-core",
      type: "circle",
      source: "fires",
      layout: { "circle-sort-key": ["get", "acres"] },
      paint: {
        "circle-radius": ["*", ["get", "r"], 0.38],
        "circle-color": core,
        "circle-blur": 0.6,
        "circle-opacity": 0.9,
      },
    });
    m.on("click", "fires", (e) =>
      pick.current(
        String(
          (e as unknown as { features: { properties: { id: string } }[] })
            .features[0]?.properties.id ?? "",
        ),
      ),
    );
    m.on("mouseenter", "fires", () => (m.getCanvas().style.cursor = "pointer"));
    m.on("mouseleave", "fires", () => (m.getCanvas().style.cursor = ""));
    map.current = m;
    setReady(true);
  };

  return (
    <WeatherMap
      center={[-110, 40]}
      zoom={3}
      label="Wildfires and fire weather map"
      legend={legend}
      className="h-[58dvh] min-h-80"
      onReady={onReady}
    />
  );
}
