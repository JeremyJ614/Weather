"use client";

import { useEffect, useMemo, useState } from "react";
import { pick } from "@/lib/colors/pick";
import type { Fire } from "@/lib/fire/data";
import { acresByDay, compass, daysOf, type Hot } from "@/lib/firegrow/core";
import { firegrowDef } from "@/lib/firegrow/style";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useMapScene, useScene } from "../core";
import s from "./FireGrowth.module.css";

type Growth = {
  fire: Fire | null;
  perimeter: { type: string; coordinates: unknown } | null;
  box: [number, number, number, number];
  hot: Hot[];
  wind: { day: string; from: number | null; mph: number | null }[];
};

const GIBS = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best";
const dayLabel = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

/**
 * Wildfire Growth Map (W4-24): one large active fire spreading day by day over 3D terrain. Each
 * day's true color satellite picture (NASA GIBS, VIIRS) shows its smoke, VIIRS fire detections
 * (NASA FIRMS) light up the active front in bright orange as they were seen and then char into
 * the burn scar, the day's wind arrow turns, acres climb to the official total, and the official
 * NIFC perimeter traces around the end with containment. Facts only.
 */
export default function FireGrowth() {
  const ctx = useScene();
  const colors = useColors();
  const pickWhich = String(ctx.opt.pick ?? "largest");
  const name = String(ctx.opt.name ?? "").trim();
  const dayMs = Number(ctx.opt.speed ?? 1800);
  const { data } = useFeed<Growth>(
    `/api/tv/fire-growth?pick=${pickWhich}${name ? `&name=${encodeURIComponent(name)}` : ""}`,
    1_800_000,
  );
  const [k, setK] = useState(0);
  const [stage, setStage] = useState<"grow" | "edge" | "end">("grow");

  useEffect(() => {
    if (!ctx.ctl || ctx.tier === "low") return;
    ctx.ctl.terrain(true);
    return () => {
      if (document.documentElement.dataset.tier !== "high")
        ctx.ctl?.terrain(false);
    };
  }, [ctx.ctl, ctx.tier]);

  const days = useMemo(() => (data ? daysOf(data.hot) : []), [data]);
  const acres = useMemo(
    () => (data?.fire ? acresByDay(data.hot, days, data.fire.acres) : []),
    [data, days],
  );

  useMapScene(
    (kit) => {
      if (!data?.fire) return;
      const m = kit.m as unknown as {
        setPaintProperty: (id: string, k: string, v: unknown) => void;
        setFilter: (id: string, f: unknown) => void;
      };
      const front = pick(
        colors,
        "firegrow:front",
        firegrowDef("firegrow:front"),
      );
      const hotC = pick(colors, "firegrow:hot", firegrowDef("firegrow:hot"));
      const scar = pick(colors, "firegrow:scar", firegrowDef("firegrow:scar"));
      const edge = pick(colors, "firegrow:edge", firegrowDef("firegrow:edge"));

      // Each day's true color picture, so the smoke of that day shows.
      const sats = days.map((d, j) => {
        const id = `fg-tc${j}`;
        kit.src(id, {
          type: "raster",
          tiles: [
            `${GIBS}/VIIRS_NOAA20_CorrectedReflectance_TrueColor/default/${d}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg`,
          ],
          tileSize: 256,
          maxzoom: 9,
        });
        kit.layer({
          id,
          type: "raster",
          source: id,
          paint: {
            "raster-opacity": j === 0 ? 0.85 : 0,
            "raster-fade-duration": 0,
          },
        });
        return id;
      });

      const t0d = days.length ? Date.parse(`${days[0]}T00:00:00Z`) : 0;
      kit.src("fg-hot", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: data.hot.map((h) => ({
            type: "Feature",
            properties: { t: (h[2] - t0d) / 864e5, p: h[3] },
            geometry: { type: "Point", coordinates: [h[1], h[0]] },
          })),
        },
      });
      const r = (base: number) => [
        "interpolate",
        ["exponential", 2],
        ["zoom"],
        6,
        base * 0.6,
        10,
        base * 3,
        13,
        base * 18,
      ];
      kit.layer({
        id: "fg-scar",
        type: "circle",
        source: "fg-hot",
        filter: ["<", ["get", "t"], -1],
        paint: {
          "circle-color": scar,
          "circle-radius": r(1),
          "circle-opacity": 0.85,
          "circle-blur": 0.35,
        },
      });
      kit.layer({
        id: "fg-glow",
        type: "circle",
        source: "fg-hot",
        filter: ["<", ["get", "t"], -1],
        paint: {
          "circle-color": front,
          "circle-radius": r(2.4),
          "circle-opacity": 0.45,
          "circle-blur": 1,
        },
      });
      kit.layer({
        id: "fg-front",
        type: "circle",
        source: "fg-hot",
        filter: ["<", ["get", "t"], -1],
        paint: {
          "circle-color": [
            "interpolate",
            ["linear"],
            ["get", "p"],
            5,
            front,
            60,
            hotC,
          ],
          "circle-radius": r(1),
          "circle-opacity": 0.95,
        },
      });
      if (data.perimeter) {
        kit.src("fg-per", {
          type: "geojson",
          data: { type: "Feature", properties: {}, geometry: data.perimeter },
        });
        kit.layer({
          id: "fg-per-glow",
          type: "line",
          source: "fg-per",
          paint: {
            "line-color": edge,
            "line-width": 10,
            "line-blur": 8,
            "line-opacity": 0,
          },
        });
        kit.layer({
          id: "fg-per",
          type: "line",
          source: "fg-per",
          paint: {
            "line-color": edge,
            "line-width": 2.5,
            "line-opacity": 0,
            "line-dasharray": [2, 1],
          },
        });
      }
      kit.src("fg-pin", {
        type: "geojson",
        data: {
          type: "Feature",
          properties: { label: data.fire.name },
          geometry: {
            type: "Point",
            coordinates: [data.fire.lon, data.fire.lat],
          },
        },
      });
      kit.layer({
        id: "fg-pin",
        type: "symbol",
        source: "fg-pin",
        layout: {
          "text-field": ["get", "label"],
          "text-font": kit.bold(),
          "text-size": 16,
          "text-offset": [0, -2.2],
        },
        paint: {
          "text-color": tvc(colors, "tv:text"),
          "text-halo-color": tvc(colors, "tv:ink"),
          "text-halo-width": 1.6,
        },
      });

      const [w, so, e, n] = data.box;
      const padX = Math.max(0.08, (e - w) * 0.35);
      const padY = Math.max(0.06, (n - so) * 0.35);
      const cam = kit.fit(
        [w - padX, so - padY, e + padX, n + padY],
        ctx.portrait ? { top: 0.2, bottom: 0.3 } : { top: 0.16, bottom: 0.16 },
      );
      const tilt = ctx.tier === "low" ? 30 : 58;
      kit.shot(
        { ...cam, pitch: tilt - 10, bearing: -25 },
        { ...cam, zoom: cam.zoom + 0.3, pitch: tilt, bearing: 18 },
      );

      const lead = 900;
      const run = Math.max(1, days.length) * dayMs;
      const shown = new Map<string, number>();
      let lastK = -1;
      let lastStage = "grow";
      let lastT = -99;
      const t0 = performance.now();
      const tick = setInterval(
        () => {
          const el = performance.now() - t0;
          const tt = Math.max(0, Math.min(days.length, (el - lead) / dayMs));
          const day = Math.min(days.length - 1, Math.floor(tt));
          // Detections appear as their pass came; the last ~10 hours burn bright, older char.
          if (Math.abs(tt - lastT) > 0.02) {
            lastT = tt;
            m.setFilter("fg-front", [
              "all",
              ["<=", ["get", "t"], tt],
              [">", ["get", "t"], tt - 0.45],
            ]);
            m.setFilter("fg-glow", [
              "all",
              ["<=", ["get", "t"], tt],
              [">", ["get", "t"], tt - 0.3],
            ]);
            m.setFilter("fg-scar", ["<=", ["get", "t"], tt]);
          }
          sats.forEach((id, j) => {
            const f = tt - j;
            const o =
              j === day
                ? 0.85
                : j === day + 1
                  ? Math.max(0, Math.min(1, (f + 0.25) * 4)) * 0.85
                  : 0;
            const v = Math.round(o * 20) / 20;
            if (shown.get(id) === v) return;
            shown.set(id, v);
            m.setPaintProperty(id, "raster-opacity", v);
          });
          if (day !== lastK) {
            lastK = day;
            setK(day);
          }
          const st =
            el < lead + run + 400
              ? "grow"
              : el < lead + run + 4800
                ? "edge"
                : "end";
          if (st !== lastStage) {
            lastStage = st;
            setStage(st);
            if (st === "edge" && data.perimeter) {
              m.setPaintProperty("fg-per", "line-opacity", 1);
              m.setPaintProperty("fg-per-glow", "line-opacity", 0.7);
            }
          }
        },
        ctx.tier === "low" ? 120 : 70,
      );
      const done = setTimeout(() => ctx.done(), 1000);
      return () => {
        clearInterval(tick);
        clearTimeout(done);
      };
    },
    [data, days, colors, dayMs],
  );

  if (!data) return <div className={s.root} />;
  if (!data.fire)
    return (
      <div className={s.root}>
        <p className={s.empty}>
          No large active wildfire is burning right now.
        </p>
      </div>
    );
  const f = data.fire;
  const d = days[k];
  const wind = data.wind.find((x) => x.day === d);
  const shownAcres = stage === "grow" ? (acres[k] ?? 0) : f.acres;

  return (
    <div className={s.root} data-portrait={ctx.portrait || undefined}>
      <header className={s.head}>
        <span>Wildfire Growth Map</span>
        <b>{f.name}</b>
        <em>
          {f.county ? `${f.county} County, ` : ""}
          {f.state}
          {f.started &&
            ` · started ${new Date(f.started).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`}
        </em>
      </header>
      <section className={s.stats}>
        {d && (
          <div className={s.day} key={d}>
            <span>
              Day {k + 1} of {days.length}
            </span>
            <b>{dayLabel(d)}</b>
          </div>
        )}
        <div>
          <span>Acres burned</span>
          <b>{shownAcres.toLocaleString("en-US")}</b>
        </div>
        {wind?.from != null && stage === "grow" && (
          <div className={s.wind}>
            <i style={{ transform: `rotate(${(wind.from + 180) % 360}deg)` }}>
              ➤
            </i>
            <span>
              Wind from the {compass(wind.from)}
              {wind.mph != null && `, gusts to ${Math.round(wind.mph)} mph`}
            </span>
          </div>
        )}
        {stage !== "grow" && (
          <div>
            <span>Contained</span>
            <b>
              {f.contained != null
                ? `${Math.round(f.contained)}%`
                : "Not reported"}
            </b>
          </div>
        )}
      </section>
      <ul className={s.key}>
        <li data-k="front">Burning that day (satellite)</li>
        <li data-k="scar">Burned earlier</li>
        {data.perimeter && <li data-k="edge">Official perimeter (NIFC)</li>}
      </ul>
      {stage === "edge" && (
        <section className={s.caption}>
          The official fire perimeter today
          {f.personnel
            ? ` · ${f.personnel.toLocaleString("en-US")} people working the fire`
            : ""}
        </section>
      )}
      {stage === "end" && (
        <div className={s.end}>
          <span>{f.name}</span>
          <b>{f.acres.toLocaleString("en-US")} acres</b>
          <em>
            {f.contained != null
              ? `${Math.round(f.contained)}% contained`
              : "Containment not reported"}
            {f.cause ? ` · cause: ${f.cause.toLowerCase()}` : ""}
          </em>
          <small>
            Official updates: inciweb.wildfire.gov · weather.sswx.space
          </small>
        </div>
      )}
      <span className={s.note}>
        Daily growth from VIIRS satellite fire detections (NASA FIRMS); acres
        and containment from NIFC.
      </span>
    </div>
  );
}
