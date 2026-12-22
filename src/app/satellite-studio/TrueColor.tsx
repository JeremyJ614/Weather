"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  LocateFixed,
  Search,
  SplitSquareHorizontal,
} from "lucide-react";
import { WeatherMap, type ReadyMap } from "@/features/map/WeatherMap";
import {
  EARLIEST_DAY,
  TRUE_COLOR_MAX_ZOOM,
  TRUE_COLOR_SATS,
  TRUE_PRESETS,
  addDays,
  bestFor,
  covers,
  isDay,
  todayUtc,
  trueColorTiles,
  yearsBack,
  type TrueColorSat,
  type TruePreset,
} from "@/lib/sat/trueColor";
import { LocationSheet } from "@/features/location/LazyLocationSheet";
import { usePlaces } from "@/features/location/usePlaces";
import s from "./TrueColor.module.css";

type Cam = { center: [number, number]; zoom: number };
type Place = { name: string; st: string; lat: number; lon: number };
/** The little of the map library this page touches. */
type M = {
  addSource: (id: string, src: object) => void;
  addLayer: (layer: object, before?: string) => void;
  getLayer: (id: string) => unknown;
  removeLayer: (id: string) => void;
  removeSource: (id: string) => void;
  getSource: (id: string) => unknown;
  getStyle: () => { layers?: { id: string; type: string }[] };
  getCenter: () => { lng: number; lat: number };
  getZoom: () => number;
  jumpTo: (o: object) => void;
  flyTo: (o: object) => void;
  on: (ev: string, fn: () => void) => void;
  off: (ev: string, fn: () => void) => void;
};

const START: Cam = { center: [-91, 36.5], zoom: 4 };
const LAYER = "true-color";

const nice = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });

/** Put one day's picture on a map, under the place names. */
function paintDay(m: M, sat: TrueColorSat, day: string) {
  try {
    if (m.getLayer(LAYER)) m.removeLayer(LAYER);
    if (m.getSource(LAYER)) m.removeSource(LAYER);
    m.addSource(LAYER, {
      type: "raster",
      tiles: [trueColorTiles(sat, day)],
      tileSize: 256,
      maxzoom: TRUE_COLOR_MAX_ZOOM,
      attribution: "NASA GIBS · NASA EOSDIS · NOAA JPSS",
    });
    const label = m.getStyle().layers?.find((l) => l.type === "symbol")?.id;
    m.addLayer(
      {
        id: LAYER,
        type: "raster",
        source: LAYER,
        paint: { "raster-fade-duration": 250, "raster-resampling": "linear" },
      },
      label,
    );
  } catch {
    /* the map is going away or a style is settling; the next day change draws again */
  }
}

/** Whether a day has any picture yet: the whole world as one small tile, which is blank until a pass lands. */
async function hasPicture(sat: TrueColorSat, day: string, signal: AbortSignal) {
  try {
    const url = trueColorTiles(sat, day)
      .replace("{z}", "2")
      .replace("{y}", "1")
      .replace("{x}", "1");
    const r = await fetch(url, { signal });
    if (!r.ok) return false;
    return (await r.blob()).size > 4000;
  } catch (e) {
    // A probe that could not run says nothing; do not claim the picture is missing.
    return (e as Error).name === "AbortError" ? null : true;
  }
}

