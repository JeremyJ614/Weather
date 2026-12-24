"use client";

import { pollWhileVisible } from "@/lib/client/poll";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import {
  WeatherMap,
  type AnyMap,
  type ReadyMap,
} from "@/features/map/WeatherMap";
import { restWhileMoving } from "@/features/map/rest";
import { ShareStrip } from "@/features/share/ShareStrip";
import {
  GIBS_LAYERS,
  STAR_BANDS,
  gibsTiles,
  goesPaint,
  starImage,
} from "@/lib/sat/bands";
import { PRODUCTS, tileUrl } from "@/lib/radar/products";
import { sunPosition } from "@/lib/sky/astro";
import s from "./Studio.module.css";
import { inColors } from "@/lib/colors/cv";

/**
 * Satellite Studio (docs/13 §3): GOES-19 from NASA GIBS on the map, a loop of the newest
 * available frames (only times NASA says exist), radar, SPC Day 1 and warnings on top, and
 * NOAA STAR's band stills below. Frames swap by opacity, never by rebuilding the style.
 */
type M = {
  isMoving: () => boolean;
  addSource: (id: string, src: object) => void;
  addLayer: (layer: object, before?: string) => void;
  getLayer: (id: string) => unknown;
  getSource: (id: string) => unknown;
  removeLayer: (id: string) => void;
  removeSource: (id: string) => void;
  isSourceLoaded: (id: string) => boolean;
  setPaintProperty: (id: string, k: string, v: unknown) => void;
  setLayoutProperty: (id: string, k: string, v: unknown) => void;
};
type Overlays = { radar: boolean; spc: boolean; warnings: boolean };

const SPEEDS = [
  { id: "slow", label: "Slow", ms: 900 },
  { id: "normal", label: "Normal", ms: 520 },
  { id: "fast", label: "Fast", ms: 280 },
];
/** Overlay layers, bottom to top; frames always go under the first one present. */
const OVERLAY_IDS = [
  "radar-halo",
  "radar",
  "warn-fill",
  "warn-case",
  "warn-line",
  "spc-fill",
  "spc-case",
  "spc-line",
  "spc-tstm",
];

/** Cleanups run after the map itself may be gone (the map unmounts first). */
const safe = (fn: () => void) => {
  try {
    fn();
  } catch {
    /* map already removed */
  }
};

const fmt = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const ago = (iso: string) => {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  return m < 60 ? `${m} min ago` : `${Math.floor(m / 60)} h ${m % 60} min ago`;
};

