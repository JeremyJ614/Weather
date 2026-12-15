"use client";

import { useLive } from "@/features/maps/warnfxStore";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Play } from "lucide-react";
import { drawProgress, toRgb, trailGradient } from "@/lib/map/trail";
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

  const [playing, setPlaying] = useState(false);
  const trails = useLive("routeTrail");
  const clockRef = useRef<HTMLSpanElement>(null);
  const rafRef = useRef(0);
  const autoRef = useRef(false);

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

  /**
   * Draws every route as a light trail: a white-hot head, a tail that brightens toward it and a
   * dim line behind. One `line-gradient` layer pair per route colour (a gradient cannot read
   * feature data), updated each frame; the layers are removed again when the draw ends.
   */
  const play = useCallback(() => {
    const m = mapRef.current as unknown as {
      addLayer: (l: object, before?: string) => void;
      removeLayer: (id: string) => void;
      getLayer: (id: string) => unknown;
      setPaintProperty: (id: string, p: string, v: unknown) => void;
      setLayoutProperty: (id: string, p: string, v: unknown) => void;
    } | null;
    if (!m || rafRef.current) return;
    const colors = [...new Set(data.features.map((f) => f.properties.color))];
    if (!colors.length) return;
    const ids = colors.flatMap((_, i) => [
      `trail-glow-${i}`,
      `trail-core-${i}`,
    ]);
    colors.forEach((c, i) => {
      const filter = ["==", ["get", "color"], c];
      const layout = { "line-cap": "round", "line-join": "round" };
      m.addLayer({
        id: `trail-glow-${i}`,
        type: "line",
        source: "chases",
        filter,
        layout,
        paint: { "line-width": 11, "line-blur": 6, "line-gradient": "#000" },
      });
      m.addLayer({
        id: `trail-core-${i}`,
        type: "line",
        source: "chases",
        filter,
        layout,
        paint: { "line-width": 3, "line-gradient": "#000" },
      });
    });
    for (const id of ["chases-glow", "chases-line"])
      m.setLayoutProperty(id, "visibility", "none");
    const rgb = colors.map((c) => toRgb(c));
    const drawn = new Set(data.features.map((f) => f.properties.id));
    const on = chases.filter((c) => drawn.has(c.id));
    const miles = on.reduce((n, c) => n + c.miles, 0);
    const mins = on.reduce((n, c) => n + (c.duration_min ?? 0), 0);
    const DRAW = 6500;
    const t0 = performance.now();
    setPlaying(true);
    const frame = (now: number) => {
      const p = drawProgress(now - t0, DRAW);
      const base = 0.35 + 0.6 * Math.min(1, Math.max(0, p - 1) / 0.25);
      rgb.forEach((c, i) => {
        m.setPaintProperty(
          `trail-core-${i}`,
          "line-gradient",
          trailGradient(p, c, base),
        );
        m.setPaintProperty(
          `trail-glow-${i}`,
          "line-gradient",
          trailGradient(p, c, base * 0.55, 0.16),
        );
      });
      const f = Math.min(1, p);
      const el = clockRef.current;
      if (el) {
        const mm = Math.round(mins * f);
        el.textContent = `${Math.round(miles * f).toLocaleString("en-US")} mi · ${Math.floor(mm / 60)} h ${String(mm % 60).padStart(2, "0")} m at the wheel`;
      }
      if (p < 1.25) {
        rafRef.current = requestAnimationFrame(frame);
        return;
      }
      rafRef.current = 0;
      for (const id of ids) if (m.getLayer(id)) m.removeLayer(id);
      for (const id of ["chases-glow", "chases-line"])
        m.setLayoutProperty(id, "visibility", "visible");
      setPlaying(false);
    };
    rafRef.current = requestAnimationFrame(frame);
  }, [data, chases]);

  const playRef = useRef(play);
  useEffect(() => {
    playRef.current = play;
  }, [play]);
  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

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
      once: (t: string, f: () => void) => void;
    };
    m.addSource("chases", {
      type: "geojson",
      data,
      promoteId: "id",
      lineMetrics: true,
    });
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
    // The first time the map opens, the routes draw themselves (not with reduced motion).
    if (
      trails &&
      !autoRef.current &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      autoRef.current = true;
      m.once("idle", () => playRef.current());
    }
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
      <div className={s.seasonBar}>
        <p className={s.small}>
          {data.features.length}{" "}
          {data.features.length === 1 ? "route" : "routes"} on one map. Tap a
          route to replay that chase.
        </p>
        {trails && (
          <button
            type="button"
            className={s.seasonPlay}
            disabled={playing || !data.features.length}
            onClick={play}
          >
            <Play className="size-4" aria-hidden /> Draw the routes
          </button>
        )}
      </div>
      <span
        ref={clockRef}
        className={s.seasonClock}
        aria-live="off"
        data-on={playing}
      />
    </div>
  );
}
