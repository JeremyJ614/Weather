"use client";

import { everyMs } from "@/lib/motion/clock";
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
import {
  ChevronRight,
  History,
  Home,
  Layers,
  Pause,
  Play,
  RefreshCw,
  Search,
  Share2,
  Waves,
  Zap,
} from "lucide-react";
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
import { useOwnColors } from "@/lib/colors/useOwnColors";
import { noaaColors, noaaMap } from "@/lib/radar/noaa";
import { MapPicker } from "./MapPicker";
import { NoaaDeck } from "./NoaaDeck";
import { RADAR_SHELVES, cardOf } from "./maps";
import { OVER_RADAR, layerOf, useNoaa } from "./useNoaa";
import { siteMap } from "@/lib/radar/site";
import { readLink, type When } from "@/lib/radar/past";
import { useSite } from "./site/useSite";
import { StormKey } from "./storms/StormKey";
import { useStormSwitch } from "./storms/switch";
import { GlideBar, GlideStamp } from "./glide/GlideBar";
import { useLiveGlide } from "./glide/useLiveGlide";
import { Lens } from "@/features/lens/Lens";
import { MapKey } from "@/features/lens/MapKey";
import { Touch, type Look, type Probe } from "@/features/lens/probe";
import { Ring, type RingItem } from "@/components/ui/Ring";
import { useProbe } from "./useProbe";
import type { KeyPin } from "./ColorKey";
import s from "./Radar.module.css";
import p from "./past/past.module.css";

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

// The storm tracker (7.1) comes with the first look at it.
const Storms = dynamic(() => import("./storms/Storms").then((m) => m.Storms), {
  ssr: false,
});

// One radar's own panel (7.2) comes with the first look at one of its maps.
const SiteDeck = dynamic(
  () => import("./site/SiteDeck").then((m) => m.SiteDeck),
  { ssr: false },
);
const TiltStep = dynamic(
  () => import("./site/SiteDeck").then((m) => m.TiltStep),
  { ssr: false },
);

// The time machine (7.3) comes with the first trip.
const TimeMachine = dynamic(
  () => import("./past/TimeMachine").then((m) => m.TimeMachine),
  {
    ssr: false,
    loading: () => <p className={p.how}>Opening the archive…</p>,
  },
);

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
const NONE: string[] = [];
const NOTIMES: number[] = [];
const ago = (min: number) =>
  min < 1
    ? "Now"
    : min < 100
      ? `${min} min ago`
      : `${Math.round(min / 6) / 10} hr ago`;

/**
 * Live radar, MRMS and satellite on the interactive map, every product looping: IEM
 * reflectivity its last 50 minutes, RealEarth products their last ten published frames.
 * Every frame is its own layer, loaded up front, and frames fade from one to the next
 * (raster opacity), so playback never waits on a tile. Refreshes every 4 minutes. NOAA's own
 * MRMS maps (lib/radar/noaa.ts) are drawn on this device instead of loaded as tiles.
 */
