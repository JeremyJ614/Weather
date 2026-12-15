"use client";

import { useEffect, useMemo, useRef } from "react";
import {
  WeatherMap,
  type AnyMap,
  type ReadyMap,
} from "@/features/map/WeatherMap";
import { decodeSketch } from "./sketch";
import type { ChaseRow } from "./ChaseLogView";
import s from "./ChaseLog.module.css";

type Props = {
  chases: ChaseRow[];
  /** Sketch by chase id (the saved summary, or one measured on open). */
  sketches: Record<string, string>;
  /** The line colour of a chase: its strongest tornado's rating colour, else the route colour. */
  colorOf: (c: ChaseRow) => string;
  onPick: (id: string) => void;
};

/**
 * Every chase on one map (W4B-22): ONE GeoJSON source holds all the routes (the 48 point
 * sketches, so hundreds stay cheap) with three layers over it, a soft glow, the line and a wide
 * invisible one that makes a thin route easy to tap. Hover and the open chase are feature state,
 * so highlighting never touches the data or adds a layer.
 */
export function SeasonMap({ chases, sketches, colorOf, onPick }: Props) {
  const mapRef = useRef<AnyMap | null>(null);
  const pickRef = useRef(onPick);
  useEffect(() => {
    pickRef.current = onPick;
  }, [onPick]);

  const data = useMemo(() => {
    const features = chases.flatMap((c) => {
      const pts = decodeSketch(sketches[c.id] ?? c.sketch);
      if (pts.length < 2) return [];
      return [
        {
          type: "Feature" as const,
          properties: { id: c.id, title: c.title, color: colorOf(c) },
          geometry: {
            type: "LineString" as const,
            coordinates: pts.map(([la, lo]) => [lo, la]),
          },
        },
      ];
    });
    return { type: "FeatureCollection" as const, features };
  }, [chases, sketches, colorOf]);

  // The routes' data changes as older chases are measured: update the one source in place.
  useEffect(() => {
    const m = mapRef.current as unknown as {
      getSource: (id: string) => { setData?: (d: unknown) => void } | undefined;
    } | null;
    m?.getSource("chases")?.setData?.(data);
  }, [data]);

  const onReady = ({ map }: ReadyMap) => {
    mapRef.current = map;
    const m = map as unknown as {
      addSource: (id: string, s: object) => void;
      addLayer: (l: object) => void;
      on: (
        t: string,
        l: string | ((e: unknown) => void),
        f?: (e: unknown) => void,
      ) => void;
      setFeatureState: (f: object, s: object) => void;
      getCanvas: () => HTMLCanvasElement;
      fitBounds: (b: [[number, number], [number, number]], o: object) => void;
    };
    m.addSource("chases", { type: "geojson", data, promoteId: "id" });
    const active = ["boolean", ["feature-state", "active"], false];
    m.addLayer({
      id: "chases-glow",
      type: "line",
      source: "chases",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": ["get", "color"],
        "line-width": ["case", active, 11, 7],
        "line-blur": 6,
        "line-opacity": ["case", active, 0.6, 0.3],
      },
    });
    m.addLayer({
      id: "chases-line",
      type: "line",
      source: "chases",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": ["get", "color"],
        "line-width": ["case", active, 3.4, 2],
        "line-opacity": 0.95,
      },
    });
    m.addLayer({
      id: "chases-hit",
      type: "line",
      source: "chases",
      paint: { "line-width": 22, "line-opacity": 0 },
    });
    let hot: string | null = null;
    const set = (id: string | null) => {
      if (id === hot) return;
      if (hot)
        m.setFeatureState({ source: "chases", id: hot }, { active: false });
      hot = id;
      if (id) m.setFeatureState({ source: "chases", id }, { active: true });
    };
    const idOf = (e: unknown) =>
      (e as { features?: { properties?: { id?: string } }[] }).features?.[0]
        ?.properties?.id ?? null;
    m.on("mousemove", "chases-hit", (e) => {
      set(idOf(e));
      m.getCanvas().style.cursor = "pointer";
    });
    m.on("mouseleave", "chases-hit", () => {
      set(null);
      m.getCanvas().style.cursor = "";
    });
    m.on("click", "chases-hit", (e) => {
      const id = idOf(e);
      if (id) pickRef.current(id);
    });
    // The window that holds every route.
    const boxes = chases
      .map((c) => c.bbox)
      .filter((b): b is number[] => !!b && b.length === 4);
    if (boxes.length)
      m.fitBounds(
        [
          [
            Math.min(...boxes.map((b) => b[0])),
            Math.min(...boxes.map((b) => b[1])),
          ],
          [
            Math.max(...boxes.map((b) => b[2])),
            Math.max(...boxes.map((b) => b[3])),
          ],
        ],
        { padding: 36, maxZoom: 9, duration: 0 },
      );
  };

  return (
    <div className={s.seasonMap}>
      <WeatherMap
        center={[-97, 37]}
        zoom={4}
        label={`Season map: ${data.features.length} chase routes. Tap a route to replay it.`}
        className="h-[22rem]"
        style="vip-gold"
        prefer="maplibre"
        page="chasing-log"
        actions={false}
        onReady={onReady}
      />
      <p className={s.small}>
        {data.features.length} {data.features.length === 1 ? "route" : "routes"}{" "}
        on one map. Tap a route to replay that chase.
      </p>
    </div>
  );
}
