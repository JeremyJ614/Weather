"use client";

import { useEffect, useState } from "react";
import type { GeoJSONSource, Map as MaplibreMap } from "maplibre-gl";
import { Droplets, Gauge, Sparkles, Waves, Wind } from "lucide-react";
import { pick, type Colors } from "@/lib/colors/pick";
import { RI_BANDS } from "@/lib/engines/colors";
import type { RiNow } from "@/lib/engines/ri-live";
import s from "./Outbreak.module.css";
import r from "./Ri.module.css";

const mph = (kt: number) => Math.round(kt * 1.15078);
const envBand = (e: number) =>
  e >= 0.75 ? 3 : e >= 0.55 ? 2 : e >= 0.35 ? 1 : 0;

/** Rapid Intensification (W2-22): NHC SHIPS guidance as odds, meters and a track colored by how favorable it is. */
export default function RiPanel({
  map,
  colors,
}: {
  map: MaplibreMap | null;
  colors: Colors | undefined;
}) {
  const [example, setExample] = useState(false);
  const [got, setGot] = useState<{ ex: boolean; d: RiNow | "error" } | null>(
    null,
  );
  const [i, setI] = useState(0);
  const band = (k: number) => pick(colors, `engine:ri:${k}`, RI_BANDS[k].color);
  useEffect(() => {
    let live = true;
    fetch(`/api/engines/ri${example ? "?example=1" : ""}`)
      .then((x) => (x.ok ? x.json() : Promise.reject()))
      .then((d: RiNow) => live && setGot({ ex: example, d }))
      .catch(() => live && setGot({ ex: example, d: "error" }));
    return () => {
      live = false;
    };
  }, [example]);
  const d = got?.ex === example ? got.d : null;
  const st = d && d !== "error" ? (d.storms[i] ?? d.storms[0]) : null;

  useEffect(() => {
    if (!map) return;
    const empty = { type: "FeatureCollection", features: [] } as never;
    if (!map.getSource("ri")) {
      map.addSource("ri", { type: "geojson", data: empty });
      map.addLayer({
        id: "ri-line",
        type: "line",
        source: "ri",
        filter: ["==", ["geometry-type"], "LineString"],
        paint: {
          "line-color": "#fff",
          "line-opacity": 0.5,
          "line-width": 1.5,
          "line-dasharray": [2, 2],
        },
      });
      map.addLayer({
        id: "ri-glow",
        type: "circle",
        source: "ri",
        filter: ["==", ["geometry-type"], "Point"],
        paint: {
          "circle-radius": 14,
          "circle-color": ["get", "c"],
          "circle-opacity": 0.25,
          "circle-blur": 1,
        },
      });
      map.addLayer({
        id: "ri-dot",
        type: "circle",
        source: "ri",
        filter: ["==", ["geometry-type"], "Point"],
        paint: {
          "circle-radius": ["case", ["==", ["get", "h"], 0], 8, 5.5],
          "circle-color": ["get", "c"],
          "circle-stroke-color": "#000",
          "circle-stroke-width": 1,
        },
      });
    }
    return () => {
      for (const id of ["ri-dot", "ri-glow", "ri-line"])
        if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource("ri")) map.removeSource("ri");
    };
  }, [map]);

  useEffect(() => {
    if (!map || !st) return;
    const pts = st.steps
      .map((p, k) => ({ p, e: st.env[k] }))
      .filter((x) => x.p.lat != null && x.p.lon != null && x.p.h % 12 === 0);
    const fc: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          geometry: {
            type: "LineString",
            coordinates: pts.map((x) => [x.p.lon!, x.p.lat!]),
          },
          properties: {},
        },
        ...pts.map((x) => ({
          type: "Feature" as const,
          geometry: {
            type: "Point" as const,
            coordinates: [x.p.lon!, x.p.lat!],
          },
          properties: { c: band(envBand(x.e)), h: x.p.h },
        })),
      ],
    };
    (map.getSource("ri") as GeoJSONSource | undefined)?.setData(fc);
    if (pts.length)
      map.easeTo({
        center: [pts[0].p.lon!, pts[0].p.lat!],
        zoom: 3.6,
        duration: 900,
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, st]);

  if (!d) return <div className={s.skel} />;
  if (d === "error")
    return (
      <p className={s.note}>
        NHC&apos;s guidance didn&apos;t load. Try again in a few minutes.
      </p>
    );
  if (!st)
    return (
      <div className={s.quiet}>
        <b>No tropical cyclones right now</b>
        <p>
          Rapid intensification odds appear here whenever NHC is tracking a
          storm in the Atlantic or Pacific.
        </p>
        <button className={r.ex} onClick={() => setExample(true)}>
          See the latest storm as an example
        </button>
      </div>
    );
  const p0 = st.steps[0];
  const main = st.odds.find((o) => o.kt === 30 && o.h === 24);
  const v = main?.consensus ?? 0;
  const meters = [
    {
      k: "Wind shear",
      icon: <Wind aria-hidden />,
      v: p0?.shear,
      unit: "kt",
      good:
        p0?.shear != null
          ? 1 - Math.min(1, Math.max(0, (p0.shear - 5) / 25))
          : 0.5,
      note: "lower is better",
    },
    {
      k: "Ocean heat",
      icon: <Waves aria-hidden />,
      v: p0?.ohc,
      unit: "kJ/cm²",
      good: p0?.ohc != null ? Math.min(1, p0.ohc / 100) : 0.5,
      note: "deep warm water",
    },
    {
      k: "Mid level moisture",
      icon: <Droplets aria-hidden />,
      v: p0?.rh,
      unit: "%",
      good: p0?.rh != null ? Math.min(1, Math.max(0, (p0.rh - 35) / 45)) : 0.5,
      note: "dry air chokes storms",
    },
    {
      k: "Room to grow",
      icon: <Gauge aria-hidden />,
      v: p0?.pot != null ? mph(p0.pot) : null,
      unit: "mph more",
      good: p0?.pot != null ? Math.min(1, p0.pot / 120) : 0.5,
      note: "to its ceiling",
    },
  ];
  return (
    <section className={s.panel} aria-live="polite">
      {d.example && (
        <p className={r.exNote}>
          Example: the latest storm NHC tracked, not an active one.
        </p>
      )}
      {d.storms.length > 1 && (
        <div className={s.days} role="radiogroup" aria-label="Storm">
          {d.storms.map((x, k) => (
            <button
              key={x.id}
              role="radio"
              aria-checked={k === i}
              data-on={k === i || undefined}
              onClick={() => setI(k)}
            >
              {x.name}
            </button>
          ))}
        </div>
      )}
      <div
        className={s.hero}
        key={st.id + st.at}
        style={{ ["--c" as string]: band(st.idx) }}
      >
        <span className={s.eyebrow}>
          {st.name} · {mph(st.kt)} mph now
        </span>
        <div className={r.ring}>
          <svg viewBox="0 0 100 100" aria-hidden>
            <circle cx="50" cy="50" r="42" className={r.track} />
            <circle
              cx="50"
              cy="50"
              r="42"
              className={r.arc}
              pathLength={100}
              style={{ strokeDasharray: `${Math.max(1, v)} 100` }}
            />
          </svg>
          <b>{Math.round(v)}%</b>
        </div>
        <span className={s.sub}>
          chance it jumps 35 mph or more in the next 24 hours
        </span>
        <span className={r.level}>{st.level}</span>
      </div>

      <div className={r.meters}>
        {meters.map((m, k) => (
          <div
            key={m.k}
            className={r.meter}
            style={{ ["--i" as string]: k, ["--g" as string]: m.good }}
          >
            <span className={r.mk}>
              {m.icon} {m.k}
            </span>
            <b>{m.v == null ? "–" : `${m.v} ${m.unit}`}</b>
            <span className={r.bar}>
              <i style={{ width: `${Math.round(m.good * 100)}%` }} />
            </span>
            <em>{m.note}</em>
          </div>
        ))}
      </div>

      <div className={r.odds}>
        <h3>Odds by window</h3>
        {st.odds
          .filter((o) => [20, 30, 45, 55, 65].includes(o.kt))
          .map((o, k) => (
            <div
              key={`${o.kt}${o.h}`}
              className={r.oddRow}
              style={{ ["--i" as string]: k }}
            >
              <span>
                +{mph(o.kt)} mph in {o.h} h
              </span>
              <span className={r.oddBar}>
                <i
                  style={{
                    width: `${Math.min(100, o.consensus * 2)}%`,
                    background: band(
                      o.consensus >= 30
                        ? 3
                        : o.consensus >= 15
                          ? 2
                          : o.consensus >= 5
                            ? 1
                            : 0,
                    ),
                  }}
                />
              </span>
              <b>{o.consensus.toFixed(o.consensus < 10 ? 1 : 0)}%</b>
            </div>
          ))}
      </div>

      <div className={s.why}>
        <h3>
          <Sparkles aria-hidden /> The recipe right now
        </h3>
        <ul>
          {st.why.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      </div>
      <p className={s.note}>
        From NHC&apos;s SHIPS guidance at{" "}
        {new Date(st.at).toLocaleString(undefined, {
          weekday: "short",
          hour: "numeric",
          month: "short",
          day: "numeric",
        })}
        : the consensus of the SHIPS-RII, logistic and Bayesian models. The dots
        on the map color the track ahead by how favorable it is. Rapid
        intensification is one of the hardest calls in forecasting, so treat
        these as odds, not a promise.
      </p>
    </section>
  );
}
