"use client";

import { useMemo, useState } from "react";
import { pick } from "@/lib/colors/pick";
import { tvc } from "@/lib/tv/colors";
import { DOME_LEVELS, thermalDef } from "@/lib/thermal/style";
import { useColors, useFeed, useMapScene, useScene } from "../core";
import { contours } from "@/lib/map/contour";
import { dayName, upsample, useThermal } from "./thermal";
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
      // Smooth the 1° model grid 4× in the browser (no server work), once per day.
      const F = ctx.tier === "low" ? 3 : 4;
      const up = g.days.map((d) => ({
        z: upsample(d.z, g.nx, g.ny, F),
        t: upsample(d.t, g.nx, g.ny, F),
      }));
      const w = up[0].z.w;
      const h = up[0].z.h;
      const lonOf = (x: number) => g.lon0 + (x / F) * g.dlon;
      const latOf = (y: number) => g.lat0 + (y / F) * g.dlat;
      let zMax = BASE;
      for (const d of up) for (const z of d.z.v) if (z > zMax) zMax = z;
      // Terraces every 1.5 dam above the base: nested smooth contours stacked into a dome.
      const STEP = Math.max(1.5, (zMax - BASE) / 14);
      const levels: number[] = [];
      for (let l = BASE + 0.5; l < zMax; l += STEP) levels.push(l);
      const mix = (fr: number) => {
        const a = Math.floor(fr);
        const b = Math.min(g.days.length - 1, a + 1);
        const u = fr - a;
        const z = new Float32Array(w * h);
        const t = new Float32Array(w * h);
        for (let i = 0; i < z.length; i++) {
          z[i] = up[a].z.v[i] * (1 - u) + up[b].z.v[i] * u;
          t[i] = up[a].t.v[i] * (1 - u) + up[b].t.v[i] * u;
        }
        return { z, t };
      };
      const tAtCell = (t: Float32Array, x: number, y: number) =>
        t[
          Math.max(0, Math.min(h - 1, Math.round(y))) * w +
            Math.max(0, Math.min(w - 1, Math.round(x)))
        ];
      const SUB = 6; // frames per model day
      const memo = new Map<number, object>();
      const cells = (fr: number, f: { z: Float32Array; t: Float32Array }) => {
        const key = Math.round(fr * SUB);
        const hit = memo.get(key);
        if (hit) return hit;
        const out: object[] = [];
        levels.forEach((l, li) => {
          for (const poly of contours(f.z, w, h, l, {
            minArea: 6,
            smooth: 2,
            tol: 0.3,
          })) {
            let x0 = Infinity,
              x1 = -Infinity,
              y0 = Infinity,
              y1 = -Infinity;
            for (const [x, y] of poly[0]) {
              x0 = Math.min(x0, x);
              x1 = Math.max(x1, x);
              y0 = Math.min(y0, y);
              y1 = Math.max(y1, y);
            }
            const t = tAtCell(f.t, (x0 + x1) / 2, (y0 + y1) / 2);
            out.push({
              type: "Feature",
              properties: {
                b: li === 0 ? 0 : (levels[li - 1] - BASE) * LIFT,
                h: (l - BASE) * LIFT,
                c: t < DOME_LEVELS[0] ? ramp[0] : colorOf(t),
              },
              geometry: {
                type: "Polygon",
                coordinates: poly.map((r) =>
                  r.map(([x, y]) => [lonOf(x), latOf(y)]),
                ),
              },
            });
          }
        });
        const fc = { type: "FeatureCollection", features: out };
        memo.set(key, fc);
        return fc;
      };
      // The 850 mb heat on the ground as a smooth raster, rows laid out in Web Mercator.
      const latN = Math.max(latOf(0), latOf(h - 1));
      const latS = Math.min(latOf(0), latOf(h - 1));
      const lonW = Math.min(lonOf(0), lonOf(w - 1));
      const lonE = Math.max(lonOf(0), lonOf(w - 1));
      const merc = (lat: number) =>
        Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
      const RH = Math.round(h * 1.2);
      const rowY = Array.from({ length: RH }, (_, r) => {
        const m = merc(latN) + ((merc(latS) - merc(latN)) * (r + 0.5)) / RH;
        const lat = (Math.atan(Math.exp(m)) * 360) / Math.PI - 90;
        return ((lat - g.lat0) / g.dlat) * F;
      });
      const heat = document.createElement("canvas");
      heat.width = w;
      heat.height = RH;
      const hg = heat.getContext("2d")!;
      const img = hg.createImageData(w, RH);
      const rgbs = ramp.map((c) =>
        [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)),
      );
      const lv = DOME_LEVELS;
      const paintHeat = (t: Float32Array) => {
        for (let r = 0; r < RH; r++) {
          const fy = rowY[r];
          const y0 = Math.max(0, Math.min(h - 2, Math.floor(fy)));
          const ty = Math.max(0, Math.min(1, fy - y0));
          for (let x = 0; x < w; x++) {
            const xx = g.dlon > 0 ? x : w - 1 - x;
            const v = t[y0 * w + xx] * (1 - ty) + t[(y0 + 1) * w + xx] * ty;
            const o = (r * w + x) * 4;
            const lo = lv[0] - 6;
            if (!(v > lo)) {
              img.data[o + 3] = 0;
              continue;
            }
            let i = 0;
            while (i < lv.length - 1 && v > lv[i + 1]) i++;
            const A = rgbs[i];
            const B = rgbs[Math.min(i + 1, lv.length - 1)];
            const u =
              i < lv.length - 1
                ? Math.max(0, Math.min(1, (v - lv[i]) / (lv[i + 1] - lv[i])))
                : 0;
            img.data[o] = A[0] + (B[0] - A[0]) * u;
            img.data[o + 1] = A[1] + (B[1] - A[1]) * u;
            img.data[o + 2] = A[2] + (B[2] - A[2]) * u;
            img.data[o + 3] = Math.round(
              255 * Math.min(0.62, ((v - lo) / (lv[lv.length - 1] - lo)) * 0.7),
            );
          }
        }
        hg.putImageData(img, 0, 0);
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
      const f0 = mix(0);
      paintHeat(f0.t);
      kit.src("hd-heat", {
        type: "canvas",
        canvas: heat,
        animate: true,
        coordinates: [
          [lonW, latN],
          [lonE, latN],
          [lonE, latS],
          [lonW, latS],
        ],
      });
      kit.layer({
        id: "hd-heat",
        type: "raster",
        source: "hd-heat",
        paint: {
          "raster-opacity": 1,
          "raster-fade-duration": 0,
          "raster-resampling": "linear",
        },
      });
      kit.src("hd", { type: "geojson", data: cells(0, f0) });
      kit.layer({
        id: "hd",
        type: "fill-extrusion",
        source: "hd",
        paint: {
          "fill-extrusion-color": ["get", "c"],
          "fill-extrusion-height": ["get", "h"],
          "fill-extrusion-base": ["get", "b"],
          "fill-extrusion-opacity": 0.8,
          "fill-extrusion-vertical-gradient": true,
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
      let lastKey = 0;
      const tick = setInterval(() => {
        const el = performance.now() - t0;
        const fr = Math.max(
          0,
          Math.min(g.days.length - 1, (el - 1000) / dayMs),
        );
        const key = Math.round(fr * SUB);
        if (key !== lastKey) {
          lastKey = key;
          const f = mix(key / SUB);
          paintHeat(f.t);
          m.getSource("hd")?.setData(cells(key / SUB, f));
        }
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
