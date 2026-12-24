"use client";

import { pollWhileVisible } from "@/lib/client/poll";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import dynamic from "next/dynamic";
import type { Map as MaplibreMap } from "maplibre-gl";
import { Pause, Play, RefreshCw } from "lucide-react";
import { WeatherMap, type ReadyMap } from "@/features/map/WeatherMap";
import { usePlaces } from "@/features/location/usePlaces";
import { useDesign } from "@/features/designs/Designs";
import {
  LOOP,
  PRODUCTS,
  RE_FRAMES,
  pickProduct,
  reAge,
  tileUrl,
  type Product,
} from "@/lib/radar/products";
import {
  feedBad,
  feedKey,
  setFeed,
  subscribeFeeds,
  tileVerdict,
  watchFeeds,
} from "@/lib/radar/health";
import { restWhileMoving } from "@/features/map/rest";
import s from "./Radar.module.css";

const MotionShare = dynamic(() => import("@/features/share/MotionShare"), {
  ssr: false,
});
const MapShare = dynamic(() => import("@/features/share/MapShare"), {
  ssr: false,
});
// Rotation Tracks (F11): its controls and drawing load after the radar.
const Rotation = dynamic(() => import("./Rotation").then((m) => m.Rotation), {
  ssr: false,
});

const OPACITY = 0.85;
const now = () => Date.now();
const ageOf = (p: Product, f: string) =>
  p.source === "realearth"
    ? f
      ? reAge(f, now())
      : 0
    : f
      ? Number(f.slice(2, 4))
      : 0;

/**
 * Live radar, MRMS and satellite on the interactive map, every product looping: IEM
 * reflectivity its last 50 minutes, RealEarth products their last ten published frames.
 * Every frame is its own layer, loaded up front, and frames fade from one to the next
 * (raster opacity), so playback never waits on a tile. Refreshes every 4 minutes.
 */
