"use client";

import { useEffect, useState } from "react";
import { tvc } from "@/lib/tv/colors";
import { useFeed, type Kit, type SceneCtx } from "../../core";
import { alpha } from "./clip";

/**
 * The spotlight (U1): any state, several states or a named region lit on the map, the ground
 * around it dimmed, county lines inside and a glowing outline. The shapes come from
 * `/api/maps/area` (Census boundaries). The dimming is one picture laid on the map (the union of
 * the states is exact however they touch); the lines are vector layers, so they stay crisp.
 */
export type Poly = { type: string; coordinates: unknown };
export type AreaFC = {
  type: "FeatureCollection";
  features: {
    type: "Feature";
    properties: Record<string, string>;
    geometry: Poly;
  }[];
};
export type City = {
  n: string;
  st: string;
  lat: number;
  lon: number;
  pop: number;
};
export type AreaData = {
  codes: string[];
  names: string[];
  bounds: [number, number, number, number];
  states: AreaFC;
  counties: AreaFC;
  cities: City[];
};

/** `raw` empty: no spotlight (a video over the whole lower 48 reads nothing). */
export const useArea = (raw: string) =>
  useFeed<AreaData>(
    raw ? `/api/maps/area?s=${encodeURIComponent(raw)}` : null,
    86_400_000,
  );

const mercY = (lat: number) =>
  Math.log(
    Math.tan(Math.PI / 4 + (Math.max(-85, Math.min(85, lat)) * Math.PI) / 360),
  );
const unY = (y: number) =>
  ((2 * Math.atan(Math.exp(y)) - Math.PI / 2) * 180) / Math.PI;

export type Overlay = {
  url: string;
  coordinates: [
    [number, number],
    [number, number],
    [number, number],
    [number, number],
  ];
};

/** The extent the dimming picture covers: the area with room around it, so a camera drift never shows its edge. */
export function maskBox(b: [number, number, number, number]) {
  const dx = Math.max(6, (b[2] - b[0]) * 1.2);
  const dy = Math.max(4, (b[3] - b[1]) * 1.2);
  return [
    Math.max(-179, b[0] - dx),
    Math.max(-84, b[1] - dy),
    Math.min(179, b[2] + dx),
    Math.min(84, b[3] + dy),
  ] as [number, number, number, number];
}

/** Draws the states' outlines as one path on a canvas covering `box` in the map's own (Mercator) space; fill it nonzero, so states that touch or overlap add up. */
export function traceStates(
  g: CanvasRenderingContext2D,
  area: AreaData,
  box: [number, number, number, number],
  W: number,
  H: number,
) {
  const [w, s, e, n] = box;
  const my0 = mercY(s);
  const my1 = mercY(n);
  const X = (lon: number) => ((lon - w) / (e - w)) * W;
  const Y = (lat: number) => ((my1 - mercY(lat)) / (my1 - my0)) * H;
  g.beginPath();
  for (const f of area.states.features) {
    const polys =
      f.geometry.type === "Polygon"
        ? [f.geometry.coordinates as number[][][]]
        : (f.geometry.coordinates as number[][][][]);
    for (const p of polys)
      for (const r of p) {
        r.forEach(([lon, lat], i) =>
          i ? g.lineTo(X(lon), Y(lat)) : g.moveTo(X(lon), Y(lat)),
        );
        g.closePath();
      }
  }
}

/** The dimming picture (dark everywhere except inside the states), as an image the map can lay. */
export function useMask(
  area: AreaData | null,
  ctx: SceneCtx,
  colors: Record<string, string>,
): Overlay | null {
  const [out, setOut] = useState<Overlay | null>(null);
  const dim = tvc(colors, "tv:vid:dim");
  const low = ctx.tier === "low";
  useEffect(() => {
    if (!area) return;
    let on = true;
    let made: string | null = null;
    const box = maskBox(area.bounds);
    const [w, s, e, n] = box;
    const my0 = mercY(s);
    const my1 = mercY(n);
    const W = low ? 1400 : 2200;
    const H = Math.min(
      3000,
      Math.max(
        300,
        Math.round((W * (my1 - my0)) / (((e - w) * Math.PI) / 180)),
      ),
    );
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const g = c.getContext("2d")!;
    g.fillStyle = alpha(dim, 0.84);
    g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = "destination-out";
    g.fillStyle = "#000";
    traceStates(g, area, box, W, H);
    // Nonzero: states that overlap or touch simply add up.
    g.fill("nonzero");
    c.toBlob((b) => {
      if (!b || !on) return;
      made = URL.createObjectURL(b);
      setOut({
        url: made,
        coordinates: [
          [w, unY(my1)],
          [e, unY(my1)],
          [e, unY(my0)],
          [w, unY(my0)],
        ],
      });
    }, "image/png");
    return () => {
      on = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [area, low, dim]);
  return out;
}

/** Lays the spotlight on the map (all of it goes when the scene does). `under`: the id the dimming goes above. */
export function addSpotlight(
  kit: Kit,
  area: AreaData,
  mask: Overlay | null,
  colors: Record<string, string>,
  o: { counties?: boolean } = {},
) {
  const edge = tvc(colors, "tv:vid:edge");
  const county = tvc(colors, "tv:vid:county");
  if (mask) {
    kit.src("sp-mask", {
      type: "image",
      url: mask.url,
      coordinates: mask.coordinates,
    });
    kit.layer({
      id: "sp-mask",
      type: "raster",
      source: "sp-mask",
      paint: {
        "raster-opacity": 1,
        "raster-fade-duration": 0,
        "raster-resampling": "linear",
      },
    });
  }
  if (o.counties !== false) {
    kit.src("sp-counties", { type: "geojson", data: area.counties });
    kit.layer({
      id: "sp-counties",
      type: "line",
      source: "sp-counties",
      paint: {
        "line-color": alpha(county, 0.34),
        "line-width": ["interpolate", ["linear"], ["zoom"], 4, 0.4, 8, 1],
      },
    });
  }
  kit.src("sp-states", { type: "geojson", data: area.states });
  kit.layer({
    id: "sp-glow",
    type: "line",
    source: "sp-states",
    layout: { "line-join": "round" },
    paint: {
      "line-color": alpha(edge, 0.5),
      "line-width": ["interpolate", ["linear"], ["zoom"], 4, 5, 8, 11],
      "line-blur": 5,
    },
  });
  kit.layer({
    id: "sp-edge",
    type: "line",
    source: "sp-states",
    layout: { "line-join": "round" },
    paint: {
      "line-color": edge,
      "line-width": ["interpolate", ["linear"], ["zoom"], 4, 1.6, 8, 3],
    },
  });
}

/** The camera that frames the area under the title and above the cards. */
export function areaCam(kit: Kit, area: AreaData, ctx: SceneCtx) {
  return kit.fit(
    area.bounds,
    ctx.portrait
      ? { top: 0.2, bottom: 0.3, left: 0.05, right: 0.05 }
      : { top: 0.2, bottom: 0.14, left: 0.06, right: 0.06 },
  );
}
