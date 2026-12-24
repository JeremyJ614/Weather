"use client";

import { everyMs } from "@/lib/motion/clock";
import { pollWhileVisible } from "@/lib/client/poll";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Map as MaplibreMap } from "maplibre-gl";
import { Flame, Map as MapIcon, Pause, Play, Radar } from "lucide-react";
import { WeatherMap, type ReadyMap } from "@/features/map/WeatherMap";
import { restWhileMoving } from "@/features/map/rest";
import { HomeTabs } from "@/features/news/HomeTabs";
import { usePlaces } from "@/features/location/usePlaces";
import { pick, type Colors } from "@/lib/colors/pick";
import { LT_BANDS, LT_CLASSES } from "@/lib/lightning/style";
import type { LiveBoard } from "@/lib/lightning/boardLive";
import {
  allClearAt,
  awayFrom,
  compass,
  compassWord,
  heatAround,
  motion,
  offset,
  type NearFrame,
} from "@/lib/lightning/around";
import { FlashTimer } from "./FlashTimer";
import { Nation } from "./Nation";
import { Scope } from "./Scope";
import s from "./Lightning.module.css";

type Near = {
  cellSqMi: number;
  frames: NearFrame[];
  points: [number, number, number][];
};
export type Hotspot = {
  lat: number;
  lon: number;
  peak: number;
  score: number;
  place: string;
};
export type National = {
  times: string[];
  national: {
    t: string;
    lit: number | null;
    litBefore: number | null;
    hotspots: Hotspot[];
  } | null;
};
const WMS = "https://nowcoast.noaa.gov/geoserver/ows";
const LAYER = "lightning_detection:ldn_lightning_strike_density";
const tm = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
function useJson<T>(url: string | null, every = 0) {
  const [res, setRes] = useState<{ url: string; d: T | "error" } | null>(null);
  useEffect(() => {
    if (!url) return;
    let live = true;
    const load = () =>
      fetch(url)
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((d: T) => live && setRes({ url, d }))
        .catch(
          () =>
            live &&
            setRes((p) =>
              p?.url === url && p.d !== "error" ? p : { url, d: "error" },
            ),
        );
    const stop = every ? pollWhileVisible(load, every) : (load(), () => {});
    return () => {
      live = false;
      stop();
    };
  }, [url, every]);
  return url && res?.url === url ? res.d : null;
}

/** Lightning Monitoring: lightning around you, the live national loop, and hotspots. */
export function LightningView({ colors }: { colors: Colors }) {
  const c = (k: string) =>
    pick(
      colors,
      `lt:${k}`,
      LT_BANDS.find((b) => b.key === k)?.color ?? "#ffffff",
    );
  const nat = useJson<National>("/api/lightning/national", 5 * 60_000);
  // The last few hours, ranked; the feed itself is rebuilt every 10 minutes at most.
  const board = useJson<LiveBoard>("/api/tv/lightning-board", 15 * 60_000);
  const { active } = usePlaces();
  return (
    <div className="grid gap-4">
      <NearYou c={c} nat={nat} board={board} />
      <HomeTabs
        label="Lightning"
        variant="deck"
        tabs={[
          {
            id: "lt-map",
            label: "Live Map",
            icon: <MapIcon aria-hidden />,
            panel: (
              <LoopMap times={nat && nat !== "error" ? nat.times : null} />
            ),
          },
          {
            id: "lt-hot",
            label: "Nationwide",
            icon: <Flame aria-hidden />,
            panel: (
              <Nation
                nat={nat}
                board={board}
                at={active ? [active.lat, active.lon] : null}
                c={c}
              />
            ),
          },
          {
            id: "lt-safe",
            label: "Safety",
            icon: <Radar aria-hidden />,
            panel: (
              <div className="grid gap-3">
                <FlashTimer />
                <Safety />
              </div>
            ),
          },
        ]}
      />
      <p className={s.foot}>
        Source: NOAA nowCOAST lightning strike density from the U.S. National
        Lightning Detection Network and GLD360 (15-minute frames, 8 km), a
        derived product NOAA clears for public distribution. Distances are
        measured from those frames, so treat them as within a few miles.
      </p>
    </div>
  );
}

const CLOSE = [10, 30, 60, 120];
const WIDE = [150, 300, 450, 600];
const NONE: [number, number, number][] = [];

