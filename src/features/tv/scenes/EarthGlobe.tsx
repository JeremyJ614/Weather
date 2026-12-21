"use client";

import { useEffect } from "react";
import { useMapScene, useScene } from "../core";
import { LegendCard } from "./kit";
import { PRODUCTS, resilientTileUrl } from "@/lib/radar/products";

const GIBS = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best";
const still = (layer: string, level: number) =>
  `${GIBS}/${layer}/default/default/GoogleMapsCompatible_Level${level}/{z}/{y}/{x}.png`;

/**
 * The Earth Watch globe: the whole Earth in space, U.S. radar, rain and snow, ocean temperature
 * and night lights on together, turning slowly from the US.
 */
export default function EarthGlobe() {
  const ctx = useScene();
  useEffect(() => {
    if (!ctx.ctl) return;
    ctx.ctl.globe(true);
    return () => ctx.ctl?.globe(false);
  }, [ctx.ctl]);

  useMapScene((kit) => {
    const ts = devicePixelRatio >= 1.5 && ctx.tier !== "low" ? 128 : 256;
    const add = (
      id: string,
      tiles: string,
      maxzoom: number,
      opacity: number,
    ) => {
      kit.src(id, { type: "raster", tiles: [tiles], tileSize: ts, maxzoom });
      kit.layer({
        id,
        type: "raster",
        source: id,
        paint: { "raster-opacity": opacity, "raster-fade-duration": 0 },
      });
    };
    add("tve-night", still("VIIRS_Black_Marble", 8), 8, 0.9);
    add("tve-sst", still("GHRSST_L4_MUR_Sea_Surface_Temperature", 7), 7, 0.72);
    add("tve-rain", still("IMERG_Precipitation_Rate_30min", 6), 6, 0.85);
    add(
      "tve-radar",
      resilientTileUrl(
        PRODUCTS.find((p) => p.id === "n0q")!,
        Math.floor(Date.now() / 300_000),
      ),
      10,
      0.9,
    );
    // Clean share page: the whole globe with a margin (globe radius ≈ 512·2^z / 2π px).
    const cv = kit.m.getCanvas();
    const z = ctx.opt.clean
      ? Math.log2(
          (0.4 *
            Math.min(cv.clientWidth || 400, cv.clientHeight || 600) *
            2 *
            Math.PI) /
            512,
        )
      : ctx.portrait
        ? 0.6
        : 1.35;
    let lon = -96;
    kit.m.jumpTo({ center: [lon, 28], zoom: z, pitch: 0, bearing: 0 });
    ctx.done();
    if (ctx.calm) return;
    let raf = 0;
    let t0 = performance.now();
    const spin = (t: number) => {
      lon -= ((t - t0) / 1000) * 2.2;
      t0 = t;
      kit.m.jumpTo({ center: [((lon + 540) % 360) - 180, 28], zoom: z });
      raf = requestAnimationFrame(spin);
    };
    raf = requestAnimationFrame(spin);
    return () => cancelAnimationFrame(raf);
  });

  return (
    <LegendCard
      title="Earth Watch"
      items={[
        { label: "U.S. radar", color: "#2ee86b" },
        { label: "Rain and snow (NASA IMERG)", color: "#5ac8fa" },
        { label: "Ocean temperature", color: "#ff9a3d" },
        { label: "Night lights", color: "#f5c86b" },
      ]}
    />
  );
}
