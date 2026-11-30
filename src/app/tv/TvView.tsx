"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { ReadyMap } from "@/features/map/WeatherMap";
import { PRODUCTS, tileUrl } from "@/lib/radar/products";
import s from "./Tv.module.css";

/**
 * Weather Center TV (docs/13 §18). One map for every map scene (layers swap, the camera flies),
 * a live SSWXCon badge, a real NWS alert ticker. All data from our cached APIs.
 */
const WeatherMap = dynamic(
  () => import("@/features/map/WeatherMap").then((m) => m.WeatherMap),
  { ssr: false },
);

type Scene = "radar" | "spc" | "warnings" | "score";
const ALL: Scene[] = ["radar", "spc", "warnings", "score"];
const TITLES: Record<Scene, [string, string, string]> = {
  radar: ["Live", "National Radar", "NEXRAD mosaic, last 50 minutes"],
  spc: [
    "Storm Prediction Center",
    "Today's Severe Risk",
    "SPC Day 1 categorical outlook",
  ],
  warnings: [
    "National Weather Service",
    "Active Warnings",
    "Every warning in effect right now",
  ],
  score: [
    "StormSync",
    "SSWXCon Score",
    "The country's weather threat, right now",
  ],
};
const CAM: Record<Exclude<Scene, "score">, object> = {
  radar: { center: [-96.5, 38.2], zoom: 3.4, pitch: 0, bearing: 0 },
  spc: { center: [-94, 36.8], zoom: 3.7, pitch: 40, bearing: -10 },
  warnings: { center: [-97, 39], zoom: 3.3, pitch: 20, bearing: 8 },
};

type Con = {
  total: number;
  band: { label: string; color: string };
  drivers?: string;
};
type Alert = { event: string; area: string; color?: string };
type M = {
  addSource: (id: string, s: object) => void;
  addLayer: (l: object) => void;
  getLayer: (id: string) => unknown;
  setLayoutProperty: (id: string, k: string, v: unknown) => void;
  setPaintProperty: (id: string, k: string, v: unknown) => void;
  flyTo: (o: object) => void;
  jumpTo: (o: object) => void;
};

const LAYERS: Record<Exclude<Scene, "score">, string[]> = {
  radar: Array.from({ length: 12 }, (_, i) => `tv-r${i}`),
  spc: ["tv-spc-fill", "tv-spc-glow", "tv-spc-line"],
  warnings: ["tv-w-fill", "tv-w-line"],
};