function NearYou({
  c,
  nat,
  board,
}: {
  c: (k: string) => string;
  nat: National | "error" | null;
  board: LiveBoard | "error" | null;
}) {
  const { active } = usePlaces();
  const d = useJson<Near>(
    active
      ? `/api/lightning/near?lat=${active.lat.toFixed(2)}&lon=${active.lon.toFixed(2)}`
      : null,
    5 * 60_000,
  );
  const [pickWide, setWide] = useState<boolean | null>(null);
  const lat = active?.lat ?? 0;
  const lon = active?.lon ?? 0;
  const at = useMemo<[number, number]>(() => [lat, lon], [lat, lon]);
  const heat = useMemo(
    () =>
      board && board !== "error"
        ? heatAround(board.heat, board.box, at, 600)
        : NONE,
    [board, at],
  );
  const spots = useMemo(
    () =>
      (nat && nat !== "error" ? (nat.national?.hotspots ?? []) : []).map(
        (h) => ({
          h,
          ...awayFrom(at, h.lat, h.lon),
          xy: offset(at, h.lat, h.lon),
        }),
      ),
    [nat, at],
  );
  const shown = useMemo(
    () => spots.map((x): [number, number, number] => [...x.xy, x.h.peak]),
    [spots],
  );
  if (!active)
    return (
      <p className={s.card}>
        Set your location on the Homepage to see lightning around you.
      </p>
    );
  if (!d)
    return (
      <p className={s.muted}>Checking for lightning around {active.label}…</p>
    );
  if (d === "error" || !d.frames.length)
    return (
      <p className={s.card}>
        NOAA&apos;s lightning frames aren&apos;t answering right now.
      </p>
    );
  const now = d.frames[d.frames.length - 1];
  const first = d.frames[0];
  const ring = (r: number) => (Math.PI * r * r) / d.cellSqMi;
  const pct = (n: number, r: number) => {
    const v = (n / ring(r)) * 100;
    return n && v < 1 ? "<1" : String(Math.min(100, Math.round(v)));
  };
  const near = now.nearest && now.nearest.miles <= 120 ? now.nearest : null;
  const level = !near
    ? "none"
    : near.miles <= 10
      ? "danger"
      : near.miles <= 30
        ? "near"
        : "far";
  const trend =
    now.in60 > first.in60 * 1.25 + 5
      ? "Growing"
      : now.in60 < first.in60 * 0.75 - 5
        ? "Fading"
        : "Steady";
  const move = motion(d.frames);
  const clear = allClearAt(d.frames);
  const closest = [...spots].sort((a, b) => a.miles - b.miles)[0];
  const wide = pickWide ?? level === "none";
  const range = wide ? 600 : 120;
  const color = {
    none: "var(--accent)",
    far: c("light"),
    near: c("moderate"),
    danger: c("heavy"),
  }[level];
  return (
    <section
      className={s.near}
      data-level={level}
      style={{ ["--c" as string]: color }}
    >
      <div className={s.top}>
        <p className={s.eyebrow}>
          {active.label} · {tm(now.t)}
        </p>
        <div className={s.toggle} role="group" aria-label="Scope range">
          {[false, true].map((w) => (
            <button
              key={String(w)}
              type="button"
              aria-pressed={wide === w}
              onClick={() => setWide(w)}
            >
              {w ? "600 mi" : "120 mi"}
            </button>
          ))}
        </div>
      </div>
      <Scope
        at={at}
        range={range}
        rings={wide ? WIDE : CLOSE}
        now={wide ? shown : d.points}
        past={wide ? heat : NONE}
        spots={spots
          .filter((x) => x.miles <= range * 0.92)
          .slice(0, 3)
          .map((x) => ({
            x: x.xy[0],
            y: x.xy[1],
            name: `${x.miles} mi`,
          }))}
        c={c}
        label={`Lightning within ${range} miles of ${active.label}`}
      />
      <div className={s.keyRow} aria-hidden>
        {LT_BANDS.map((b) => (
          <span key={b.key}>
            <i style={{ background: c(b.key) }} />
            {b.label}
          </span>
        ))}
      </div>
      {wide && (
        <p className={s.muted}>
          Faint patches are the last few hours; bright dots are the strongest
          storms now.
        </p>
      )}
      <div className={s.head}>
        <h2>
          {near
            ? near.miles <= 2
              ? "Lightning overhead"
              : `${near.miles} miles ${compassWord(near.bearing)}`
            : "You're in the clear"}
        </h2>
        <p className={s.read}>
          {level === "danger"
            ? "Close enough to strike you. Get indoors or into a hard-topped car now."
            : level === "near"
              ? "Able to reach you quickly. Plan to be inside if it moves closer."
              : level === "far"
                ? "Storms are active, but not close enough to strike you yet."
                : closest
                  ? `No lightning within 120 miles. The nearest active storm is ${closest.miles.toLocaleString()} miles ${compassWord(closest.bearing)}, ${/^\d/.test(closest.h.place) ? closest.h.place : `near ${closest.h.place}`}.`
                  : "No lightning within 120 miles, and no active storms across the Lower 48."}
        </p>
      </div>
      <div className={s.facts}>
        <div>
          <span>Movement</span>
          <b>
            {!move
              ? "None"
              : move.way === "closing"
                ? "Closing in"
                : move.way === "leaving"
                  ? "Moving away"
                  : "Holding"}
          </b>
          <small>
            {!move
              ? "nothing to track"
              : move.way === "closing"
                ? move.minutes != null
                  ? `overhead in about ${move.minutes} min at this pace`
                  : "new storms nearer to you"
                : move.way === "leaving"
                  ? `edge pulling back ${move.mph} mph`
                  : "staying put this hour"}
          </small>
        </div>
        <div>
          <span>Activity</span>
          <b>{first.in60 || now.in60 ? trend : "Quiet"}</b>
          <small>within 60 miles, past hour</small>
        </div>
        <div>
          <span>30-minute rule</span>
          <b>
            {clear == null
              ? "Clear"
              : clear > Date.parse(now.t) + 15 * 60_000
                ? tm(new Date(clear).toISOString())
                : "Clear"}
          </b>
          <small>
            {clear == null
              ? "none within 10 mi this hour"
              : clear > Date.parse(now.t) + 15 * 60_000
                ? "earliest safe time, if no more"
                : "30 minutes since the last"}
          </small>
        </div>
      </div>
      <div className={s.hour}>
        <p className={s.eyebrow}>The last hour around you</p>
        {[
          ["10 mi", "in10", 10],
          ["30 mi", "in30", 30],
          ["60 mi", "in60", 60],
        ].map(([label, key, r]) => (
          <div key={label}>
            <span>{label}</span>
            {d.frames.map((f) => {
              const n = f[key as "in10" | "in30" | "in60"];
              return (
                <i
                  key={f.t}
                  title={`${tm(f.t)}: ${pct(n, r as number)}%`}
                  style={{
                    opacity: n
                      ? 0.35 + Math.min(0.65, (n / ring(r as number)) * 2.6)
                      : 1,
                    background: n ? color : undefined,
                  }}
                />
              );
            })}
            <b>{pct(now[key as "in10" | "in30" | "in60"], r as number)}%</b>
          </div>
        ))}
        <p className={s.ends}>
          <span>{tm(first.t)}</span>
          <span>share of the area with lightning</span>
          <span>{tm(now.t)}</span>
        </p>
      </div>
      {near && (
        <p className={s.muted}>
          Nearest edge: {near.miles} mi {compass(near.bearing)}. Distances come
          from 8 km frames, so allow a few miles.
        </p>
      )}
    </section>
  );
}

