"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { GeoJSONSource, Map as MaplibreMap } from "maplibre-gl";
import { WeatherMap, type ReadyMap } from "@/features/map/WeatherMap";
import {
  SiteRadarLayer,
  type SiteProduct,
} from "@/features/replay/radar/SiteRadarLayer";
import { scanFor, type SiteScan } from "@/features/replay/radar/level2/scan";
import {
  nearestSites,
  type NearSite,
} from "@/features/replay/radar/level2/sites";
import {
  volumesAround,
  type VolumeRef,
} from "@/features/replay/radar/level2/volumes";
import { queueLoop } from "./actions";

type Entry = {
  id: string;
  day: string;
  name: string;
  region: string;
  strongest: string;
  auto: boolean;
};
type Torn = {
  name: string;
  ef: string;
  start: number;
  end: number;
  coords: number[][];
  state?: string;
};
type Ev = { T0: number; torn?: Torn[] };
type Pt = [number, number];

const EMPTY = { type: "FeatureCollection" as const, features: [] };
const MI = 0.621371;
const DIRS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const bearing = (a: Pt, b: Pt) => {
  const r = Math.PI / 180;
  const y = Math.sin((b[0] - a[0]) * r) * Math.cos(b[1] * r);
  const x =
    Math.cos(a[1] * r) * Math.sin(b[1] * r) -
    Math.sin(a[1] * r) * Math.cos(b[1] * r) * Math.cos((b[0] - a[0]) * r);
  return (Math.atan2(y, x) / r + 360) % 360;
};
const km = (a: Pt, b: Pt) => {
  const r = Math.PI / 180;
  const h =
    Math.sin(((b[1] - a[1]) * r) / 2) ** 2 +
    Math.cos(a[1] * r) *
      Math.cos(b[1] * r) *
      Math.sin(((b[0] - a[0]) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};
/** "2013-05-20T19:50" (UTC) from epoch seconds, and back. */
const utc = (s: number) => new Date(s * 1000).toISOString().slice(0, 16);
const local = (s: number) =>
  new Date(s * 1000).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });

/**
 * StormScope loops (Fix list #44 item 6, owner only): pick a tornado from the archive or any date,
 * time range and place; see the radars in range; watch that radar's reflectivity or
 * storm-relative velocity loop; pause and drop pins (2 = a box, 3 or more = a shape) for the
 * area; choose 1 to 24 scans. GitHub builds one 3D frame per scan inside the area.
 */