export function TvView() {
  const [scenes, setScenes] = useState<Scene[]>(ALL);
  const [obs, setObs] = useState(false);
  const [kiosk, setKiosk] = useState(false);
  const [i, setI] = useState(0);
  const [con, setCon] = useState<Con | null>(null);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [now, setNow] = useState("");
  const map = useRef<M | null>(null);
  const [ready, setReady] = useState(false);
  const scene = scenes[i % scenes.length];

  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const want = (q.get("scenes") ?? "")
      .split(",")
      .filter((x): x is Scene => (ALL as string[]).includes(x));
    queueMicrotask(() => {
      if (want.length) setScenes(want);
      setObs(q.get("mode") === "obs");
      setKiosk(q.get("kiosk") === "1");
    });
    let lock: { release: () => Promise<void> } | null = null;
    (
      navigator as unknown as {
        wakeLock?: { request: (t: string) => Promise<typeof lock> };
      }
    ).wakeLock
      ?.request("screen")
      .then((l) => (lock = l))
      .catch(() => {});
    return () => void lock?.release().catch(() => {});
  }, []);

  // Data: score every 2 minutes, alerts every 2 minutes, clock every 10 s.
  useEffect(() => {
    const pull = () => {
      if (document.hidden) return;
      fetch("/api/sswxcon")
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => d && setCon(d))
        .catch(() => {});
      fetch("/api/warnings")
        .then((r) => (r.ok ? r.json() : null))
        .then(
          (d: { items?: Alert[] } | null) =>
            d?.items && setAlerts(d.items.slice(0, 30)),
        )
        .catch(() => {});
    };
    pull();
    const t = setInterval(pull, 120_000);
    const tick = () =>
      setNow(
        new Date().toLocaleTimeString([], {
          hour: "numeric",
          minute: "2-digit",
        }),
      );
    tick();
    const c = setInterval(tick, 10_000);
    return () => {
      clearInterval(t);
      clearInterval(c);
    };
  }, []);

  // Scene clock.
  useEffect(() => {
    const t = setInterval(() => !document.hidden && setI((n) => n + 1), 10_000);
    return () => clearInterval(t);
  }, []);

  // Radar loop (12 frames, opacity swap).
  useEffect(() => {
    if (!ready || scene !== "radar") return;
    let k = 0;
    const t = setInterval(() => {
      const m = map.current;
      if (!m) return;
      LAYERS.radar.forEach(
        (id, j) =>
          m.getLayer(id) &&
          m.setPaintProperty(id, "raster-opacity", j === k ? 0.9 : 0),
      );
      k = (k + 1) % 12;
    }, 450);
    return () => clearInterval(t);
  }, [ready, scene]);

  // Show this scene's layers, fly the camera.
  useEffect(() => {
    const m = map.current;
    if (!ready || !m) return;
    for (const [sc, ids] of Object.entries(LAYERS))
      for (const id of ids)
        if (m.getLayer(id))
          m.setLayoutProperty(
            id,
            "visibility",
            sc === scene ? "visible" : "none",
          );
    if (scene !== "score") {
      const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduced) m.jumpTo(CAM[scene]);
      else m.flyTo({ ...CAM[scene], duration: 2600, essential: false });
    }
  }, [ready, scene]);

  const onReady = ({ map: any }: ReadyMap) => {
    const m = any as unknown as M;
    map.current = m;
    const low = document.documentElement.dataset.tier === "low";
    const p = PRODUCTS[0];
    // IEM's loop frames: "-m50m" … "-m05m", then now.
    const steps = [
      "-m50m",
      "-m45m",
      "-m40m",
      "-m35m",
      "-m30m",
      "-m25m",
      "-m20m",
      "-m15m",
      "-m10m",
      "-m05m",
      "",
      "",
    ];
    const bust = Math.floor(Date.now() / 300_000);
    LAYERS.radar.forEach((id, j) => {
      if (low && j % 2) return;
      m.addSource(id, {
        type: "raster",
        tiles: [tileUrl(p, bust, steps[j])],
        tileSize: 256,
      });
      m.addLayer({
        id,
        type: "raster",
        source: id,
        paint: {
          "raster-opacity": j === 11 ? 0.9 : 0,
          "raster-fade-duration": 0,
        },
      });
    });
    for (const k of ["spc1", "warnings"] as const)
      fetch(`/api/maps/geo?k=${k}`)
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((data: object) => {
          const src = k === "spc1" ? "tv-spc" : "tv-w";
          const hidden = { visibility: "none" };
          m.addSource(src, { type: "geojson", data });
          const solid =
            k === "spc1" ? ["!=", ["get", "level"], 0] : ["has", "fill"];
          m.addLayer({
            id: `${src}-fill`,
            type: "fill",
            source: src,
            filter: solid,
            layout: hidden,
            paint: { "fill-color": ["get", "fill"], "fill-opacity": 0.22 },
          });
          if (k === "spc1")
            m.addLayer({
              id: "tv-spc-glow",
              type: "line",
              source: src,
              filter: solid,
              layout: hidden,
              paint: {
                "line-color": ["get", "fill"],
                "line-width": 12,
                "line-blur": 9,
                "line-opacity": 0.7,
              },
            });
          m.addLayer({
            id: `${src}-line`,
            type: "line",
            source: src,
            filter: solid,
            layout: hidden,
            paint: { "line-color": ["get", "fill"], "line-width": 2.4 },
          });
        })
        .catch(() => {});
    setReady(true);
  };

  const [kick, title, sub] = TITLES[scene];
  const band = con?.band.color ?? "#d9b76f";
  const crawl = alerts.length
    ? alerts
    : [
        {
          event: "All clear",
          area: "No active warnings in the lower 48 right now",
        },
      ];
  return (
    <div
      className={`${s.tv} ${obs ? s.obs : ""}`}
      style={{ ["--band" as string]: band }}
    >
      {!obs && (
        <div className={`${s.scene} ${scene === "score" ? s.hidden : ""}`}>
          <WeatherMap
            center={[-96.5, 38.2]}
            zoom={3.4}
            label="Weather Center TV map"
            className={s.map}
            style="vip-gold"
            picker={false}
            actions={false}
            page="tv"
            onReady={onReady}
          />
          <div className={s.vignette} />
        </div>
      )}
      {scene === "score" && con && (
        <div className={s.score}>
          <small className="tracking-[0.3em] text-accent">SSWXCON SCORE</small>
          <b>{Math.round(con.total)}</b>
          <h2>{con.band.label}</h2>
          {con.drivers && <p>{con.drivers}</p>}
        </div>
      )}
      <header className={s.title} key={scene}>
        <small>{kick}</small>
        <h1>
          {title.split(" ").map((w, j) => (
            <span
              key={j}
              style={{ animationDelay: `${j * 90}ms`, marginRight: "0.25em" }}
            >
              {w}
            </span>
          ))}
        </h1>
        <p>{sub}</p>
      </header>
      {con && (
        <div
          className={s.badge}
          aria-label={`SSWXCon score ${Math.round(con.total)}, ${con.band.label}`}
        >
          <small>SSWXCON</small>
          <b>{Math.round(con.total)}</b>
          <span>{con.band.label}</span>
        </div>
      )}
      <div className={s.ticker}>
        <span className={s.clock}>{now}</span>
        <div
          className={s.run}
          style={{ ["--dur" as string]: `${Math.max(40, crawl.length * 9)}s` }}
        >
          {crawl.map((a, j) => (
            <i key={j}>
              <b style={{ color: a.color ?? "var(--accent)" }}>{a.event}</b>
              {a.area}
            </i>
          ))}
        </div>
      </div>
      {!kiosk && (
        <button
          type="button"
          className={s.full}
          onClick={() =>
            document.documentElement.requestFullscreen?.().catch(() => {})
          }
        >
          Full screen
        </button>
      )}
    </div>
  );
}
