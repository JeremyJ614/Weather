"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { ReadyMap } from "./WeatherMap";
import { TERRAIN_SOURCE } from "./styles/types";
import { PRODUCTS, resilientTileUrl } from "@/lib/radar/products";
import { inColors } from "@/lib/colors/cv";

/**
 * StormSync Panorama (docs/13 §4): the country tilted in 3D on VIP Gold, terrain raised, NASA
 * city lights glowing gold, live radar and SPC Day 1 draped on top, slowly orbiting. Created
 * only when scrolled into view so it doesn't spend a map load on every homepage visit.
 */
const WeatherMap = dynamic(
  () => import("./WeatherMap").then((m) => m.WeatherMap),
  { ssr: false },
);
const BM =
  "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png";

type M = {
  addSource: (id: string, s: object) => void;
  addLayer: (l: object, before?: string) => void;
  setTerrain: (t: object | null) => void;
  getBearing: () => number;
  rotateTo: (b: number, o: object) => void;
  on: (t: string, f: () => void) => void;
  jumpTo: (o: object) => void;
};

export function Panorama() {
  const box = useRef<HTMLDivElement>(null);
  const [show, setShow] = useState(false);
  const [time, setTime] = useState("");
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => e.isIntersecting && (setShow(true), io.disconnect()),
      { rootMargin: "600px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const onReady = ({ map, provider }: ReadyMap) => {
    const m = map as unknown as M;
    const tier = document.documentElement.dataset.tier;
    const still =
      tier === "low" || matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (provider === "mapbox") {
      m.addSource("pano-bm", {
        type: "raster",
        tiles: [BM],
        tileSize: 256,
        maxzoom: 8,
      });
      m.addLayer({
        id: "pano-bm",
        type: "raster",
        source: "pano-bm",
        paint: {
          "raster-color": [
            "interpolate",
            ["linear"],
            ["raster-value"],
            0,
            "rgba(0,0,0,0)",
            0.14,
            "rgba(0,0,0,0)",
            0.3,
            "rgba(217,183,111,0.45)",
            0.6,
            "rgba(255,227,163,0.9)",
            1,
            "#ffffff",
          ],
          "raster-color-mix": [0.3, 0.59, 0.11, 0],
          "raster-color-range": [0, 1],
        },
      });
    }
    m.addSource("pano-radar", {
      type: "raster",
      tiles: [resilientTileUrl(PRODUCTS[0], Math.floor(Date.now() / 300_000))],
      tileSize: 256,
    });
    m.addLayer({
      id: "pano-radar",
      type: "raster",
      source: "pano-radar",
      paint: { "raster-opacity": 0.85 },
    });
    setTime(
      new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }),
    );
    fetch(inColors("/api/maps/geo?k=spc1"))
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((data: object) => {
        m.addSource("pano-spc", { type: "geojson", data });
        const solid = ["!=", ["get", "level"], 0];
        m.addLayer({
          id: "pano-spc-fill",
          type: "fill",
          source: "pano-spc",
          filter: solid,
          paint: { "fill-color": ["get", "fill"], "fill-opacity": 0.08 },
        });
        m.addLayer({
          id: "pano-spc-glow",
          type: "line",
          source: "pano-spc",
          filter: solid,
          paint: {
            "line-color": ["get", "fill"],
            "line-width": 12,
            "line-blur": 9,
            "line-opacity": 0.7,
          },
        });
        m.addLayer({
          id: "pano-spc-line",
          type: "line",
          source: "pano-spc",
          filter: solid,
          paint: { "line-color": ["get", "fill"], "line-width": 2.6 },
        });
      })
      .catch(() => {});
    if (tier === "low") return;
    m.jumpTo({ pitch: 58, bearing: -14 });
    const phone = innerWidth < 640;
    try {
      m.setTerrain({
        source: TERRAIN_SOURCE,
        exaggeration: phone ? 5 : tier === "high" ? 9 : 7,
      });
    } catch {
      /* classic style has no DEM */
    }
    if (still) return;
    let held = false;
    let last = performance.now();
    m.on("touchstart", () => (held = true));
    m.on("mousedown", () => (held = true));
    const spin = (now: number) => {
      if (!document.hidden && !held && box.current?.isConnected)
        m.rotateTo(m.getBearing() + ((now - last) / 1000) * 2, { duration: 0 });
      last = now;
      if (box.current?.isConnected) requestAnimationFrame(spin);
    };
    requestAnimationFrame(spin);
  };

  return (
    <section
      ref={box}
      className="grid scroll-mb-[72px] gap-2"
      aria-label="StormSync Panorama"
    >
      <h2 className="display text-xl text-accent">StormSync Panorama</h2>
      {show ? (
        <div className="relative">
          <WeatherMap
            center={[-93.5, 36.4]}
            zoom={innerWidth < 640 ? 3.3 : 4.05}
            label="StormSync Panorama: live radar and SPC Day 1 in 3D"
            when={time ? `Radar at ${time}` : undefined}
            className="h-[26rem]"
            style="vip-gold"
            page="home"
            actionsAt="top"
            onReady={onReady}
          />
          {time && (
            <span className="absolute top-2 left-2 rounded-full border border-line bg-bg/80 px-3 py-1 text-xs font-bold text-accent backdrop-blur">
              Live radar · SPC Day 1 · {time}
            </span>
          )}
        </div>
      ) : (
        <div className="h-[26rem] rounded-2xl border border-line bg-surface" />
      )}
    </section>
  );
}