export function TrueColor() {
  const { active } = usePlaces();
  const today = todayUtc();
  const [after, setAfter] = useState(() => addDays(today, -1));
  const [before, setBefore] = useState(() => addDays(today, -8));
  const [compare, setCompare] = useState(false);
  const [choice, setChoice] = useState<"auto" | TrueColorSat["id"]>("auto");
  const [readyA, setReadyA] = useState(false);
  const [readyB, setReadyB] = useState(false);
  const [missing, setMissing] = useState<{ a: boolean; b: boolean }>({
    a: false,
    b: false,
  });
  const [cam, setCam] = useState<Cam>(START);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Place[]>([]);
  const [sheet, setSheet] = useState(false);
  const [preset, setPreset] = useState<string | null>(null);

  const mapA = useRef<M | null>(null);
  const mapB = useRef<M | null>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const gripRef = useRef<HTMLDivElement>(null);
  const split = useRef(0.5);
  const lock = useRef(false);

  const satFor = useCallback(
    (day: string): TrueColorSat => {
      const picked = TRUE_COLOR_SATS.find((x) => x.id === choice);
      return picked && covers(picked, day, today)
        ? picked
        : bestFor(day, today);
    },
    [choice, today],
  );
  // Single view shows `after` on the one map; compare shows `before` under it.
  const dayA = compare ? before : after;
  const satA = satFor(dayA);
  const satB = satFor(after);

  const place = useCallback((r: number) => {
    split.current = Math.min(0.98, Math.max(0.02, r));
    const pct = `${split.current * 100}%`;
    if (topRef.current) topRef.current.style.clipPath = `inset(0 0 0 ${pct})`;
    if (gripRef.current) {
      gripRef.current.style.left = pct;
      gripRef.current.setAttribute(
        "aria-valuenow",
        String(Math.round(split.current * 100)),
      );
    }
  }, []);

  // Pictures follow the day and the satellite.
  useEffect(() => {
    const m = mapA.current;
    if (readyA && m) paintDay(m, satA, dayA);
  }, [readyA, satA, dayA]);
  useEffect(() => {
    const m = mapB.current;
    if (compare && readyB && m) paintDay(m, satB, after);
  }, [compare, readyB, satB, after]);

  // Is there a picture yet? Today's passes land through the day.
  useEffect(() => {
    const ctl = new AbortController();
    void Promise.all([
      hasPicture(satA, dayA, ctl.signal),
      compare ? hasPicture(satB, after, ctl.signal) : Promise.resolve(true),
    ]).then(([a, b]) => {
      if (ctl.signal.aborted) return;
      setMissing({ a: a === false, b: b === false });
    });
    return () => ctl.abort();
  }, [satA, dayA, satB, after, compare]);

  // The two maps are one view: move either and the other follows.
  useEffect(() => {
    const a = mapA.current;
    const b = mapB.current;
    if (!compare || !readyA || !readyB || !a || !b) return;
    const follow = (from: M, to: M) => () => {
      if (lock.current) return;
      lock.current = true;
      to.jumpTo({ center: from.getCenter(), zoom: from.getZoom() });
      lock.current = false;
    };
    const ab = follow(a, b);
    const ba = follow(b, a);
    b.jumpTo({ center: a.getCenter(), zoom: a.getZoom() });
    a.on("move", ab);
    b.on("move", ba);
    return () => {
      try {
        a.off("move", ab);
        b.off("move", ba);
      } catch {
        /* a map already removed */
      }
    };
  }, [compare, readyA, readyB]);

  // Where the map is looking, for the readout and to start the second map in the same place.
  useEffect(() => {
    const m = mapA.current;
    if (!readyA || !m) return;
    const on = () => {
      const c = m.getCenter();
      setCam({ center: [c.lng, c.lat], zoom: m.getZoom() });
    };
    m.on("moveend", on);
    on();
    return () => {
      try {
        m.off("moveend", on);
      } catch {
        /* map already removed */
      }
    };
  }, [readyA]);

  useEffect(() => {
    if (compare) place(split.current);
  }, [compare, readyB, place]);

  const goTo = (lon: number, lat: number, zoom: number) => {
    for (const m of [mapA.current, mapB.current])
      m?.flyTo({ center: [lon, lat], zoom, essential: false });
  };

  // US place search through the site's own index.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    const ctl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/geo/search?q=${encodeURIComponent(q)}`, {
        signal: ctl.signal,
      })
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((d: { places?: Place[] }) =>
          setHits((d.places ?? []).slice(0, 6)),
        )
        .catch(() => undefined);
    }, 220);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [query]);

  const shownHits = query.trim().length < 2 ? [] : hits;

  // "My place" is the site's one saved place; with none saved the shared sheet sets it.
  const locate = () => {
    if (active) goTo(active.lon, active.lat, 9);
    else setSheet(true);
  };

  const setDay = (which: "after" | "before", v: string) => {
    if (!isDay(v)) return;
    const clamped = v < EARLIEST_DAY ? EARLIEST_DAY : v > today ? today : v;
    (which === "after" ? setAfter : setBefore)(clamped);
    setPreset(null);
  };

  const openPreset = (p: TruePreset) => {
    setPreset(p.id);
    setBefore(p.before);
    setAfter(p.after);
    setCompare(true);
    setChoice("auto");
    place(0.5);
    // The maps may not both exist yet; the camera is also kept for the second one.
    setCam({ center: p.center, zoom: p.zoom });
    goTo(p.center[0], p.center[1], p.zoom);
  };

  const onReadyA = ({ map }: ReadyMap) => {
    mapA.current = map as unknown as M;
    setReadyA(true);
  };
  const onReadyB = ({ map }: ReadyMap) => {
    mapB.current = map as unknown as M;
    setReadyB(true);
  };

  // Drag the divider; arrows move it too.
  const drag = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.parentElement!.getBoundingClientRect();
    e.currentTarget.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) =>
      place((ev.clientX - box.left) / box.width);
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  const key = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 0.1 : 0.03;
    if (e.key === "ArrowLeft") place(split.current - step);
    else if (e.key === "ArrowRight") place(split.current + step);
    else if (e.key === "Home") place(0.02);
    else if (e.key === "End") place(0.98);
    else return;
    e.preventDefault();
  };

  const stamp = (sat: TrueColorSat, day: string, gone: boolean) => (
    <>
      <b>{nice(day)}</b>
      <span>{gone ? "No picture yet" : sat.label}</span>
    </>
  );

  const quick: { label: string; day: string }[] = [
    { label: "Yesterday", day: addDays(today, -1) },
    { label: "A week ago", day: addDays(today, -7) },
    { label: "A month ago", day: addDays(today, -30) },
    { label: "A year ago", day: yearsBack(today, 1) },
    { label: "Ten years ago", day: yearsBack(today, 10) },
  ];

  return (
    <div className="grid gap-4">
      <p className={s.lede}>
        Real satellite photographs of any day since the year 2000, as sharp as
        the satellite sees (about 250 meters a pixel). Pan to anywhere on Earth,
        pick a day, then split the screen to compare two.
      </p>

      <div className={s.presets} role="group" aria-label="Famous days">
        {TRUE_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={preset === p.id}
            onClick={() => openPreset(p)}
          >
            <b>{p.label}</b>
            <span>{p.what}</span>
          </button>
        ))}
      </div>

      <div className={s.stage}>
        <WeatherMap
          center={START.center}
          zoom={START.zoom}
          label={`True color from space, ${nice(dayA)}`}
          className={s.map}
          style="vip-gold"
          prefer="maplibre"
          actions={!compare}
          file={`sswx-true-color-${after}`}
          when={satA.label}
          onReady={onReadyA}
        />
        {compare && (
          <>
            <div ref={topRef} className={s.top}>
              <WeatherMap
                center={cam.center}
                zoom={cam.zoom}
                label={`True color from space, ${nice(after)}`}
                className={s.map}
                style="vip-gold"
                prefer="maplibre"
                actions={false}
                onReady={onReadyB}
              />
            </div>
            <div
              ref={gripRef}
              className={s.grip}
              role="slider"
              tabIndex={0}
              aria-label="Divider between the two days"
              aria-orientation="horizontal"
              aria-valuemin={2}
              aria-valuemax={98}
              aria-valuenow={50}
              aria-valuetext={`${nice(before)} on the left, ${nice(after)} on the right`}
              onPointerDown={drag}
              onKeyDown={key}
            >
              <span aria-hidden>
                <ChevronLeft />
                <ChevronRight />
              </span>
            </div>
            <p className={`${s.stamp} ${s.left}`}>
              {stamp(satA, before, missing.a)}
            </p>
            <p className={`${s.stamp} ${s.right}`}>
              {stamp(satB, after, missing.b)}
            </p>
          </>
        )}
        {!compare && (
          <p className={`${s.stamp} ${s.left}`}>
            {stamp(satA, dayA, missing.a)}
          </p>
        )}
      </div>

      <p className={s.read} aria-live="polite">
        {cam.center[1].toFixed(2)}°, {cam.center[0].toFixed(2)}° · zoom{" "}
        {cam.zoom.toFixed(1)}
        {cam.zoom > TRUE_COLOR_MAX_ZOOM + 0.2 &&
          " · past the satellite's own sharpness, so pixels are enlarged"}
      </p>

      <div className={s.row}>
        <div className={s.search}>
          <Search aria-hidden />
          <input
            type="search"
            inputMode="search"
            placeholder="Find a US place"
            aria-label="Find a US place"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {shownHits.length > 0 && (
            <ul className={s.hits}>
              {shownHits.map((h) => (
                <li key={`${h.name}${h.st}${h.lat}`}>
                  <button
                    type="button"
                    onClick={() => {
                      goTo(h.lon, h.lat, 9);
                      setQuery("");
                      setHits([]);
                    }}
                  >
                    {h.name}, {h.st}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <button type="button" className={s.locate} onClick={locate}>
          <LocateFixed aria-hidden /> {active ? "My place" : "Set my place"}
        </button>
      </div>
      <LocationSheet open={sheet} onClose={() => setSheet(false)} />

      <fieldset className={s.dates}>
        <legend>{compare ? "Two days" : "Day"}</legend>
        {compare && (
          <DayPicker
            label="Left"
            value={before}
            today={today}
            onChange={(v) => setDay("before", v)}
          />
        )}
        <DayPicker
          label={compare ? "Right" : "Date"}
          value={after}
          today={today}
          onChange={(v) => setDay("after", v)}
        />
        <button
          type="button"
          className={`${s.split} ${compare ? s.on : ""}`}
          aria-pressed={compare}
          onClick={() => {
            setCompare((c) => !c);
            setPreset(null);
            if (!compare) place(0.5);
          }}
        >
          <SplitSquareHorizontal aria-hidden /> Before and after
        </button>
      </fieldset>

      <div className={s.chips} role="group" aria-label="Jump to a day">
        {quick.map((q) => (
          <button
            key={q.label}
            type="button"
            aria-pressed={after === q.day}
            onClick={() => setDay("after", q.day)}
          >
            {q.label}
          </button>
        ))}
        {compare && (
          <button
            type="button"
            onClick={() => setDay("before", yearsBack(after, 1))}
          >
            Left: same day last year
          </button>
        )}
      </div>

      <div className={s.chips} role="group" aria-label="Satellite">
        <button
          type="button"
          aria-pressed={choice === "auto"}
          onClick={() => setChoice("auto")}
        >
          Sharpest for the day
        </button>
        {TRUE_COLOR_SATS.map((x) => (
          <button
            key={x.id}
            type="button"
            aria-pressed={choice === x.id}
            disabled={!covers(x, after, today)}
            title={x.note}
            onClick={() => setChoice(x.id)}
          >
            {x.label}
          </button>
        ))}
      </div>

      <p className={s.muted}>
        Each day is a mosaic of that day&apos;s passes by polar orbiting
        satellites, which cross a place once or twice a day around midday, so it
        is a snapshot, not a live view. Clouds are real clouds, and today fills
        in as passes arrive (most of it by the evening, UTC). Imagery: NASA
        GIBS, from NASA and NOAA satellites.
      </p>
    </div>
  );
}

function DayPicker({
  label,
  value,
  today,
  onChange,
}: {
  label: string;
  value: string;
  today: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className={s.day}>
      <span>{label}</span>
      <button
        type="button"
        aria-label={`${label}: the day before`}
        disabled={value <= EARLIEST_DAY}
        onClick={() => onChange(addDays(value, -1))}
      >
        <ChevronLeft aria-hidden />
      </button>
      <input
        type="date"
        aria-label={`${label} date`}
        min={EARLIEST_DAY}
        max={today}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <button
        type="button"
        aria-label={`${label}: the day after`}
        disabled={value >= today}
        onClick={() => onChange(addDays(value, 1))}
      >
        <ChevronRight aria-hidden />
      </button>
    </div>
  );
}
