"use client";

import { everyMs } from "@/lib/motion/clock";
import { useEffect, useRef, useState } from "react";
import type { Map as MaplibreMap, GeoJSONSource } from "maplibre-gl";
import { Pause, Play, Zap } from "lucide-react";
import { WeatherMap, type ReadyMap } from "@/features/map/WeatherMap";
import { pick, type Colors } from "@/lib/colors/pick";
import { FRONT_KEY, sysDef } from "@/lib/systems/style";
import type { StormSystem, SystemsData, SysPt } from "@/lib/systems/data";
import s from "./Systems.module.css";

type Data = Omit<SystemsData, "registry" | "next">;

/** A system's position at step t (between model steps, interpolated). */
function at(track: SysPt[], t: number) {
  const k = track.findIndex((p) => p[0] >= t);
  if (k < 0) return null;
  const b = track[k]!;
  if (b[0] === t || k === 0) return b[0] === t ? b : null;
  const a = track[k - 1]!;
  const f = (t - a[0]) / (b[0] - a[0]);
  return [
    t,
    a[1] + (b[1] - a[1]) * f,
    a[2] + (b[2] - a[2]) * f,
    a[3] + (b[3] - a[3]) * f,
  ] as SysPt;
}

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-US", {
    weekday: "short",
    hour: "numeric",
    timeZone: "America/New_York",
  });

/**
 * W6F: a readable map. Keeps the strongest high or low in each 11° box (deepest low, highest
 * high) and drops any center sitting on a named system's own marker.
 */
function thin<
  T extends { kind: "H" | "L"; lon: number; lat: number; mb: number },
>(list: T[], named: { lon: number; lat: number }[]) {
  const best = new Map<string, T>();
  for (const x of list) {
    if (
      named.some(
        (n) => Math.abs(n.lon - x.lon) < 4 && Math.abs(n.lat - x.lat) < 3,
      )
    )
      continue;
    const k = `${x.kind}${Math.floor(x.lon / 11)}:${Math.floor(x.lat / 11)}`;
    const b = best.get(k);
    if (!b || (x.kind === "L" ? x.mb < b.mb : x.mb > b.mb)) best.set(k, x);
  }
  return [...best.values()];
}

/** The map's lines, in the key's order. */
const KEYS = [
  ["cold", "Cold front"],
  ["warm", "Warm front"],
  ["stnry", "Stationary"],
  ["trof", "Trough"],
  ["gfs", "GFS track"],
  ["ec", "ECMWF track"],
  ["bomb", "Bomb cyclone"],
] as const;

