"use client";

import { useEffect } from "react";
import { BANDS, BUST_STEPS, bustStep } from "@/lib/chase/score";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useMapScene, useScene } from "../core";
import ChaseHunt from "./looks/ChaseHunt";
import ChaseMap from "./looks/ChaseMap";
import { drawAreas } from "./Spc";
import s from "./Chase.module.css";

type T = {
  place: string;
  lat: number;
  lon: number;
  score: number;
  peak: string;
  mode: { mode: string; flavor: string; hailIn: number; notes: string[] };
  bust: { pct: number; reasons: string[] };
  why: string[];
};
type Out = { day: string | null; quiet: boolean; targets: T[] };
const band = (v: number) =>
  [...BANDS].reverse().find((b) => v >= b.min) ?? BANDS[0];
const time = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: "numeric" });

export default function Chase() {
  const { look } = useScene().opt;
  return look === "field" ? (
    <ChaseMap />
  ) : look === "hunt" ? (
    <ChaseHunt />
  ) : (
    <TwoTargets />
  );
}

/** Storm Chasing Outlook as a TV page: both targets on the map, storm mode and bust odds below, the score in the corner. */
function TwoTargets() {
  const ctx = useScene();
  const colors = useColors();
  const TC = [tvc(colors, "tv:chase:1"), tvc(colors, "tv:chase:2")];
  const { data } = useFeed<Out>("/api/tv/chase", 900_000);
  const { data: spc } = useFeed<{ data: object }>(
    "/api/tv/spc?day=1&hazard=cat&intensity=0&prob=0",
    600_000,
  );
  const ts = data?.targets ?? [];

  useMapScene(
    (kit) => {
      if (!data) return;
      if (spc)
        drawAreas(
          kit,
          "tvc-spc",
          spc.data,
          "low",
          true,
          tvc(colors, "tv:spc:tstm"),
        );
      kit.src("tvc", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: ts.map((t, i) => ({
            type: "Feature",
            properties: { n: String(i + 1), c: TC[i] },
            geometry: { type: "Point", coordinates: [t.lon, t.lat] },
          })),
        },
      });
      kit.layer({
        id: "tvc-glow",
        type: "circle",
        source: "tvc",
        paint: {
          "circle-radius": 34,
          "circle-color": ["get", "c"],
          "circle-opacity": 0.22,
          "circle-blur": 0.8,
        },
      });
      kit.layer({
        id: "tvc-ring",
        type: "circle",
        source: "tvc",
        paint: {
          "circle-radius": 15,
          "circle-color": tvc(colors, "tv:ink"),
          "circle-stroke-color": ["get", "c"],
          "circle-stroke-width": 3,
        },
      });
      kit.layer({
        id: "tvc-n",
        type: "symbol",
        source: "tvc",
        layout: {
          "text-field": ["get", "n"],
          "text-size": 16,
          "text-font": kit.bold(),
          "text-allow-overlap": true,
        },
        paint: { "text-color": ["get", "c"] },
      });
      if (ts.length) {
        const lons = ts.map((t) => t.lon);
        const lats = ts.map((t) => t.lat);
        const b: [number, number, number, number] = [
          Math.min(...lons) - 3,
          Math.min(...lats) - 2,
          Math.max(...lons) + 3,
          Math.max(...lats) + 2,
        ];
        const cam = kit.fit(b, { top: 0.12, bottom: 0.08 });
        kit.shot(
          { ...cam, zoom: cam.zoom - 0.4, pitch: 20 },
          { ...cam, pitch: ctx.tier === "high" ? 50 : 32, bearing: -10 },
          { follow: true },
        );
      } else {
        const us = kit.fit([-124.8, 24.4, -66.9, 49.4]);
        kit.shot(us);
      }
      ctx.done();
    },
    [data, spc, colors],
  );
  useEffect(() => {
    if (data && !ts.length) ctx.title({ title: "No Chase Targets Today" });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  if (!data) return null;
  const best = ts[0];
  const b = best ? band(best.score) : BANDS[0];
  return (
    <>
      <div className={s.score} style={{ ["--c" as string]: b.color }}>
        <small>Chase score</small>
        <b>{best ? Math.round(best.score) : 0}</b>
        <span>{b.label}</span>
      </div>
      <div className={s.lower}>
        {ts.length === 0 ? (
          <p className={s.quiet}>
            A quiet day: nothing worth the drive. The outlook is rebuilt every
            morning.
          </p>
        ) : (
          ts.map((t, i) => {
            const step = bustStep(t.bust.pct);
            return (
              <div
                key={t.place}
                className={s.target}
                style={{
                  ["--c" as string]: TC[i],
                  animationDelay: `${0.25 + i * 0.15}s`,
                }}
              >
                <div className={s.head}>
                  <i>{i + 1}</i>
                  <b>{t.place}</b>
                  <span>Peak {time(t.peak)}</span>
                </div>
                <div className={s.cols}>
                  <div className={s.box}>
                    <small>Storm mode</small>
                    <b>{t.mode.mode}</b>
                    <span>
                      {t.mode.flavor !== "n/a"
                        ? `${t.mode.flavor} supercells`
                        : "Not supercells"}
                      {t.mode.hailIn > 0 ? ` · hail to ${t.mode.hailIn}"` : ""}
                    </span>
                  </div>
                  <div className={s.box}>
                    <small>Bust probability</small>
                    <div className={s.meter}>
                      <i
                        style={{ transform: `scaleX(${1 - t.bust.pct / 100})` }}
                      />
                    </div>
                    <b>
                      {Math.round(t.bust.pct)}% · {BUST_STEPS[step]}
                    </b>
                    <span>
                      {t.bust.reasons[0] ?? "No obvious way it fails."}
                    </span>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </>
  );
}
