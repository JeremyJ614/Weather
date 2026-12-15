"use client";

import { useMemo, useState } from "react";
import { pick } from "@/lib/colors/pick";
import { tvc } from "@/lib/tv/colors";
import { DOME_LEVELS, thermalDef } from "@/lib/thermal/style";
import { useColors, useFeed, useMapScene, useScene } from "../core";
import { dayName, useThermal } from "./thermal";
import s from "./Thermal.module.css";

/** Heights over this many decameters raise the dome; each decameter above lifts it 4.5 km (stylized). */
const BASE = 570;
const LIFT = 4500;

/**
 * Heat Dome (W4-4): the week's 500 mb ridge (GFS) raised as a 3D dome over the map, its color
 * heating with the 850 mb temperature underneath, city afternoon highs pinned each day, the
 * week's record highs counting up and an end card pointing to heat safety. The dome's shape is
 * stylized and labeled so.
 */
export default function HeatDome() {
  const ctx = useScene();
  const colors = useColors();
  const data = useThermal();
  const dayMs = Number(ctx.opt.speed ?? 1700);
  const { data: ex } = useFeed<{ counts?: Record<string, number> }>(
    "/api/tv/extremes",
    600_000,
  );
  const [k, setK] = useState(0);
  const [end, setEnd] = useState(false);
  const hot = pick(colors, "thermal:hot:3", thermalDef("thermal:hot:3"));
  const records = (ex?.counts?.high ?? 0) + (ex?.counts?.warmLow ?? 0);
  const hottest = useMemo(() => {
    if (!data) return null;
    let best = { hi: -Infinity, name: "", k: 0 };
    for (const c of data.cities)
      c.days.forEach(
        (d, i) => d.hi > best.hi && (best = { hi: d.hi, name: c.name, k: i }),
      );
    return { ...best, day: dayName(data.dome.days[best.k].valid) };
  }, [data]);

  useMapScene(
    (kit) => {
      if (!data) return;
      const g = data.dome;
      const ramp = DOME_LEVELS.map((_, i) =>
        pick(colors, `thermal:hot:${i}`, thermalDef(`thermal:hot:${i}`)),
      );
      const colorOf = (t: number) =>
        ramp[Math.max(0, DOME_LEVELS.filter((l) => t >= l).length - 1)];
      const cells = (fr: number) => {
        const a = Math.floor(fr);
        const b = Math.min(g.days.length - 1, a + 1);
        const u = fr - a;
        const out: object[] = [];
        for (let y = 0; y < g.ny; y++)
          for (let x = 0; x < g.nx; x++) {
            const i = y * g.nx + x;
            const z = g.days[a].z[i] * (1 - u) + g.days[b].z[i] * u;
            if (z <= BASE) continue;
            const t = g.days[a].t[i] * (1 - u) + g.days[b].t[i] * u;
            const lat = g.lat0 + y * g.dlat;
            const lon = g.lon0 + x * g.dlon;
            out.push({
              type: "Feature",
              properties: {
                h: (z - BASE) * LIFT,
                c: t < DOME_LEVELS[0] ? ramp[0] : colorOf(t),
              },
              geometry: {
                type: "Polygon",
                coordinates: [
                  [
                    [lon - 0.5, lat - 0.5],
                    [lon + 0.5, lat - 0.5],
                    [lon + 0.5, lat + 0.5],
                    [lon - 0.5, lat + 0.5],
                    [lon - 0.5, lat - 0.5],
                  ],
                ],
              },
            });
          }
        return { type: "FeatureCollection", features: out };
      };
      const pins = (day: number) => ({
        type: "FeatureCollection",
        features: data.cities.map((c) => ({
          type: "Feature",
          properties: {
            t: `${c.days[day].hi}°`,
            c: colorOf(((c.days[day].hi - 32) * 5) / 9 - 8),
          },
          geometry: { type: "Point", coordinates: [c.lon, c.lat] },
        })),
      });
      kit.src("hd", { type: "geojson", data: cells(0) });
      kit.layer({
        id: "hd",
        type: "fill-extrusion",
        source: "hd",
        paint: {
          "fill-extrusion-color": ["get", "c"],
          "fill-extrusion-height": ["get", "h"],
          "fill-extrusion-opacity": 0.78,
        },
      });
      kit.src("hd-p", { type: "geojson", data: pins(0) });
      kit.layer({
        id: "hd-pc",
        type: "circle",
        source: "hd-p",
        paint: {
          "circle-radius": 5,
          "circle-color": ["get", "c"],
          "circle-stroke-width": 2,
          "circle-stroke-color": tvc(colors, "tv:text"),
        },
      });
      kit.layer({
        id: "hd-pt",
        type: "symbol",
        source: "hd-p",
        layout: {
          "text-field": ["get", "t"],
          "text-font": kit.bold(),
          "text-size": 17,
          "text-offset": [0, -1.2],
          "text-allow-overlap": false,
        },
        paint: {
          "text-color": tvc(colors, "tv:text"),
          "text-halo-color": tvc(colors, "tv:ink"),
          "text-halo-width": 2,
        },
      });
      const m = kit.m as unknown as {
        getSource: (id: string) => { setData: (d: object) => void } | undefined;
      };
      const t0 = performance.now();
      const every = ctx.tier === "low" ? 260 : 130;
      let lastDay = 0;
      const tick = setInterval(() => {
        const el = performance.now() - t0;
        const fr = Math.max(
          0,
          Math.min(g.days.length - 1, (el - 1000) / dayMs),
        );
        m.getSource("hd")?.setData(cells(fr));
        const day = Math.round(fr);
        if (day !== lastDay) {
          lastDay = day;
          m.getSource("hd-p")?.setData(pins(day));
          setK(day);
        }
        if (el > 1000 + (g.days.length - 1) * dayMs + 1600) setEnd(true);
      }, every);
      const cam = kit.fit(
        [-122, 25, -70, 49],
        ctx.portrait ? { top: 0.2, bottom: 0.3 } : { top: 0.18, bottom: 0.12 },
      );
      kit.shot(
        { ...cam, pitch: 35, bearing: -8 },
        {
          ...cam,
          zoom: cam.zoom + 0.25,
          pitch: ctx.tier === "high" ? 58 : 48,
          bearing: 6,
        },
      );
      const done = setTimeout(() => ctx.done(), 1200);
      return () => {
        clearInterval(tick);
        clearTimeout(done);
      };
    },
    [data, colors, dayMs],
  );

  if (data === null)
    return (
      <div className={s.root}>
        <p className={s.empty}>
          The GFS heat fields are being built. They refresh twice a day.
        </p>
      </div>
    );
  if (!data) return <div className={s.root} />;
  return (
    <div
      className={s.root}
      data-portrait={ctx.portrait || undefined}
      style={{ ["--hot" as string]: hot }}
    >
      <div className={s.day} key={k}>
        <span>Day {k + 1} of 7</span>
        <b>{dayName(data.dome.days[k].valid)}</b>
      </div>
      <span className={s.label}>
        The dome is a stylized shape: its height follows the GFS 500 mb ridge,
        its color the air a mile up.
      </span>
      {hottest && (
        <section className={s.hottest}>
          <span>Hottest afternoon this week</span>
          <b>{hottest.hi}°</b>
          <em>
            {hottest.name} on {hottest.day}
          </em>
        </section>
      )}
      {ex?.counts && (
        <section className={s.ticker}>
          <span>Record highs this week</span>
          <b>{records}</b>
        </section>
      )}
      {end && (
        <div className={s.end}>
          <b>Beat the heat</b>
          <span>Heat safety tips: heat.gov</span>
          <em>weather.sswx.space</em>
        </div>
      )}
    </div>
  );
}