export function StudioView() {
  const map = useRef<M | null>(null);
  const [ready, setReady] = useState(false);
  const [layerId, setLayerId] = useState(GIBS_LAYERS[0].id);
  const [times, setTimes] = useState<{ id: string; t: string[] } | "error">();
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  /** Frames whose tiles have loaded (indexes into `frames`). */
  const [have, setHave] = useState<number[]>([]);
  const [speed, setSpeed] = useState("normal");
  const [readable, setReadable] = useState(true);
  const [ov, setOv] = useState<Overlays>({
    radar: true,
    spc: false,
    warnings: false,
  });
  const layer = GIBS_LAYERS.find((l) => l.id === layerId) ?? GIBS_LAYERS[0];
  const frames = useMemo(
    () => (times && times !== "error" && times.id === layerId ? times.t : []),
    [times, layerId],
  );
  const shown = Math.min(frame, Math.max(frames.length - 1, 0));

  // Which frames exist for this view (NASA runs ~40 min behind and skips some).
  useEffect(() => {
    let live = true;
    fetch(`/api/sat/times?l=${layerId}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: { times: string[] }) => {
        if (!live) return;
        const low = document.documentElement.dataset.tier === "low";
        const t = low ? d.times.slice(-6) : d.times;
        setTimes({ id: layerId, t });
        setFrame(t.length - 1);
      })
      .catch(() => live && setTimes("error"));
    return () => {
      live = false;
    };
  }, [layerId]);

  // Frames: the shown (newest) one first, then the loop one frame at a time, newest to oldest,
  // so the picture never waits behind eleven hidden frames competing for the same tiles.
  useEffect(() => {
    const m = map.current;
    if (!ready || !m || !frames.length) return;
    let live = true;
    const added: number[] = [];
    const paint = goesPaint(readable, layer.rgb);
    const add = (i: number) => {
      const before = OVERLAY_IDS.find((id) => m.getLayer(id));
      m.addSource(`sat-${i}`, {
        type: "raster",
        tiles: [gibsTiles(layer.id, layer.level, frames[i])],
        tileSize: 256,
        maxzoom: layer.level,
        attribution: "NASA GIBS · NOAA GOES-East",
      });
      m.addLayer(
        {
          id: `sat-${i}`,
          type: "raster",
          source: `sat-${i}`,
          paint: {
            ...paint,
            "raster-opacity": i === frames.length - 1 ? 1 : 0,
          },
        },
        before,
      );
      added.push(i);
    };
    // Waits for a frame's tiles (or 8 s, so one slow tile never stalls the loop).
    const settled = (i: number) =>
      new Promise<void>((done) => {
        const until = Date.now() + 8000;
        const check = () => {
          let ok = false;
          try {
            ok = m.isSourceLoaded(`sat-${i}`);
          } catch {
            /* not added yet */
          }
          // Hidden frames rest while a finger moves the map; the next one waits for that too.
          if (!live || (ok && !m.isMoving()) || Date.now() > until) done();
          else setTimeout(check, 250);
        };
        setTimeout(check, 250);
      });
    (async () => {
      for (let i = frames.length - 1; i >= 0 && live; i--) {
        add(i);
        await settled(i);
        if (live) setHave((h) => (h.includes(i) ? h : [...h, i]));
      }
    })();
    return () => {
      live = false;
      setHave([]);
      safe(() =>
        added.forEach((i) => {
          if (m.getLayer(`sat-${i}`)) m.removeLayer(`sat-${i}`);
          if (m.getSource(`sat-${i}`)) m.removeSource(`sat-${i}`);
        }),
      );
    };
    // The readable look is applied by its own effect; rebuilding frames for it would reload tiles.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, frames, layer]);

  // While a finger moves the map only the frame on screen loads and draws.
  const onScreen = useRef("");
  useEffect(() => {
    onScreen.current = `sat-${shown}`;
  }, [shown]);
  useEffect(() => {
    const m = map.current;
    if (!ready || !m || !frames.length) return;
    return restWhileMoving(
      m,
      frames.map((_, i) => `sat-${i}`),
      () => onScreen.current,
    );
  }, [ready, frames, layer]);

  // The shown frame.
  useEffect(() => {
    const m = map.current;
    if (!ready || !m) return;
    frames.forEach((_, i) => {
      if (m.getLayer(`sat-${i}`))
        m.setPaintProperty(`sat-${i}`, "raster-opacity", i === shown ? 1 : 0);
    });
  }, [ready, frames, shown, have]);

  // Readable: dim the clouds and darken under the radar.
  useEffect(() => {
    const m = map.current;
    if (!ready || !m) return;
    const paint = goesPaint(readable, layer.rgb);
    frames.forEach((_, i) => {
      if (!m.getLayer(`sat-${i}`)) return;
      for (const [k, v] of Object.entries(paint))
        if (k !== "raster-fade-duration") m.setPaintProperty(`sat-${i}`, k, v);
    });
    if (m.getLayer("radar-halo"))
      m.setPaintProperty("radar-halo", "raster-opacity", readable ? 0.4 : 0);
    for (const id of ["warn-case", "spc-case"])
      if (m.getLayer(id))
        m.setLayoutProperty(id, "visibility", readable ? "visible" : "none");
  }, [ready, frames, readable, layer.rgb]);

  // The loop, through the frames that have loaded so far.
  const order = useMemo(() => [...have].sort((a, b) => a - b), [have]);
  useEffect(() => {
    if (!playing || order.length < 2) return;
    const ms = SPEEDS.find((x) => x.id === speed)?.ms ?? 520;
    return pollWhileVisible(
      () => {
        if (!map.current?.isMoving())
          setFrame((f) => order.find((i) => i > f) ?? order[0]);
      },
      ms,
      { immediate: false },
    );
  }, [playing, speed, order]);

  // Radar.
  useEffect(() => {
    const m = map.current;
    if (!ready || !m || !ov.radar) return;
    const tiles = [tileUrl(PRODUCTS[0], Math.floor(Date.now() / 300_000))];
    m.addSource("radar", { type: "raster", tiles, tileSize: 256 });
    m.addLayer({
      id: "radar-halo",
      type: "raster",
      source: "radar",
      paint: {
        "raster-brightness-max": 0,
        "raster-opacity": readable ? 0.4 : 0,
        "raster-fade-duration": 0,
      },
    });
    m.addLayer({
      id: "radar",
      type: "raster",
      source: "radar",
      paint: { "raster-opacity": 0.9, "raster-fade-duration": 0 },
    });
    return () =>
      safe(() => {
        for (const id of ["radar", "radar-halo"])
          if (m.getLayer(id)) m.removeLayer(id);
        if (m.getSource("radar")) m.removeSource("radar");
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, ov.radar]);

  // SPC Day 1 and warnings (GeoJSON in the admin's colors).
  useEffect(() => {
    const m = map.current;
    if (!ready || !m) return;
    const want = (["spc", "warnings"] as const).filter((k) => ov[k]);
    let live = true;
    const added: string[] = [];
    for (const k of want) {
      const src = k === "spc" ? "spc" : "warn";
      fetch(inColors(`/api/maps/geo?k=${k === "spc" ? "spc1" : "warnings"}`))
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((data: object) => {
          if (!live || m.getSource(src)) return;
          m.addSource(src, { type: "geojson", data });
          const casing = {
            "line-color": "#000000",
            "line-width": 7,
            "line-opacity": 0.75,
            "line-blur": 1.5,
          };
          const solid =
            k === "spc" ? ["!=", ["get", "level"], 0] : ["has", "fill"];
          m.addLayer({
            id: `${src}-fill`,
            type: "fill",
            source: src,
            filter: solid,
            paint: {
              "fill-color": ["get", "fill"],
              "fill-opacity": k === "spc" ? 0.28 : 0.3,
            },
          });
          m.addLayer({
            id: `${src}-case`,
            type: "line",
            source: src,
            layout: {
              visibility: readable ? "visible" : "none",
              "line-join": "round",
            },
            paint: casing,
          });
          m.addLayer({
            id: `${src}-line`,
            type: "line",
            source: src,
            filter: solid,
            layout: { "line-join": "round" },
            paint: { "line-color": ["get", "fill"], "line-width": 2.4 },
          });
          added.push(`${src}-fill`, `${src}-case`, `${src}-line`);
          if (k === "spc") {
            m.addLayer({
              id: "spc-tstm",
              type: "line",
              source: src,
              filter: ["==", ["get", "level"], 0],
              layout: { "line-join": "round" },
              paint: {
                "line-color": ["get", "fill"],
                "line-width": 1.8,
                "line-dasharray": [3, 2.2],
              },
            });
            added.push("spc-tstm");
          }
          added.push(`src:${src}`);
        })
        .catch(() => {});
    }
    return () => {
      live = false;
      safe(() => {
        for (const id of added.filter((x) => !x.startsWith("src:")))
          if (m.getLayer(id)) m.removeLayer(id);
        for (const id of added.filter((x) => x.startsWith("src:")))
          if (m.getSource(id.slice(4))) m.removeSource(id.slice(4));
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, ov.spc, ov.warnings]);

  const onReady = ({ map: any }: ReadyMap) => {
    const m = any as unknown as M;
    map.current = m;
    // The studio draws its own frames instead of the basemap's single GOES layer.
    if (m.getLayer("goes")) m.setLayoutProperty("goes", "visibility", "none");
    setReady(true);
  };

  const t = frames[shown];
  // Visible needs sunlight: say so when the sun is down over the middle of the country.
  const dark = !!t && sunPosition(new Date(t), 38, -95).altitude < -3;
  return (
    <div className="grid gap-4">
      <div className={s.pills} role="group" aria-label="Satellite view">
        {GIBS_LAYERS.map((l) => (
          <button
            key={l.id}
            type="button"
            aria-pressed={l.id === layerId}
            onClick={() => {
              setPlaying(false);
              setLayerId(l.id);
            }}
          >
            {l.label}
          </button>
        ))}
      </div>
      <p className={s.muted}>{layer.what}</p>

      <WeatherMap
        center={[-91, 36.5]}
        zoom={3.2}
        label={`GOES-19 ${layer.label}`}
        className={s.map}
        style="goes"
        file={`sswx-goes-${layer.label.toLowerCase().replace(/\W+/g, "-")}`}
        onReady={onReady}
      />

      {times === "error" ? (
        <p className={s.muted}>
          NASA&apos;s satellite frames aren&apos;t answering right now. Try
          again in a few minutes.
        </p>
      ) : (
        <div className={s.bar}>
          <button
            type="button"
            className={s.play}
            onClick={() => setPlaying(!playing)}
            disabled={order.length < 2}
            aria-label={playing ? "Pause the loop" : "Play the loop"}
          >
            {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
          </button>
          <input
            type="range"
            className={s.scrub}
            min={0}
            max={Math.max(frames.length - 1, 0)}
            value={shown}
            onChange={(e) => {
              setPlaying(false);
              setFrame(Number(e.target.value));
            }}
            aria-label="Frame"
          />
          <p className={s.time} aria-live="polite">
            <b>{t ? fmt(t) : "Loading…"}</b>
            {t ? ago(t) : ""}
            {frames.length > 1 && have.length < frames.length && (
              <span>
                Loading the loop: {have.length} of {frames.length}
              </span>
            )}
          </p>
        </div>
      )}
      {dark && layer.night && <p className={s.note}>{layer.night}</p>}

      <ShareStrip
        title="Satellite Studio"
        file={`sswx-satellite-${layer.label.toLowerCase().replace(/\W+/g, "-")}`}
        ready={ready && !!t}
        why="Waiting for the satellite frame, then you can share it."
        hint="The frame on screen with its time, product and what it shows, as a 2160-pixel picture."
        only="satellite"
        make={async (plain) =>
          (await import("@/features/share/pageCards")).satelliteCard(
            {
              map: map.current as unknown as AnyMap,
              product: layer.label,
              what: layer.what,
              time: t ?? null,
              frames: frames.length,
              overlays: [
                ov.radar && "Radar",
                ov.spc && "SPC outlook",
                ov.warnings && "Warnings",
              ].filter((x): x is string => !!x),
            },
            plain,
          )
        }
      />

      <div className={s.pills} role="group" aria-label="Loop speed">
        {SPEEDS.map((x) => (
          <button
            key={x.id}
            type="button"
            aria-pressed={x.id === speed}
            onClick={() => setSpeed(x.id)}
          >
            {x.label}
          </button>
        ))}
      </div>

      <div
        className={s.toggles}
        role="group"
        aria-label="On top of the satellite"
      >
        {(
          [
            ["radar", "Radar"],
            ["spc", "SPC Day 1"],
            ["warnings", "Warnings"],
          ] as const
        ).map(([k, label]) => (
          <label key={k}>
            <input
              type="checkbox"
              checked={ov[k]}
              onChange={(e) => setOv({ ...ov, [k]: e.target.checked })}
            />
            {label}
          </label>
        ))}
        <label>
          <input
            type="checkbox"
            checked={readable}
            onChange={(e) => setReadable(e.target.checked)}
          />
          Readable
        </label>
      </div>
      <p className={s.muted}>
        Readable dims the clouds and outlines the radar and risk areas so they
        stay clear on top. Frames come every 10 minutes, about 40 minutes behind
        real time.
      </p>

      <section className="grid gap-3">
        <h2 className="display text-xl text-accent">More bands</h2>
        <p className={s.muted}>
          GOES-19 sees in 16 bands. These are NOAA&apos;s latest images of the
          lower 48, with what each one is good for. Tap one to open it full
          size.
        </p>
        <div className={s.gallery}>
          {STAR_BANDS.map((b) => (
            <a
              key={b.product}
              className={s.band}
              href={starImage(b.product).replace("1250x750", "2500x1500")}
              target="_blank"
              rel="noreferrer"
            >
              {/* NOAA's own image, hot-linked: next/image would proxy it through our bandwidth. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={starImage(b.product)}
                alt={b.label}
                loading="lazy"
                decoding="async"
              />
              <b>{b.label}</b>
              <span>{b.what}</span>
            </a>
          ))}
        </div>
      </section>
    </div>
  );
}