export function LoopBuilder() {
  const [src, setSrc] = useState<"archive" | "date">("archive");
  const [list, setList] = useState<Entry[] | null>(null);
  const [q, setQ] = useState("");
  const [ev, setEv] = useState<{ e: Entry; torn: Torn[]; T0: number } | null>(
    null,
  );
  // The request being shaped.
  const [center, setCenter] = useState<Pt | null>(null);
  const [from, setFrom] = useState<number | null>(null);
  const [to, setTo] = useState<number | null>(null);
  const [motion, setMotion] = useState<[number, number]>([0, 0]);
  const [name, setName] = useState("");
  const [radar, setRadar] = useState("");
  const [vols, setVols] = useState<VolumeRef[] | "loading" | "error">([]);
  const [product, setProduct] = useState<SiteProduct>("ref");
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [pins, setPins] = useState<Pt[]>([]);
  const [scans, setScans] = useState(12);
  const [keep, setKeep] = useState(true);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const map = useRef<MaplibreMap | null>(null);
  const layer = useRef<SiteRadarLayer | null>(null);
  const loaded = useRef(new Map<string, SiteScan>());
  const [ready, setReady] = useState(false);
  const [loadNote, setLoadNote] = useState("");
  // Date and place mode.
  const [day, setDay] = useState("");
  const [t1, setT1] = useState("");
  const [t2, setT2] = useState("");
  const [lat, setLat] = useState("");
  const [lon, setLon] = useState("");
  const [addr, setAddr] = useState("");
  const [hits, setHits] = useState<
    { name: string; lat: number; lon: number }[]
  >([]);

  useEffect(() => {
    fetch("/api/archive/list")
      .then((r) => (r.ok ? r.json() : []))
      .then((d: Entry[] | { entries?: Entry[] }) =>
        setList(Array.isArray(d) ? d : (d.entries ?? [])),
      )
      .catch(() => setList([]));
  }, []);

  const radars: NearSite[] = useMemo(
    () =>
      center
        ? nearestSites(center[1], center[0], 8).filter((s) => s.km <= 250)
        : [],
    [center],
  );

  // Pick a tornado from an archive day: place, time range, area and motion all follow it.
  const openEvent = async (e: Entry) => {
    setMsg("");
    const url = e.auto ? `/api/archive/auto/${e.id}` : `/archive/${e.id}.json`;
    const d = (await fetch(url)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)) as Ev | null;
    const torn = (d?.torn ?? [])
      .filter((t) => t.coords?.length)
      .sort((a, b) => efRank(b.ef) - efRank(a.ef));
    setEv(d ? { e, torn, T0: d.T0 } : null);
    if (!torn.length)
      setMsg("This day has no mapped tornado tracks to aim at.");
  };
  const chooseTorn = (t: Torn, T0: number) => {
    const xs = t.coords.map((c) => c[0]);
    const ys = t.coords.map((c) => c[1]);
    const c: Pt = [
      (Math.min(...xs) + Math.max(...xs)) / 2,
      (Math.min(...ys) + Math.max(...ys)) / 2,
    ];
    setCenter(c);
    setFrom(T0 + t.start - 600);
    setTo(T0 + t.end + 600);
    // A box around the whole path, with room for the storm around it.
    const pad = 0.12;
    setPins([
      [Math.min(...xs) - pad, Math.max(...ys) + pad],
      [Math.max(...xs) + pad, Math.min(...ys) - pad],
    ]);
    const a = t.coords[0] as Pt;
    const b = t.coords[t.coords.length - 1] as Pt;
    const secs = Math.max(60, t.end - t.start);
    const dist = km(a, b) * 1000;
    const br = (bearing(a, b) * Math.PI) / 180;
    setMotion([(dist / secs) * Math.sin(br), (dist / secs) * Math.cos(br)]);
    setName(`${t.ef} ${t.name}`.slice(0, 80));
    setRadar("");
  };
  const useDate = () => {
    const la = Number(lat);
    const lo = Number(lon);
    if (!day || !t1 || !t2 || !Number.isFinite(la) || !Number.isFinite(lo)) {
      setMsg("Fill in the date, both times and the place.");
      return;
    }
    // Times are typed in Central time.
    const toEpoch = (t: string) => {
      const guess = Date.parse(`${day}T${t}:00Z`);
      const off = new Date(guess)
        .toLocaleString("en-US", {
          timeZone: "America/Chicago",
          timeZoneName: "shortOffset",
        })
        .match(/GMT([+-]\d+)/);
      return Math.round(guess / 1000 - Number(off?.[1] ?? -6) * 3600);
    };
    const a = toEpoch(t1);
    let b = toEpoch(t2);
    if (b <= a) b += 86400;
    if (b - a > 6 * 3600) {
      setMsg("Keep the range to 6 hours or less.");
      return;
    }
    setMsg("");
    setCenter([lo, la]);
    setFrom(a);
    setTo(b);
    setMotion([0, 0]);
    setPins([]);
    setName(name || `Scan near ${la.toFixed(2)}, ${lo.toFixed(2)}`);
    setRadar("");
  };
  useEffect(() => {
    if (!addr.trim() || addr.length < 3) return;
    const t = setTimeout(() => {
      fetch(`/api/geo/search?q=${encodeURIComponent(addr)}`)
        .then((r) => (r.ok ? r.json() : { places: [] }))
        .then((d: { places: { name: string; lat: number; lon: number }[] }) =>
          setHits(d.places.slice(0, 5)),
        )
        .catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [addr]);

  const site = radar || radars[0]?.id || "";
  // Every scan from that radar in the range.
  useEffect(() => {
    if (!site || from == null || to == null) return;
    let live = true;
    queueMicrotask(() => live && setVols("loading"));
    const stops = [from];
    for (let t = from + 1800; t < to; t += 1800) stops.push(t);
    stops.push(to);
    Promise.all(stops.map((t) => volumesAround(site, t)))
      .then((lists) => {
        const seen = new Map<string, VolumeRef>();
        for (const v of lists.flat())
          if (v.time >= from - 120 && v.time <= to + 120) seen.set(v.key, v);
        const all = [...seen.values()].sort((a, b) => a.time - b.time);
        if (!live) return;
        setVols(all);
        setFrame(0);
        setScans((n) => Math.max(1, Math.min(n, 24, all.length || 1)));
        loaded.current.clear();
      })
      .catch(() => live && setVols("error"));
    return () => {
      live = false;
    };
  }, [site, from, to]);

  const list2 = Array.isArray(vols) ? vols : [];
  // The loop on the map shows up to 12 of them (enough to aim; the build uses your count).
  const shown = useMemo(() => {
    if (list2.length <= 12) return list2;
    return Array.from(
      { length: 12 },
      (_, i) => list2[Math.round((i * (list2.length - 1)) / 11)],
    );
  }, [list2]);

  // Draw the scan on the map.
  useEffect(() => {
    const l = layer.current;
    const v = shown[frame];
    if (!ready || !l || !v) return;
    let live = true;
    const hit = loaded.current.get(v.key);
    const put = (s: SiteScan) => {
      if (!live) return;
      l.setProduct(product);
      l.setMotion(motion[0], motion[1]);
      l.setScan(s);
      map.current?.triggerRepaint();
    };
    if (hit) put(hit);
    else {
      queueMicrotask(
        () =>
          live && setLoadNote(`Loading scan ${frame + 1} of ${shown.length}…`),
      );
      scanFor(v.site, v.time)
        .then((s) => {
          loaded.current.set(v.key, s);
          setLoadNote("");
          put(s);
        })
        .catch(
          () =>
            live &&
            setLoadNote("That scan couldn't be read; skip to the next."),
        );
    }
    return () => {
      live = false;
    };
  }, [ready, shown, frame, product, motion]);

  useEffect(() => {
    if (!playing || shown.length < 2) return;
    const t = setInterval(() => setFrame((f) => (f + 1) % shown.length), 900);
    return () => clearInterval(t);
  }, [playing, shown.length]);

  // Center on the place, and draw the area.
  useEffect(() => {
    if (ready && center)
      map.current?.flyTo({ center: center, zoom: 8.2, duration: 600 });
  }, [ready, center]);
  const box = useMemo(() => {
    if (pins.length < 2) return null;
    const ring: Pt[] =
      pins.length === 2
        ? [pins[0], [pins[1][0], pins[0][1]], pins[1], [pins[0][0], pins[1][1]]]
        : pins;
    return ring;
  }, [pins]);
  useEffect(() => {
    const m = map.current;
    if (!ready || !m) return;
    const src = m.getSource("area") as GeoJSONSource | undefined;
    src?.setData({
      type: "FeatureCollection",
      features: [
        ...(box
          ? [
              {
                type: "Feature" as const,
                properties: {},
                geometry: {
                  type: "Polygon" as const,
                  coordinates: [[...box, box[0]]],
                },
              },
            ]
          : []),
        ...pins.map((p) => ({
          type: "Feature" as const,
          properties: { pin: 1 },
          geometry: { type: "Point" as const, coordinates: p },
        })),
      ],
    });
  }, [ready, box, pins]);

  const onReady = ({ map: any }: ReadyMap) => {
    const m = any as unknown as MaplibreMap;
    map.current = m;
    layer.current = new SiteRadarLayer();
    try {
      m.addLayer(layer.current);
    } catch {
      /* style settling */
    }
    m.addSource("area", { type: "geojson", data: EMPTY });
    m.addLayer({
      id: "area-fill",
      type: "fill",
      source: "area",
      filter: ["==", "$type", "Polygon"],
      paint: { "fill-color": "#ffe08a", "fill-opacity": 0.12 },
    });
    m.addLayer({
      id: "area-line",
      type: "line",
      source: "area",
      filter: ["==", "$type", "Polygon"],
      paint: {
        "line-color": "#ffe08a",
        "line-width": 2,
        "line-dasharray": [2, 1],
      },
    });
    m.addLayer({
      id: "area-pins",
      type: "circle",
      source: "area",
      filter: ["==", "$type", "Point"],
      paint: {
        "circle-radius": 6,
        "circle-color": "#ffe08a",
        "circle-stroke-color": "#0b0c14",
        "circle-stroke-width": 2,
      },
    });
    m.on("click", (e) => {
      setPlaying(false);
      setPins((p) =>
        p.length >= 12 ? p : [...p, [e.lngLat.lng, e.lngLat.lat]],
      );
    });
    setReady(true);
  };

  // What the request will be.
  const area = box;
  const areaKm = area
    ? Math.max(
        km(area[0], [area[2]?.[0] ?? area[1][0], area[0][1]]),
        km(area[0], [area[0][0], area[2]?.[1] ?? area[1][1]]),
        ...area.map((p) => km(p, area[0])),
      )
    : 48;
  const sizeKm = Math.round(Math.max(20, Math.min(150, areaKm * 1.05)));
  const mid: Pt | null = area
    ? [
        (Math.min(...area.map((p) => p[0])) +
          Math.max(...area.map((p) => p[0]))) /
          2,
        (Math.min(...area.map((p) => p[1])) +
          Math.max(...area.map((p) => p[1]))) /
          2,
      ]
    : center;
  const avail = list2.length;

  const send = async () => {
    if (!site || from == null || to == null || !mid) return;
    setBusy(true);
    setMsg("");
    const r = await queueLoop({
      radar: site,
      at: utc(from),
      until: utc(to),
      scans: Math.max(1, Math.min(scans, 24, avail || 24)),
      lat: mid[1],
      lon: mid[0],
      km: sizeKm,
      area: area ?? null,
      name: name || `${site} loop`,
      keep,
    });
    setBusy(false);
    setMsg(r?.error ?? r?.ok ?? "");
  };

  const filtered = (list ?? [])
    .filter(
      (x) =>
        !q ||
        `${x.name} ${x.region} ${x.day}`
          .toLowerCase()
          .includes(q.toLowerCase()),
    )
    .slice(0, 40);
  const chip =
    "min-h-9 rounded-full border border-line px-3 text-xs font-semibold aria-pressed:border-[var(--lit-line)] aria-pressed:bg-[var(--lit)] aria-pressed:text-accent";
  const input =
    "min-h-10 w-full min-w-0 rounded-xl border border-line bg-surface px-3 text-sm";

  return (
    <section className="panel grid gap-4 p-4">
      <header className="grid gap-1">
        <h2 className="text-lg font-semibold text-accent">Build a 3D loop</h2>
        <p className="text-sm text-muted">
          Aim at a tornado from the archive or any date and place, watch the
          radar loop, pause and tap pins on the map for the area (two pins make
          a box, three or more a shape), then pick how many scans.
        </p>
      </header>

      <div
        className="flex flex-wrap gap-2"
        role="group"
        aria-label="Start from"
      >
        <button
          type="button"
          className={chip}
          aria-pressed={src === "archive"}
          onClick={() => setSrc("archive")}
        >
          Tornado archive
        </button>
        <button
          type="button"
          className={chip}
          aria-pressed={src === "date"}
          onClick={() => setSrc("date")}
        >
          Date &amp; place
        </button>
      </div>

      {src === "archive" ? (
        <div className="grid gap-2">
          <input
            className={input}
            placeholder="Find a day (town, state, year)"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Find an archive day"
          />
          {!list && <p className="text-xs text-muted">Loading the archive…</p>}
          <div className="grid max-h-56 gap-1 overflow-y-auto rounded-xl border border-line p-1">
            {filtered.map((x) => (
              <button
                key={x.id}
                type="button"
                onClick={() => openEvent(x)}
                aria-pressed={ev?.e.id === x.id}
                className="rounded-lg px-3 py-2 text-left text-sm aria-pressed:bg-[var(--lit)]"
              >
                <b>{x.name}</b>{" "}
                <span className="text-xs text-muted">
                  · {x.day} · {x.region} · {x.strongest}
                </span>
              </button>
            ))}
          </div>
          {ev && ev.torn.length > 0 && (
            <div className="grid gap-1">
              <small className="text-xs text-muted">
                Tornadoes that day (strongest first)
              </small>
              <div className="flex flex-wrap gap-1.5">
                {ev.torn.slice(0, 24).map((t, i) => (
                  <button
                    key={i}
                    type="button"
                    className={chip}
                    aria-pressed={name === `${t.ef} ${t.name}`.slice(0, 80)}
                    onClick={() => chooseTorn(t, ev.T0)}
                  >
                    {t.ef} {t.name} ·{" "}
                    {
                      local(ev.T0 + t.start)
                        .split(", ")
                        .slice(-1)[0]
                    }
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="grid gap-1 text-xs text-muted">
            Date
            <input
              type="date"
              className={input}
              value={day}
              onChange={(e) => setDay(e.target.value)}
              min="1991-06-01"
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="grid gap-1 text-xs text-muted">
              From (CT)
              <input
                type="time"
                className={input}
                value={t1}
                onChange={(e) => setT1(e.target.value)}
              />
            </label>
            <label className="grid gap-1 text-xs text-muted">
              To (CT)
              <input
                type="time"
                className={input}
                value={t2}
                onChange={(e) => setT2(e.target.value)}
              />
            </label>
          </div>
          <label className="grid gap-1 text-xs text-muted sm:col-span-2">
            Address or town
            <input
              className={input}
              value={addr}
              onChange={(e) => setAddr(e.target.value)}
              placeholder="Moore, OK"
            />
          </label>
          {hits.length > 0 && (
            <div className="flex flex-wrap gap-1.5 sm:col-span-2">
              {hits.map((h) => (
                <button
                  key={`${h.lat},${h.lon}`}
                  type="button"
                  className={chip}
                  onClick={() => {
                    setLat(h.lat.toFixed(4));
                    setLon(h.lon.toFixed(4));
                    setAddr(h.name);
                    setHits([]);
                  }}
                >
                  {h.name}
                </button>
              ))}
            </div>
          )}
          <label className="grid gap-1 text-xs text-muted">
            Latitude
            <input
              inputMode="decimal"
              className={input}
              value={lat}
              onChange={(e) => setLat(e.target.value)}
              placeholder="35.33"
            />
          </label>
          <label className="grid gap-1 text-xs text-muted">
            Longitude
            <input
              inputMode="decimal"
              className={input}
              value={lon}
              onChange={(e) => setLon(e.target.value)}
              placeholder="-97.49"
            />
          </label>
          <button
            type="button"
            className={`${chip} sm:col-span-2`}
            onClick={useDate}
          >
            Find radars and scans
          </button>
        </div>
      )}

      {center && (
        <div className="grid gap-2">
          <small className="text-xs text-muted">Radars in range</small>
          <div className="flex flex-wrap gap-1.5">
            {radars.map((r) => {
              const dir =
                DIRS[Math.round(bearing(center, [r.lon, r.lat]) / 45) % 8];
              return (
                <button
                  key={r.id}
                  type="button"
                  className={chip}
                  aria-pressed={site === r.id}
                  onClick={() => setRadar(r.id)}
                >
                  {r.id} · {Math.round(r.km * MI)} mi {dir}
                </button>
              );
            })}
            {!radars.length && (
              <span className="text-xs text-muted">
                No radar within 150 miles.
              </span>
            )}
          </div>
          <p className="text-xs text-muted">
            {vols === "loading"
              ? "Counting scans…"
              : vols === "error"
                ? "NOAA's archive didn't answer. Try again."
                : from != null && to != null
                  ? `${avail} scan${avail === 1 ? "" : "s"} from ${site} between ${local(from)} and ${local(to)}.`
                  : ""}
          </p>
        </div>
      )}

      <div className="grid gap-2">
        <div className="relative">
          <WeatherMap
            center={[-97.5, 37.5]}
            zoom={4}
            prefer="maplibre"
            label="Radar loop: tap to drop pins for the area"
            className="h-[min(56vh,28rem)] min-h-72"
            onReady={onReady}
          />
          {loadNote && (
            <span className="absolute left-2 top-2 rounded-full bg-[var(--bg)] px-3 py-1 text-xs text-muted">
              {loadNote}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={chip}
            onClick={() => setPlaying(!playing)}
            disabled={shown.length < 2}
          >
            {playing ? "Pause" : "Play"}
          </button>
          {(["ref", "vel", "srv"] as const).map((p) => (
            <button
              key={p}
              type="button"
              className={chip}
              aria-pressed={product === p}
              onClick={() => setProduct(p)}
            >
              {p === "ref"
                ? "Reflectivity"
                : p === "vel"
                  ? "Velocity"
                  : "Storm-relative"}
            </button>
          ))}
          <button
            type="button"
            className={chip}
            onClick={() => setPins([])}
            disabled={!pins.length}
          >
            Clear pins
          </button>
          <button
            type="button"
            className={chip}
            onClick={() => setPins((p) => p.slice(0, -1))}
            disabled={!pins.length}
          >
            Undo pin
          </button>
        </div>
        {shown.length > 1 && (
          <input
            type="range"
            min={0}
            max={shown.length - 1}
            value={frame}
            onChange={(e) => {
              setPlaying(false);
              setFrame(Number(e.target.value));
            }}
            aria-label="Scan on the map"
          />
        )}
        {shown[frame] && (
          <p className="text-xs text-muted">
            Showing {local(shown[frame].time)} ·{" "}
            {pins.length < 2
              ? "tap the map to drop pins for the area"
              : `area about ${Math.round(sizeKm * MI)} miles across`}
          </p>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-xs text-muted">
          Scans to build:{" "}
          <b className="text-sm text-text">
            {Math.min(scans, Math.max(1, avail || 24))}
          </b>
          <input
            type="range"
            min={1}
            max={Math.max(1, Math.min(24, avail || 24))}
            value={Math.min(scans, Math.max(1, avail || 24))}
            onChange={(e) => setScans(Number(e.target.value))}
          />
          <span>
            About {Math.round(Math.min(scans, avail || 24) * 1.2)} MB saved ·{" "}
            {Math.ceil(Math.min(scans, avail || 24) * 0.75)} to{" "}
            {Math.ceil(Math.min(scans, avail || 24) * 1.5)} minutes to build
          </span>
        </label>
        <label className="grid gap-1 text-xs text-muted">
          Name
          <input
            className={input}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={80}
          />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={keep}
            onChange={(e) => setKeep(e.target.checked)}
          />{" "}
          Keep it in StormScope&apos;s History
        </label>
        <button
          type="button"
          onClick={send}
          disabled={busy || !site || from == null || !mid || avail === 0}
          className="min-h-11 rounded-full border border-[var(--lit-line)] bg-[var(--lit)] px-5 text-sm font-bold text-accent disabled:opacity-50"
        >
          {busy ? "Queuing…" : "Build the 3D loop"}
        </button>
      </div>
      {msg && (
        <p className="text-sm text-muted" role="status">
          {msg}
        </p>
      )}
    </section>
  );
}

function efRank(ef: string) {
  const n = Number(ef.replace(/\D/g, ""));
  return Number.isFinite(n) && /\d/.test(ef) ? n : -1;
}