/** The last two hours of NOAA frames as a loop; every frame is its own layer, cross-faded. */
function LoopMap({ times }: { times: string[] | null }) {
  const { active } = usePlaces();
  const map = useRef<MaplibreMap | null>(null);
  const [ready, setReady] = useState(false);
  const frames = (times ?? []).slice(-8);
  const [i, setI] = useState(-1);
  const [playing, setPlaying] = useState(true);
  const key = frames.join();
  const idx = i < 0 || i >= frames.length ? frames.length - 1 : i;
  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !frames.length) return;
    for (let k = 0; k < 8; k++) {
      if (m.getLayer(`lt-${k}`)) m.removeLayer(`lt-${k}`);
      if (m.getSource(`lt-${k}`)) m.removeSource(`lt-${k}`);
    }
    frames.forEach((t, k) => {
      m.addSource(`lt-${k}`, {
        type: "raster",
        tileSize: 256,
        tiles: [
          `${WMS}?service=WMS&version=1.3.0&request=GetMap&layers=${LAYER}&styles=&format=image/png&transparent=true&crs=EPSG:3857&bbox={bbox-epsg-3857}&width=256&height=256&time=${t}`,
        ],
      });
      m.addLayer({
        id: `lt-${k}`,
        type: "raster",
        source: `lt-${k}`,
        paint: {
          "raster-opacity": k === frames.length - 1 ? 0.9 : 0,
          "raster-fade-duration": 0,
          "raster-opacity-transition": { duration: 300 },
        },
      });
    });
  }, [ready, key]); // eslint-disable-line react-hooks/exhaustive-deps -- key is the frame list
  const show = (n: number) => {
    const m = map.current;
    if (!m) return;
    frames.forEach(
      (_, k) =>
        m.getLayer(`lt-${k}`) &&
        m.setPaintProperty(`lt-${k}`, "raster-opacity", k === n ? 0.9 : 0),
    );
    setI(n);
  };
  useEffect(() => {
    if (
      !ready ||
      !playing ||
      frames.length < 2 ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    let n = idx;
    const box = map.current?.getContainer();
    if (!box) return;
    return everyMs(box, 800, () => {
      const m = map.current;
      if (!m || m.isMoving()) return;
      n = (n + 1) % frames.length;
      frames.forEach(
        (_, k) =>
          m.getLayer(`lt-${k}`) &&
          m.setPaintProperty(`lt-${k}`, "raster-opacity", k === n ? 0.9 : 0),
      );
      setI(n);
    });
  }, [ready, playing, key]); // eslint-disable-line react-hooks/exhaustive-deps -- idx only seeds the loop
  // While a finger moves the map only the frame on screen loads and draws.
  const onScreen = useRef("");
  useEffect(() => {
    onScreen.current = `lt-${idx}`;
  }, [idx]);
  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !frames.length) return;
    return restWhileMoving(
      m,
      frames.map((_, k) => `lt-${k}`),
      () => onScreen.current,
    );
  }, [ready, key]); // eslint-disable-line react-hooks/exhaustive-deps -- key is the frame list
  useEffect(() => {
    if (active && ready)
      map.current?.flyTo({
        center: [active.lon, active.lat],
        zoom: 5.5,
        duration: 900,
      });
  }, [active, ready]);
  const onReady = ({ map: any }: ReadyMap) => {
    map.current = any as unknown as MaplibreMap;
    setReady(true);
  };
  if (times && !times.length)
    return (
      <p className={s.muted}>No lightning frames are available right now.</p>
    );
  return (
    <div className="grid gap-3">
      <div className="relative">
        <WeatherMap
          center={[-96, 37]}
          zoom={3.3}
          label="Lightning map"
          className="h-[55dvh] min-h-80"
          onReady={onReady}
          when={frames[idx] ? tm(frames[idx]) : undefined}
          legend={{
            scale: {
              colors: LT_CLASSES.map((k) => `rgb(${k.rgb.join(",")})`),
              ticks: LT_CLASSES.map((k) => k.v),
              name: "Strikes per km² per minute ×1,000",
            },
          }}
        />
        {frames[idx] && <span className={s.stamp}>{tm(frames[idx])}</span>}
      </div>
      {frames.length > 1 && (
        <div className={s.scrub}>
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
            value={idx}
            onChange={(e) => (setPlaying(false), show(+e.target.value))}
            aria-label="Frame"
          />
        </div>
      )}
      <div className={s.ramp} aria-label="NOAA strike density scale">
        {LT_CLASSES.map((k) => (
          <i
            key={k.v}
            style={{ background: `rgb(${k.rgb.join(",")})` }}
            title={`${k.v}`}
          />
        ))}
      </div>
      <p className={s.muted}>
        NOAA&apos;s scale, strikes per km² per minute ×1,000: {LT_CLASSES[0].v}{" "}
        (pale yellow) to {LT_CLASSES[LT_CLASSES.length - 1].v}+ (green). Last
        two hours, 15-minute frames.
      </p>
    </div>
  );
}

function Safety() {
  return (
    <section className={s.card}>
      <h3>When thunder roars, go indoors</h3>
      <ul className={s.tips}>
        <li>
          If you can hear thunder, you are close enough to be struck. Lightning
          reaches 10 miles from its storm.
        </li>
        <li>
          Go inside a building with plumbing and wiring, or a hard-topped car
          with the windows up. Picnic shelters, tents and dugouts are not safe.
        </li>
        <li>Wait 30 minutes after the last thunder before going back out.</li>
        <li>
          Indoors, stay off corded phones, away from windows and out of the
          shower during the storm.
        </li>
        <li>
          If someone is struck, call 911; they carry no charge and can be helped
          right away with CPR.
        </li>
      </ul>
      <p className={s.muted}>
        From the National Weather Service lightning safety program.
      </p>
    </section>
  );
}