export function RadarMap() {
  const { active } = usePlaces();
  const map = useRef<MaplibreMap | null>(null);
  const [ready, setReady] = useState(false);
  const sharing = useDesign("map-share");
  // While a share films the map, its frames stay as they are.
  const filming = useRef(false);
  // `chosen` is what the viewer picked; `prod` is what is drawn: the same, unless that feed is
  // down, when a working source stands in and a note says so (lib/radar/health.ts).
  const [chosen, setProd] = useState<Product>(PRODUCTS[0]);
  const feeds = useSyncExternalStore(subscribeFeeds, feedKey, () => "");
  const prod = useMemo(
    () => pickProduct(chosen),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `feeds` is the feeds' state
    [chosen, feeds],
  );
  const stoodIn = prod.id !== chosen.id;
  const satDown = chosen.group === "Satellite" && feedBad("realearth");
  useEffect(() => watchFeeds(), []);
  const [bust, setBust] = useState(() => Math.floor(Date.now() / 240000));
  const [frame, setFrame] = useState(LOOP.length - 1);
  const [playing, setPlaying] = useState(true);
  const [times, setTimes] = useState<{ code: string; t: string[] } | null>(
    null,
  );
  // RealEarth publishes its frame times; ask for them whenever the product or tick changes.
  useEffect(() => {
    if (prod.source !== "realearth") return;
    let live = true;
    fetch(`https://realearth.ssec.wisc.edu/api/times?products=${prod.code}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(
        (d: Record<string, string[]>) =>
          live &&
          setTimes({
            code: prod.code,
            t: (d[prod.code] ?? []).slice(-RE_FRAMES),
          }),
      )
      .catch(() => live && setTimes({ code: prod.code, t: [] }));
    return () => {
      live = false;
    };
  }, [prod, bust]);
  const frames =
    prod.source !== "realearth"
      ? LOOP
      : times?.code === prod.code && times.t.length
        ? times.t
        : [""];
  const loops = frames.length > 1;
  const ids = frames.map((_, i) => `radar-${i}`);
  const frameKey = frames.join();

  // Rebuild the product's layers whenever it (or the refresh tick) changes.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    for (let i = 0; i < Math.max(LOOP.length, RE_FRAMES); i++) {
      if (m.getLayer(`radar-${i}`)) m.removeLayer(`radar-${i}`);
      if (m.getSource(`radar-${i}`)) m.removeSource(`radar-${i}`);
    }
    frames.forEach((f, i) => {
      m.addSource(`radar-${i}`, {
        type: "raster",
        tiles: [tileUrl(prod, bust, f)],
        tileSize: 256,
        maxzoom: prod.source === "iem" ? 10 : 8,
      });
      m.addLayer(
        {
          id: `radar-${i}`,
          type: "raster",
          source: `radar-${i}`,
          paint: {
            "raster-opacity": i === frames.length - 1 ? OPACITY : 0,
            "raster-fade-duration": 0,
            "raster-opacity-transition": { duration: 350 },
          },
        },
        // Radar frames stay under the rotation tracks when those are on.
        m.getLayer("rotation") ? "rotation" : undefined,
      );
    });
    queueMicrotask(() => setFrame(frames.length - 1));
  }, [prod, bust, ready, frameKey]); // eslint-disable-line react-hooks/exhaustive-deps -- frameKey is the frames

  // Watch the tiles actually arriving: a feed whose tiles keep failing is marked down, so the
  // next render draws a working source; a feed delivering tiles is marked up again.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const feed = prod.source === "realearth" ? "realearth" : "iem";
    if (prod.source === "wms") return;
    let ok = 0;
    let err = 0;
    const t0 = Date.now();
    const mine = (id: unknown) => String(id ?? "").startsWith("radar-");
    const onErr = (e: unknown) => {
      if (mine((e as { sourceId?: string }).sourceId)) err++;
    };
    const onData = (e: unknown) => {
      const d = e as { sourceId?: string; tile?: unknown };
      if (mine(d.sourceId) && d.tile) ok++;
    };
    m.on("error", onErr);
    m.on("sourcedata", onData);
    const t = setInterval(() => {
      const v = tileVerdict(ok, err, Date.now() - t0);
      if (v === "wait") return;
      setFeed(feed, v);
      clearInterval(t);
    }, 2000);
    return () => {
      clearInterval(t);
      m.off("error", onErr);
      m.off("sourcedata", onData);
    };
  }, [prod, bust, ready, frameKey]);

  // The frame on screen, for the loop's rest while a finger moves the map.
  const onScreen = useRef("");
  useEffect(() => {
    onScreen.current = `radar-${frame}`;
  }, [frame]);
  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !loops) return;
    return restWhileMoving(m, ids, () => onScreen.current);
    // `frameKey` stands for the layers' names.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prod, bust, ready, frameKey]);

  // Play the loop: one frame visible at a time, the newest held a little longer.
  useEffect(() => {
    const m = map.current;
    if (
      !m ||
      !ready ||
      !loops ||
      !playing ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    let i = Math.min(frame, frames.length - 1);
    const t = setInterval(() => {
      if (m.isMoving()) return;
      const next = (i + 1) % frames.length;
      m.setPaintProperty(`radar-${i}`, "raster-opacity", 0);
      m.setPaintProperty(`radar-${next}`, "raster-opacity", OPACITY);
      i = next;
      setFrame(next);
    }, 650);
    return () => clearInterval(t);
    // The frame only seeds where playback resumes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, loops, playing, prod, bust, frameKey]);

  useEffect(() => {
    // The cache buster only moves while the radar can be seen; coming back refreshes it at once.
    return pollWhileVisible(
      () => {
        if (!filming.current) setBust(Math.floor(Date.now() / 240000));
      },
      60000,
      { immediate: false },
    );
  }, []);

  useEffect(() => {
    if (active && map.current)
      map.current.flyTo({
        center: [active.lon, active.lat],
        zoom: 6,
        duration: 900,
      });
  }, [active, ready]);

  const show = (i: number) => {
    const m = map.current;
    if (!m) return;
    setPlaying(false);
    ids.forEach(
      (id, k) =>
        m.getLayer(id) &&
        m.setPaintProperty(id, "raster-opacity", k === i ? OPACITY : 0),
    );
    setFrame(i);
  };

  /** The loop as it stands, for a share. */
  const loop = () => ({
    map: map.current,
    prod,
    frames,
    at: frame,
    opacity: OPACITY,
    age: (f: string) => ageOf(prod, f),
    pause: () => setPlaying(false),
    restore: show,
  });

  const onReady = ({ map: any }: ReadyMap) => {
    map.current = any as unknown as MaplibreMap;
    setReady(true);
  };

  const groups = [...new Set(PRODUCTS.map((p) => p.group))];
  return (
    <div className="grid gap-3">
      {groups.map((g) => (
        <div key={g} className={s.row} role="group" aria-label={g}>
          <span>{g}</span>
          {PRODUCTS.filter((p) => p.group === g).map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={p.id === chosen.id}
              onClick={() => {
                setProd(p);
                setPlaying(true);
              }}
            >
              {p.label}
            </button>
          ))}
        </div>
      ))}
      <div className="relative">
        <WeatherMap
          center={[-96, 38]}
          zoom={3.4}
          label={`${prod.label} map`}
          className="h-[60dvh] min-h-80"
          onReady={onReady}
          actions={false}
        />
        {(stoodIn || satDown) && (
          <span className={s.feedNote} role="status">
            {satDown
              ? "Satellite feed (SSEC RealEarth) isn't answering. Trying again every minute."
              : `Backup feed: ${prod.label}. ${chosen.source === "iem" ? "Iowa Environmental Mesonet" : "SSEC RealEarth"} isn't answering; this switches back by itself.`}
          </span>
        )}
        {loops && frames[frame] !== undefined && (
          <span className={s.stamp}>
            {ageOf(prod, frames[frame])
              ? `${ageOf(prod, frames[frame])} min ago`
              : "Now"}
          </span>
        )}
      </div>
      <div className={s.controls}>
        {loops && (
          <>
            <button
              type="button"
              aria-label={playing ? "Pause" : "Play"}
              onClick={() => setPlaying(!playing)}
            >
              {playing ? (
                <Pause className="size-4" />
              ) : (
                <Play className="size-4" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={frames.length - 1}
              value={frame}
              onChange={(e) => show(+e.target.value)}
              aria-label="Loop frame"
            />
          </>
        )}
        <button
          type="button"
          aria-label="Refresh"
          onClick={() => setBust(Math.floor(Date.now() / 1000))}
        >
          <RefreshCw className="size-4" />
        </button>
      </div>
      {ready &&
        (sharing === "classic" ? (
          <MotionShare
            file={`sswx-${prod.id}`}
            frames={frames.length}
            reel={async () =>
              (await import("@/features/share/reels")).radarReel(loop())
            }
          />
        ) : (
          <MapShare
            file={`sswx-${prod.id}`}
            cast={async () =>
              (await import("@/features/share/cast/casts")).radarCast({
                ...loop(),
                // A loop that is playing is shared at its newest frame.
                at: playing ? frames.length - 1 : frame,
                bust,
              })
            }
            onFilming={(on) => (filming.current = on)}
          />
        ))}
      <Rotation map={map} ready={ready} />
      <p className={s.desc}>{prod.desc}</p>
      {prod.legend.length > 0 && (
        <div className={s.legend}>
          {prod.legend.map((l) => (
            <span key={l.label}>
              <i style={{ background: l.color }} />
              {l.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