export function RadarMap() {
  const { active } = usePlaces();
  const map = useRef<MaplibreMap | null>(null);
  const [ready, setReady] = useState(false);
  const sharing = useDesign("map-share");
  const choosing = useDesign("radar-picker");
  const tracker = useDesign("storm-tracker");
  const [tracking, setTracking] = useStormSwitch(tracker === "on");
  const [engine, setEngine] = useState("");
  const own = useOwnColors();
  // While a share films the map, its frames stay as they are.
  const filming = useRef(false);
  const [lent, setLent] = useState(false);
  // The time machine (7.3): on, and where a link says to open. The live map rests meanwhile.
  const machine = useDesign("time-machine");
  const [past, setPast] = useState<{ start: When | null } | null>(null);
  const [pastStill, setPastStill] = useState(0);
  const [over, setOver] = useState<HTMLDivElement | null>(null);
  const flat = useRef<(() => void) | null>(null);
  const away = !!past;
  // The inspector lens, the live key and the tool dial (7.4).
  const lensed = useDesign("radar-lens") !== "off";
  const keyed = useDesign("map-key") !== "classic";
  const dialed = useDesign("radar-tools") === "on";
  const [touch] = useState(() => new Touch());
  const [reading, setReading] = useState(false);
  const [then, setThen] = useState<{ look: Look; probe: Probe | null } | null>(
    null,
  );
  /** What the dial asked for: each goes up by one a time. */
  const [asks, setAsks] = useState({ maps: 0, lens: 0, share: 0, save: 0 });
  // The smooth loop (7.3): how far back, how it moves, how fast.
  const looping = useDesign("radar-loop");
  const [span, setSpan] = useState(60);
  const [gliding, setGliding] = useState(true);
  const [speed, setSpeed] = useState(1);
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
  // The frame on screen, by name; none is the newest.
  const [at, setAt] = useState<string | null>(null);
  const [playing, setPlaying] = useState(true);
  // NOAA's maps load their last hour only when Play asks for it.
  const [hour, setHour] = useState(false);
  const noaa = !away && prod.source === "noaa" ? noaaMap(prod.id) : null;
  const paint = useMemo(() => (noaa ? noaaColors(noaa, own) : []), [noaa, own]);
  const one = !away && prod.source === "site" ? siteMap(prod.id) : null;
  const [smooth, setSmooth] = useState(true);
  const site = useSite({
    map,
    ready,
    provider: engine,
    m: one,
    colors: own,
    place: active,
    smooth,
    hour,
  });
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
  const tiles =
    away || prod.source === "noaa" || prod.source === "site"
      ? NONE
      : prod.source !== "realearth"
        ? LOOP
        : times?.code === prod.code && times.t.length
          ? times.t
          : [""];
  const turns = site.frames;
  const sweep = site.layer;
  const tuned = site.state;
  const own40 =
    one && hour && sweep && tuned?.site && !tuned.left && turns.length > 1;
  const glide = useLiveGlide({
    map,
    ready,
    on: looping === "smooth" && !away,
    lent,
    prod,
    noaa,
    colors: paint,
    frames: prod.source === "realearth" && tiles[0] ? tiles : NONE,
    site: own40
      ? {
          key: `${tuned.site!.id}|${site.tilt}|${one.id}`,
          turns,
          layer: sweep,
        }
      : null,
    span,
    smooth: gliding,
    speed,
    playing,
    tick: bust,
  });
  // The smooth loop brings its own pictures, so the page only keeps the newest of its own.
  const spare = glide.able && sharing !== "classic";
  const covered = glide.up && !lent;
  // The loop is well before the newest scan: the storm tracker's tags belong to now.
  const newestAt = glide.times[glide.times.length - 1] ?? 0;
  const earlier = useSyncExternalStore(
    glide.clock.listen,
    () => covered && glide.clock.t < newestAt - 12 * 60_000,
    () => false,
  );
  const drawn = useNoaa({
    map,
    ready,
    m: noaa,
    colors: paint,
    hour: hour && !spare,
    tick: bust,
    place: active,
    opacity: OPACITY,
    paused: !playing && !covered,
    shown: at ?? "",
  });
  const frames = noaa
    ? drawn.frames.map((f) => f.valid)
    : one
      ? site.frames.map((t) => String(t.at))
      : tiles;
  const ids = noaa
    ? drawn.frames.map(layerOf)
    : frames.map((_, i) => `radar-${i}`);
  const loops = frames.length > 1;
  const frameKey = frames.join();
  const found = at === null ? -1 : frames.indexOf(at);
  const frame = found < 0 ? Math.max(0, frames.length - 1) : found;
  const age = (f: string) =>
    noaa
      ? Math.max(0, Math.round((now() - Date.parse(f)) / 60_000))
      : one
        ? Math.max(0, Math.round((now() - Number(f)) / 60_000))
        : ageOf(prod, f);

  const shownAt = noaa
    ? Date.parse(frames[frame] ?? "") || 0
    : one
      ? (site.frames[frame]?.at ?? site.frames.at(-1)?.at ?? 0)
      : 0;
  const reads = useProbe({
    map,
    ready: ready && !away && (lensed || keyed),
    mosaic: !away && prod.source === "iem",
    noaa,
    one,
    own,
    paint,
    live: true,
    now: {
      eye: glide.eye,
      up: glide.up,
      clock: glide.clock,
      times: glide.up
        ? glide.times
        : noaa
          ? drawn.frames.map((f) => Date.parse(f.valid))
          : NOTIMES,
      files: glide.up ? glide.files : drawn.frames,
      shown: shownAt,
      behind: prod.source === "iem" ? age(frames[frame] ?? "") : 0,
      turns: () => site.frames,
      radar: tuned?.site ?? null,
      motion: site.motion,
    },
    stamp: `${prod.id}|${bust}|${glide.still}|${glide.up ? "" : shownAt}|${one ? site.frames.length : ""}`,
  });
  const probe = away ? (then?.probe ?? null) : reads.probe;
  const [pins, setPins] = useState<KeyPin[]>([]);
  const isKeyed = keyed && !!reads.look && !away;

  const spareNow = useRef(spare);
  useEffect(() => {
    spareNow.current = spare;
  });
  // Rebuild the product's layers whenever it (or the refresh tick) changes.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    for (let i = 0; i < Math.max(LOOP.length, RE_FRAMES); i++) {
      if (m.getLayer(`radar-${i}`)) m.removeLayer(`radar-${i}`);
      if (m.getSource(`radar-${i}`)) m.removeSource(`radar-${i}`);
    }
    tiles.forEach((f, i) => {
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
          layout: {
            visibility:
              spareNow.current && i < tiles.length - 1 ? "none" : "visible",
          },
          paint: {
            "raster-opacity": i === tiles.length - 1 ? OPACITY : 0,
            "raster-fade-duration": 0,
            "raster-opacity-transition": { duration: 350 },
          },
        },
        // Radar frames stay under the rotation tracks and the storm tracker when those are on.
        OVER_RADAR.find((x) => m.getLayer(x)),
      );
    });
    if (tiles.length) queueMicrotask(() => setAt(null));
  }, [prod, bust, ready, tiles.join()]); // eslint-disable-line react-hooks/exhaustive-deps -- the tiles' names stand for them

  // Under the smooth loop the page's own frames rest: the older ones don't load at all, and the
  // newest one hides once the loop is on the map.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    if (one) {
      if (covered) site.show(null);
      return;
    }
    const top = ids[ids.length - 1];
    for (const id of ids) {
      if (!m.getLayer(id)) continue;
      m.setLayoutProperty(
        id,
        "visibility",
        spare && id !== top ? "none" : "visible",
      );
      if (covered) m.setPaintProperty(id, "raster-opacity", 0);
      else if (spare && id === top && !lent)
        m.setPaintProperty(id, "raster-opacity", OPACITY);
    }
    // `frameKey` stands for the layers' names.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spare, covered, lent, ready, prod, bust, frameKey]);

  // Watch the tiles actually arriving: a feed whose tiles keep failing is marked down, so the
  // next render draws a working source; a feed delivering tiles is marked up again.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const feed = prod.source === "realearth" ? "realearth" : "iem";
    if (away || (prod.source !== "iem" && prod.source !== "realearth")) return;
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
  }, [prod, bust, ready, frameKey, away]);

  // The frame on screen, for the loop's rest while a finger moves the map.
  const onScreen = useRef("");
  useEffect(() => {
    onScreen.current = ids[frame] ?? "";
  });
  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !loops || spare || prod.source === "site") return;
    return restWhileMoving(m, ids, () => onScreen.current);
    // `frameKey` stands for the layers' names.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prod, bust, ready, frameKey, spare]);

  // Play the loop: one frame visible at a time, the newest held a little longer.
  useEffect(() => {
    const m = map.current;
    if (
      !m ||
      !ready ||
      !loops ||
      !playing ||
      spare ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    let i = frame;
    const set = (k: number, v: number) =>
      m.getLayer(ids[k]) && m.setPaintProperty(ids[k], "raster-opacity", v);
    return everyMs(m.getContainer(), 650, () => {
      if (m.isMoving()) return;
      const next = (i + 1) % frames.length;
      if (one) site.show(site.frames[next] ?? null);
      else {
        set(i, 0);
        set(next, OPACITY);
      }
      i = next;
      setAt(frames[next]);
    });
    // The frame only seeds where playback resumes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, loops, playing, prod, bust, frameKey, spare]);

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

  // A link to a past moment opens right there.
  useEffect(() => {
    const t = setTimeout(() => {
      const w = readLink(location.search, now());
      if (!w) return;
      setProd(cardOf(w.map).product);
      setPlaying(false);
      setPast({ start: w });
    }, 0);
    return () => clearTimeout(t);
  }, []);
  // What the graphics chip draws lies right on the flat map only.
  const drawnHere = away || covered || !!one;
  useEffect(() => {
    if (ready && drawnHere) flat.current?.();
  }, [ready, drawnHere]);

  const leave = () => {
    setPast(null);
    setPastStill(0);
    setAt(null);
    setHour(false);
    setBust(Math.floor(Date.now() / 1000));
    setPlaying(chosen.source !== "noaa" && chosen.source !== "site");
    if (location.search.includes("when="))
      history.replaceState(history.state, "", location.pathname);
  };

  const awayNow = useRef(false);
  useEffect(() => {
    awayNow.current = away;
  });
  useEffect(() => {
    if (active && map.current && !awayNow.current)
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
    // The newest frame of one radar is its live picture.
    if (one)
      site.show(i === frames.length - 1 ? null : (site.frames[i] ?? null));
    ids.forEach(
      (id, k) =>
        m.getLayer(id) &&
        m.setPaintProperty(id, "raster-opacity", k === i ? OPACITY : 0),
    );
    setAt(frames[i] ?? null);
  };

  /** Back to the live picture: a loop belongs to one tilt. */
  const newest = () => {
    site.show(null);
    setAt(null);
    setHour(false);
    setPlaying(false);
  };

  /** The loop as it stands, for a share: the smooth one gives its real scans. */
  const loop = () => {
    const g = glide.up ? glide.times : null;
    const rest = g?.indexOf(glide.still) ?? -1;
    return {
      map: map.current,
      prod,
      ids,
      opacity: OPACITY,
      pause: () => setPlaying(false),
      ...(g
        ? {
            frames: prod.source === "realearth" ? frames : g.map(String),
            at: rest < 0 ? g.length - 1 : rest,
            age: (f: string) =>
              prod.source === "realearth"
                ? age(f)
                : Math.max(0, Math.round((now() - Number(f)) / 60_000)),
            // The page's newest frame is put back; the loop covers it again by itself.
            restore: () => show(frames.length - 1),
          }
        : {
            frames,
            // A loop that is playing is shared at its newest frame.
            at: playing ? frames.length - 1 : frame,
            age,
            restore: show,
          }),
    };
  };
  const choose = (id: string) => {
    const next = cardOf(id).product;
    setProd(next);
    setAt(null);
    setHour(false);
    // These wait for Play: their last hour is several megabytes.
    site.show(null);
    setPlaying(next.source !== "noaa" && next.source !== "site");
  };
  const play = () => {
    if ((noaa || one) && !hour) {
      setHour(true);
      setPlaying(true);
    } else setPlaying(!playing);
  };

  const onReady = ({ map: any, provider, ctl }: ReadyMap) => {
    map.current = any as unknown as MaplibreMap;
    flat.current = () => ctl.globe(false);
    setEngine(provider);
    setReady(true);
  };

  const home = () =>
    map.current?.flyTo(
      active
        ? { center: [active.lon, active.lat], zoom: 7, duration: 1400 }
        : { center: [-96, 38], zoom: 3.4, duration: 1400 },
    );
  const icon = "size-[21px]";
  const quick = [
    ["n0q", "Rain"],
    ["mrmsmesh", "Hail"],
    ["mrmsrot", "Rotation"],
    ["site-ref", "One\nradar"],
  ] as const;
  const tools: RingItem[] = [
    {
      id: "maps",
      label: "Maps",
      icon: <Layers className={icon} />,
      note: cardOf(chosen.id).label,
      kids: [
        ...quick.map(([id, label]) => ({
          id,
          label,
          on: cardOf(chosen.id).id === cardOf(id).id,
          act: () => choose(id),
        })),
        {
          id: "all",
          label: "All\nmaps",
          act: () => setAsks((a) => ({ ...a, maps: a.maps + 1 })),
        },
      ],
    },
    {
      id: "play",
      label: playing ? "Pause" : "Play",
      icon: playing ? <Pause className={icon} /> : <Play className={icon} />,
      note: one ? "Last 40 minutes" : span > 60 ? "Last 2 hours" : "Last hour",
      act: play,
    },
    {
      id: "loop",
      label: "Loop",
      icon: <Waves className={icon} />,
      note: `${gliding ? "Smooth" : "Real scans"}, ${span > 60 ? "2 hours" : "1 hour"}`,
      kids: [
        {
          id: "smooth",
          label: "Smooth",
          on: gliding,
          act: () => setGliding(true),
        },
        {
          id: "scans",
          label: "Real\nscans",
          on: !gliding,
          act: () => setGliding(false),
        },
        { id: "1h", label: "1 hour", on: span <= 60, act: () => setSpan(60) },
        { id: "2h", label: "2 hours", on: span > 60, act: () => setSpan(120) },
        {
          id: "fast",
          label: speed > 1 ? "Slower" : "Faster",
          act: () => setSpeed(speed > 1 ? 1 : 2),
        },
      ],
    },
    ...(tracker !== "off"
      ? [
          {
            id: "storms",
            label: "Storms",
            icon: <Zap className={icon} />,
            on: tracking,
            stay: true,
            note: tracking ? "Tracking" : "Off",
            act: () => setTracking(!tracking),
          },
        ]
      : []),
    ...(lensed
      ? [
          {
            id: "lens",
            label: "Lens",
            icon: <Search className={icon} />,
            note: "Read any spot",
            act: () => setAsks((a) => ({ ...a, lens: a.lens + 1 })),
          },
        ]
      : []),
    {
      id: "home",
      label: active ? "My place" : "All US",
      icon: <Home className={icon} />,
      note: active?.label.split(",")[0] ?? "Whole country",
      act: home,
    },
    ...(machine !== "off"
      ? [
          {
            id: "past",
            label: "Past",
            icon: <History className={icon} />,
            note: "Time machine",
            act: () => {
              setPlaying(false);
              setPast({ start: null });
            },
          },
        ]
      : []),
    {
      id: "share",
      label: "Share",
      icon: <Share2 className={icon} />,
      note: "Picture or video",
      kids: [
        {
          id: "send",
          label: "Share",
          act: () =>
            setAsks((a) => ({ ...a, share: Math.max(a.share, a.save) + 1 })),
        },
        {
          id: "keep",
          label: "Download",
          act: () =>
            setAsks((a) => ({ ...a, save: Math.max(a.share, a.save) + 1 })),
        },
      ],
    },
  ];

  const sky = site.state;
  const status = one
    ? !sky || sky.phase === "finding"
      ? "Finding the nearest radar on the air…"
      : sky.phase === "off"
        ? "None of the radars around here are sending right now."
        : !sky.frames.length && !sky.part
          ? `Tuning in to ${sky.site?.name}…`
          : hour && sky.left
            ? `Loading the last 40 minutes: ${sky.left} to go`
            : ""
    : noaa
      ? drawn.error
        ? "NOAA's radar files aren't answering. Trying again every few minutes."
        : drawn.loading
          ? "Drawing NOAA's newest file…"
          : hour && drawn.left
            ? `Loading the last hour: ${drawn.left} to go`
            : ""
      : "";
  return (
    <div className="grid gap-3">
      {choosing === "rows" ? (
        RADAR_SHELVES.map((g) => (
          <div key={g.id} className={s.row} role="group" aria-label={g.label}>
            <span>{g.label}</span>
            {g.cards.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={c.id === chosen.id}
                onClick={() => choose(c.id)}
              >
                {c.label}
              </button>
            ))}
          </div>
        ))
      ) : (
        <MapPicker
          id={chosen.id}
          colors={own}
          onPick={choose}
          ask={asks.maps}
        />
      )}
      <div className="relative">
        <WeatherMap
          center={[-96, 38]}
          zoom={3.4}
          label={`${prod.label} map`}
          className="h-[60dvh] min-h-80"
          onReady={onReady}
          actions={false}
        />
        <div ref={setOver} className={s.over} />
        {!away && (stoodIn || satDown) && (
          <span className={s.feedNote} role="status">
            {satDown
              ? "Satellite feed (SSEC RealEarth) isn't answering. Trying again every minute."
              : `Backup feed: ${prod.label}. ${chosen.source === "iem" ? "Iowa Environmental Mesonet" : "SSEC RealEarth"} isn't answering; this switches back by itself.`}
          </span>
        )}
        {status && (
          <span className={s.feedNote} role="status">
            {status}
          </span>
        )}
        {covered ? (
          <GlideStamp clock={glide.clock} />
        ) : (
          (loops || noaa || one) &&
          frames[frame] !== undefined && (
            <span className={s.stamp}>{ago(age(frames[frame]))}</span>
          )
        )}
        {one && sky?.phase === "live" && (
          <TiltStep
            view={{
              ...site,
              setTilt: (t) => {
                newest();
                site.setTilt(t);
              },
            }}
          />
        )}
        {ready && tracker !== "off" && (
          <>
            <button
              type="button"
              className={s.storms}
              aria-pressed={tracking}
              onClick={() => setTracking(!tracking)}
            >
              <Zap aria-hidden />
              Storms
            </button>
            {tracking && (!away || pastStill > 0) && (
              <Storms
                key={away ? "then" : "now"}
                map={map}
                provider={engine}
                place={active}
                filming={filming}
                close={one || (away && prod.source === "site") ? 8.8 : 7}
                faded={earlier || reading}
                when={away ? pastStill : 0}
              />
            )}
          </>
        )}
        {ready && dialed && !away && !reading && (
          <Ring
            items={tools}
            label="Radar tools"
            className={one ? s.dialHigh : s.dial}
          />
        )}
        {ready && lensed && (
          <Lens
            map={map}
            ready={ready}
            probe={probe}
            touch={touch}
            onOpen={setReading}
            low={tracking && tracker !== "off"}
            ask={asks.lens}
          />
        )}
      </div>
      {isKeyed && (
        <MapKey
          key={reads.look!.id}
          look={reads.look!}
          probe={reads.probe}
          touch={touch}
          map={map}
          ready={ready}
          pins={noaa || one ? pins : undefined}
          reads={lensed}
        />
      )}
      {past ? (
        <TimeMachine
          map={map}
          over={over}
          ready={ready}
          prod={chosen}
          own={own}
          start={past.start}
          onStill={setPastStill}
          onClose={leave}
          touch={touch}
          keyed={keyed}
          reads={lensed}
          onReads={setThen}
        />
      ) : spare || (one && glide.can && sharing !== "classic") ? (
        <GlideBar
          playing={playing}
          up={glide.up}
          told={glide.told}
          clock={glide.clock}
          times={glide.times}
          hint={
            one
              ? "Play the last 40 minutes, about 5 MB"
              : noaa
                ? `Play the last ${span > 60 ? "2 hours" : "hour"}`
                : "Paused at the newest scan"
          }
          span={one || prod.source === "realearth" ? 0 : span}
          onSpan={setSpan}
          smooth={gliding}
          onSmooth={setGliding}
          speed={speed}
          onSpeed={setSpeed}
          onPlay={play}
          onSeek={(t) => {
            setPlaying(false);
            glide.seek(t);
          }}
          onRefresh={() => setBust(Math.floor(Date.now() / 1000))}
        />
      ) : (
        <div className={s.controls}>
          {(loops || noaa?.every || (one && frames.length > 0)) && (
            <button
              type="button"
              aria-label={playing ? "Pause" : "Play"}
              onClick={play}
            >
              {playing ? (
                <Pause className="size-4" />
              ) : (
                <Play className="size-4" />
              )}
            </button>
          )}
          {loops ? (
            <>
              <input
                type="range"
                min={0}
                max={frames.length - 1}
                value={frame}
                onChange={(e) => show(+e.target.value)}
                aria-label="Loop frame"
              />
            </>
          ) : one ? (
            <span className={s.hint}>
              {playing
                ? "Loading the last 40 minutes"
                : frames.length
                  ? "Play the last 40 minutes, about 5 MB"
                  : ""}
            </span>
          ) : (
            noaa && (
              <span className={s.hint}>
                {noaa.every
                  ? "Play the last hour"
                  : `NOAA's newest: ${drawn.now ? new Date(drawn.now.valid).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "…"}`}
              </span>
            )
          )}
          <button
            type="button"
            aria-label="Refresh"
            onClick={() => setBust(Math.floor(Date.now() / 1000))}
          >
            <RefreshCw className="size-4" />
          </button>
        </div>
      )}
      {ready && machine !== "off" && !away && (
        <button
          type="button"
          className={p.enter}
          onClick={() => {
            setPlaying(false);
            setPast({ start: null });
          }}
        >
          <span className={p.dial}>
            <History aria-hidden />
          </span>
          <span>
            <b>Time machine</b>
            <em>Replay any storm since 2011 on this map</em>
          </span>
          <ChevronRight aria-hidden />
        </button>
      )}
      {ready &&
        frames.length > 0 &&
        (sharing === "classic" && !one ? (
          <MotionShare
            file={`sswx-${prod.id}`}
            frames={frames.length}
            reel={async () =>
              (await import("@/features/share/reels")).radarReel(loop())
            }
          />
        ) : (
          <MapShare
            ask={
              asks.save > asks.share
                ? { n: asks.save, as: "save" }
                : { n: asks.share, as: "share" }
            }
            file={`sswx-${prod.id}`}
            cast={async () => {
              const cast = await import("@/features/share/cast/casts");
              const d = loop();
              if (one && sky?.site)
                return cast.siteCast({
                  ...d,
                  m: one,
                  colors: own,
                  site: sky.site,
                  tilt: site.tilt,
                  turns: site.frames,
                  motion: site.motion,
                  hold: site.show,
                });
              return noaa
                ? cast.noaaCast({
                    ...d,
                    m: noaa,
                    colors: paint,
                    files: (glide.up ? glide.files : drawn.frames).map(
                      (f) => f.key,
                    ),
                  })
                : cast.radarCast({
                    ...d,
                    bust,
                    moments:
                      glide.up && prod.source === "iem"
                        ? glide.times
                        : undefined,
                  });
            }}
            onFilming={(on) => {
              filming.current = on;
              setLent(on);
            }}
          />
        ))}
      {noaa && (
        <NoaaDeck
          m={noaa}
          colors={paint}
          now={drawn.now}
          place={active}
          onGo={(lat, lon) =>
            map.current?.flyTo({ center: [lon, lat], zoom: 7, duration: 1400 })
          }
          onPins={isKeyed ? setPins : undefined}
        />
      )}
      {one && (
        <SiteDeck
          m={one}
          view={{
            ...site,
            setTilt: (t) => {
              newest();
              site.setTilt(t);
            },
          }}
          turn={
            site.frames.find((t) => t.at === glide.still) ??
            site.frames[frame] ??
            null
          }
          place={active}
          colors={own}
          smooth={smooth}
          onSmooth={setSmooth}
          onGo={(lat, lon) =>
            map.current?.flyTo({ center: [lon, lat], zoom: 9, duration: 1400 })
          }
          onPins={isKeyed ? setPins : undefined}
        />
      )}
      {!away && <p className={s.desc}>{prod.desc}</p>}
      {tracking && tracker !== "off" && <StormKey colors={own} />}
      {!away && <Rotation map={map} ready={ready} />}
      {!away && !isKeyed && prod.legend.length > 0 && (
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
