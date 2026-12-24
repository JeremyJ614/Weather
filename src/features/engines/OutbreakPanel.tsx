"use client";

import { Down } from "@/features/down/Down";
import { Wait } from "@/components/ui/Wait";
import { useEffect, useState } from "react";
import Link from "@/components/IntentLink";
import type { GeoJSONSource, Map as MaplibreMap } from "maplibre-gl";
import { History, MapPin, Sparkles } from "lucide-react";
import { pick, type Colors } from "@/lib/colors/pick";
import { OUTBREAK_BANDS } from "@/lib/engines/colors";
import { BINS } from "@/lib/engines/outbreak";
import type { OutbreakNow } from "@/lib/engines/outbreak-live";
import s from "./Outbreak.module.css";

const pct = (v: number) =>
  v >= 0.995 ? ">99%" : v < 0.01 && v > 0 ? "<1%" : `${Math.round(v * 100)}%`;
const date = (d: string) =>
  new Date(`${d}T18:00Z`).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

/** Outbreak Size Forecast (W2-15): how many tornadoes, as 13 outcomes, with the closest past days. */
export default function OutbreakPanel({
  map,
  colors,
}: {
  map: MaplibreMap | null;
  colors: Colors | undefined;
}) {
  const [day, setDay] = useState<1 | 2>(1);
  const [got, setGot] = useState<{
    day: 1 | 2;
    d: OutbreakNow | "error";
  } | null>(null);
  const band = (i: number) =>
    pick(colors, `engine:outbreak:${i}`, OUTBREAK_BANDS[i].color);

  useEffect(() => {
    let live = true;
    fetch(`/api/engines/outbreak?day=${day}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: OutbreakNow) => live && setGot({ day, d }))
      .catch(() => live && setGot({ day, d: "error" }));
    return () => {
      live = false;
    };
  }, [day]);
  const d = got?.day === day ? got.d : null;

  useEffect(() => {
    if (!map) return;
    const empty = { type: "FeatureCollection", features: [] } as never;
    if (!map.getSource("obk")) {
      map.addSource("obk", { type: "geojson", data: empty });
      map.addSource("obkCore", { type: "geojson", data: empty });
      map.addLayer({
        id: "obk-fill",
        type: "fill",
        source: "obk",
        filter: [">=", ["get", "band"], 0],
        paint: { "fill-color": ["get", "c"], "fill-opacity": 0.3 },
      });
      map.addLayer({
        id: "obk-line",
        type: "line",
        source: "obk",
        paint: {
          "line-color": ["get", "c"],
          "line-width": ["case", ["<", ["get", "band"], 0], 2, 1.4],
          "line-dasharray": [
            "case",
            ["<", ["get", "band"], 0],
            ["literal", [2, 2]],
            ["literal", [1, 0]],
          ],
        },
      });
      map.addLayer({
        id: "obk-core",
        type: "circle",
        source: "obkCore",
        paint: {
          "circle-radius": 14,
          "circle-color": "rgba(0,0,0,0)",
          "circle-stroke-color": "#fff",
          "circle-stroke-width": 2.5,
        },
      });
    }
    return () => {
      for (const id of ["obk-core", "obk-line", "obk-fill"])
        if (map.getLayer(id)) map.removeLayer(id);
      for (const id of ["obkCore", "obk"])
        if (map.getSource(id)) map.removeSource(id);
    };
  }, [map]);

  useEffect(() => {
    if (!map || !d || d === "error") return;
    const fc = {
      ...d.shapes,
      features: [...d.shapes.features]
        .sort((a, b) => (a.properties?.band ?? 0) - (b.properties?.band ?? 0))
        .map((f) => ({
          ...f,
          properties: {
            ...f.properties,
            c: band(f.properties?.band < 0 ? 7 : f.properties?.band),
          },
        })),
    };
    (map.getSource("obk") as GeoJSONSource | undefined)?.setData(
      fc as GeoJSON.FeatureCollection,
    );
    (map.getSource("obkCore") as GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features: d.core
        ? [
            {
              type: "Feature",
              geometry: { type: "Point", coordinates: d.core.at },
              properties: {},
            },
          ]
        : [],
    });
    if (d.core)
      map.easeTo({
        center: d.core.at,
        zoom: Math.max(map.getZoom(), 4),
        duration: 900,
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, d]);

  const r = d && d !== "error" ? d.result : null;
  const top = r ? Math.max(...r.bins) : 1;
  const inLikely = (i: number) =>
    r && BINS[i].hi >= r.likely[0] && BINS[i].lo <= r.likely[1];
  return (
    <section className={s.panel} aria-live="polite">
      <div className={s.days} role="radiogroup" aria-label="Day">
        {([1, 2] as const).map((v) => (
          <button
            key={v}
            role="radio"
            aria-checked={day === v}
            data-on={day === v || undefined}
            onClick={() => setDay(v)}
          >
            {v === 1 ? "Today (Day 1)" : "Tomorrow (Day 2)"}
          </button>
        ))}
      </div>
      {!d ? (
        <Wait as="chart" h={260} />
      ) : d === "error" ? (
        <Down who="SPC's outlook" />
      ) : !r ? (
        <div className={s.quiet}>
          <b>No tornado area drawn</b>
          <p>
            SPC has no 2% tornado area {day === 1 ? "today" : "tomorrow"}. On
            past days like this the country averaged {d.zero.mean} tornadoes,
            and 9 days in 10 had {d.zero.p90} or fewer.
          </p>
        </div>
      ) : (
        <>
          <div className={s.hero} key={`${day}${d.valid}`}>
            <span className={s.eyebrow}>Likely tornadoes</span>
            <b className={s.big}>
              {r.likely[0] === r.likely[1]
                ? r.likely[0]
                : `${r.likely[0]} to ${r.likely[1]}`}
            </b>
            <span className={s.sub}>
              Possible {r.possible[0]} to {r.possible[1]} · middle answer{" "}
              {r.median}
            </span>
            <div className={s.chances}>
              {(["10", "20", "50"] as const).map((k, i) => (
                <div key={k} style={{ ["--i" as string]: i }}>
                  <b>{pct(r.chance[k])}</b>
                  <span>{k}+ tornadoes</span>
                </div>
              ))}
              <div style={{ ["--i" as string]: 3 }}>
                <b>{pct(r.chance.strong)}</b>
                <span>an EF2 or stronger</span>
              </div>
            </div>
          </div>

          <div
            className={s.bars}
            role="img"
            aria-label="Chance of each tornado count"
          >
            {BINS.map((b, i) => (
              <div
                key={b.label}
                className={s.bar}
                data-likely={inLikely(i) || undefined}
                style={{ ["--i" as string]: i }}
              >
                <span className={s.pct}>
                  {r.bins[i] >= 0.005 ? pct(r.bins[i]) : ""}
                </span>
                <i
                  style={{
                    height: `${Math.max(2, (r.bins[i] / top) * 100)}%`,
                    background: band(Math.min(6, Math.floor(i / 2))),
                  }}
                />
                <em>{b.label}</em>
              </div>
            ))}
          </div>

          {d.core && (
            <p className={s.core}>
              <MapPin aria-hidden /> The outbreak core is most likely near{" "}
              <b>{d.core.place ?? "the circled area"}</b>, inside SPC&apos;s{" "}
              {d.core.chance}% tornado area.
            </p>
          )}

          <div className={s.why}>
            <h3>
              <Sparkles aria-hidden /> What pushed the number
            </h3>
            <ul>
              {r.why.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </div>

          <div className={s.analogs}>
            <h3>
              <History aria-hidden /> The closest past days
            </h3>
            <ol>
              {r.analogs.map((a, i) => (
                <li key={a.date} style={{ ["--i" as string]: i }}>
                  <span className={s.match}>{a.match}% alike</span>
                  <b>{date(a.date)}</b>
                  <span className={s.n}>
                    {a.n} {a.n === 1 ? "tornado" : "tornadoes"}
                    {a.max >= 2 ? ` · strongest EF${a.max}` : ""}
                  </span>
                  <span className={s.dim}>
                    {a.place ? `Center near ${a.place}` : ""}
                  </span>
                  {a.replay ? (
                    <Link
                      href={`/tornado-archive?e=${encodeURIComponent(a.replay)}`}
                      className={s.replay}
                    >
                      Replay this day
                    </Link>
                  ) : null}
                </li>
              ))}
            </ol>
          </div>
          <p className={s.note}>
            Built from {d.days.toLocaleString()} past days (
            {day === 1 ? 2005 : 2020} to {d.through}) of SPC outlooks and the
            tornadoes that really happened. Big outbreaks are rare, so on the
            biggest days the range is wide on purpose.
          </p>
        </>
      )}
    </section>
  );
}