export function SystemsView({ colors }: { colors: Colors }) {
  const c = (k: string) => pick(colors, k, sysDef(k));
  const [d, setD] = useState<Data | "error" | null>(null);
  const [t, setT] = useState(0);
  const [play, setPlay] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const map = useRef<MaplibreMap | null>(null);
  const [ready, setReady] = useState(false);
  const marks = useRef(
    new Map<string, { el: HTMLElement; lon: number; lat: number }>(),
  );
  const overlay = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch("/api/storm-systems")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setD)
      .catch(() => setD("error"));
  }, []);
  const data = d && d !== "error" ? d : null;
  const steps = data?.times.length ?? 0;

  useEffect(() => {
    if (!play || !steps || !overlay.current) return;
    return everyMs(overlay.current, 650, () => setT((x) => (x + 1) % steps));
  }, [play, steps]);

  // Static layers: fronts and every track.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !data) return;
    const fronts: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features: data.fronts.map((f) => ({
        type: "Feature",
        properties: {
          color: c(FRONT_KEY[f.kind] ?? "systems:trof"),
          dash: f.kind === "TROF" ? 1 : 0,
        },
        geometry: { type: "LineString", coordinates: f.pts },
      })),
    };
    const tracks: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features: data.systems.flatMap((sy) => [
        {
          type: "Feature" as const,
          properties: {
            id: sy.id,
            model: "gfs",
            color: sy.bomb.ratio >= 1 ? c("systems:bomb") : c("systems:gfs"),
          },
          geometry: {
            type: "LineString" as const,
            coordinates: sy.gfs.map((p) => [p[2], p[1]]),
          },
        },
        ...(sy.ec
          ? [
              {
                type: "Feature" as const,
                properties: { id: sy.id, model: "ec", color: c("systems:ec") },
                geometry: {
                  type: "LineString" as const,
                  coordinates: sy.ec.map((p) => [p[2], p[1]]),
                },
              },
            ]
          : []),
      ]),
    };
    (m.getSource("fronts") as GeoJSONSource | undefined)?.setData(fronts);
    (m.getSource("tracks") as GeoJSONSource | undefined)?.setData(tracks);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, data]);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    m.setPaintProperty(
      "tracks-line",
      "line-opacity",
      sel ? ["case", ["==", ["get", "id"], sel], 1, 0.18] : 0.75,
    );
    m.setPaintProperty(
      "tracks-line",
      "line-width",
      sel ? ["case", ["==", ["get", "id"], sel], 4, 1.5] : 2.2,
    );
  }, [sel, ready]);

  const onReady = ({ map: any }: ReadyMap) => {
    const m = any as unknown as MaplibreMap;
    const empty = {
      type: "FeatureCollection",
      features: [],
    } as GeoJSON.FeatureCollection;
    m.addSource("fronts", { type: "geojson", data: empty });
    m.addSource("tracks", { type: "geojson", data: empty });
    m.addLayer({
      id: "fronts-glow",
      type: "line",
      source: "fronts",
      paint: {
        "line-color": ["get", "color"],
        "line-width": 8,
        "line-opacity": 0.18,
        "line-blur": 4,
      },
    });
    m.addLayer({
      id: "fronts-line",
      type: "line",
      source: "fronts",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": ["get", "color"], "line-width": 2.6 },
    });
    m.addLayer({
      id: "tracks-line",
      type: "line",
      source: "tracks",
      filter: ["==", ["get", "model"], "gfs"],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": ["get", "color"],
        "line-width": 2.2,
        "line-opacity": 0.75,
      },
    });
    m.addLayer({
      id: "tracks-ec",
      type: "line",
      source: "tracks",
      filter: ["==", ["get", "model"], "ec"],
      paint: {
        "line-color": ["get", "color"],
        "line-width": 1.6,
        "line-opacity": 0.7,
        "line-dasharray": [2, 2],
      },
    });
    const place = () => {
      for (const { el, lon, lat } of marks.current.values()) {
        const p = m.project([lon, lat]);
        el.style.transform = `translate(${p.x}px, ${p.y}px)`;
      }
    };
    m.on("move", place);
    m.on("resize", place);
    map.current = m;
    setReady(true);
  };

  // Markers: WPC's analyzed highs and lows at the start, then each named system at step t.
  const pins: {
    key: string;
    kind: "H" | "L" | "S";
    lon: number;
    lat: number;
    text: string;
    bomb?: boolean;
    id?: string;
  }[] = [];
  if (data) {
    if (t === 0)
      thin(
        data.centers.filter((x) => x.lon > -170 && x.lon < -40),
        data.systems.flatMap((sy) => {
          const p = at(sy.gfs, 0);
          return p ? [{ lon: p[2], lat: p[1] }] : [];
        }),
      ).forEach((x, i) =>
        pins.push({
          key: `c${i}`,
          kind: x.kind,
          lon: x.lon,
          lat: x.lat,
          text: String(x.mb),
        }),
      );
    for (const sy of data.systems) {
      const p = at(sy.gfs, t);
      if (p)
        pins.push({
          key: sy.id,
          id: sy.id,
          kind: "S",
          lon: p[2],
          lat: p[1],
          text: `${sy.name} ${Math.round(p[3])}`,
          bomb:
            sy.bomb.ratio >= 1 &&
            sy.bomb.at >= 0 &&
            p[0] >= sy.gfs[sy.bomb.at]![0] - 4,
        });
    }
  }
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    for (const { el, lon, lat } of marks.current.values()) {
      const p = m.project([lon, lat]);
      el.style.transform = `translate(${p.x}px, ${p.y}px)`;
    }
  });

  const focus = (sy: StormSystem) => {
    setSel(sel === sy.id ? null : sy.id);
    const m = map.current;
    if (!m) return;
    const xs = sy.gfs.map((p) => p[2]);
    const ys = sy.gfs.map((p) => p[1]);
    m.fitBounds(
      [
        [Math.min(...xs) - 4, Math.min(...ys) - 3],
        [Math.max(...xs) + 4, Math.max(...ys) + 3],
      ],
      { padding: 30, duration: 900 },
    );
  };

  return (
    <div className="grid gap-4">
      <div className={s.mapWrap}>
        <WeatherMap
          center={[-98, 42]}
          zoom={2.4}
          label="Storm systems map"
          className="h-[58dvh] min-h-80"
          onReady={onReady}
          file="sswx-storm-systems"
          when={data ? when(data.times[t]!) : undefined}
          legend={{ items: KEYS.map(([k, l]) => [l, c(`systems:${k}`)]) }}
          pins={pins.map((p) => ({
            lon: p.lon,
            lat: p.lat,
            text: p.text,
            letter: p.kind === "S" ? undefined : p.kind,
            color: c(
              p.kind === "H"
                ? "systems:high"
                : p.bomb
                  ? "systems:bomb"
                  : "systems:low",
            ),
          }))}
        />
        <div className={s.overlay} ref={overlay} aria-hidden>
          {pins.map((p) => (
            <span
              key={p.key}
              ref={(el) => {
                if (el)
                  marks.current.set(p.key, { el, lon: p.lon, lat: p.lat });
                else marks.current.delete(p.key);
              }}
              className={p.kind === "S" ? s.sys : s.center}
              data-kind={p.kind}
              data-bomb={p.bomb || undefined}
              data-sel={p.id && p.id === sel ? "" : undefined}
              style={{
                ["--c" as string]:
                  p.kind === "H"
                    ? c("systems:high")
                    : p.bomb
                      ? c("systems:bomb")
                      : c("systems:low"),
              }}
            >
              {p.kind === "S" ? (
                <>
                  <i>
                    <em />
                  </i>
                  <b>{p.text}</b>
                </>
              ) : (
                <>
                  <b>{p.kind}</b>
                  <small>{p.text}</small>
                </>
              )}
            </span>
          ))}
        </div>
        {!data && (
          <p className={s.status}>
            {d === "error"
              ? "The first tracker run hasn't finished yet. It updates every 6 hours."
              : "Finding the storms…"}
          </p>
        )}
      </div>

      {data && steps > 0 && (
        <div className={s.scrub}>
          <button
            type="button"
            onClick={() => setPlay(!play)}
            aria-label={play ? "Pause" : "Play"}
          >
            {play ? <Pause aria-hidden /> : <Play aria-hidden />}
          </button>
          <input
            type="range"
            min={0}
            max={steps - 1}
            value={t}
            onChange={(e) => {
              setPlay(false);
              setT(Number(e.target.value));
            }}
            aria-label="Forecast time"
            aria-valuetext={when(data.times[t]!)}
          />
          <time>{t === 0 ? "Now" : when(data.times[t]!)}</time>
        </div>
      )}

      {data && (
        <div className={s.legend}>
          {KEYS.map(([k, l]) => (
            <span key={k}>
              <i
                style={{ background: c(`systems:${k}`) }}
                data-dash={k === "ec" || undefined}
              />
              {l}
            </span>
          ))}
        </div>
      )}

      {data && (
        <ul className={s.cards}>
          {data.systems.map((sy, i) => {
            const mbs = sy.gfs.map((p) => p[3]);
            const ecm = sy.ec?.map((p) => p[3]) ?? [];
            const all = [...mbs, ...ecm];
            const hi = Math.max(...all);
            const lo = Math.min(...all);
            const X = (k: number) => (k / Math.max(1, steps - 1)) * 200;
            const Y = (v: number) => 6 + ((v - lo) / Math.max(1, hi - lo)) * 44;
            const line = (tr: SysPt[]) =>
              tr
                .map((p) => `${X(p[0]).toFixed(1)},${Y(p[3]).toFixed(1)}`)
                .join(" ");
            const bomb = sy.bomb.ratio >= 1;
            return (
              <li
                key={sy.id}
                data-sel={sel === sy.id || undefined}
                data-bomb={bomb || undefined}
                style={{ ["--d" as string]: i }}
              >
                <button
                  type="button"
                  onClick={() => focus(sy)}
                  className={s.cardBtn}
                >
                  <header>
                    <span className={s.badge}>SSWX</span>
                    <h3>{sy.name}</h3>
                    {bomb && (
                      <em className={s.bomb}>
                        <Zap aria-hidden /> Bomb
                      </em>
                    )}
                    <b className={s.mb}>{sy.low} mb</b>
                  </header>
                  <svg viewBox="0 0 200 56" className={s.spark} aria-hidden>
                    <line
                      x1={X(t)}
                      x2={X(t)}
                      y1={0}
                      y2={56}
                      className={s.now}
                    />
                    {sy.ec && (
                      <polyline
                        points={line(sy.ec)}
                        style={{ stroke: c("systems:ec") }}
                        className={s.ecLine}
                      />
                    )}
                    <polyline
                      points={line(sy.gfs)}
                      style={{
                        stroke: bomb ? c("systems:bomb") : c("systems:gfs"),
                      }}
                      className={s.gfsLine}
                    />
                  </svg>
                  <div
                    className={s.meter}
                    aria-label={`Bomb meter: ${sy.bomb.drop} mb in 24 hours, ${Math.round(sy.bomb.ratio * 100)}% of the bomb threshold`}
                  >
                    <i
                      style={{
                        transform: `scaleX(${Math.min(1, sy.bomb.ratio)})`,
                        background: bomb ? c("systems:bomb") : undefined,
                      }}
                    />
                    <span>
                      Bomb meter: {sy.bomb.drop} mb in 24 h ·{" "}
                      {Math.round(sy.bomb.ratio * 100)}%
                    </span>
                  </div>
                  <p className={s.story}>{sy.story}</p>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {data && (
        <p className={s.foot}>
          Fronts, highs and lows from WPC&apos;s surface analysis (
          {data.valid ?? "latest"}). Tracks from GFS (solid) and ECMWF (dashed)
          sea level pressure; a bomb cyclone deepens 24 mb in 24 hours at 60°N,
          less further south. Names are StormSync&apos;s own, not official
          names. Updated {when(data.made)} ET.
        </p>
      )}
    </div>
  );
}
