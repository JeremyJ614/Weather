"use client";

import { useState } from "react";
import { Preload } from "./Preload";
import { pick } from "@/lib/colors/pick";
import { tileTemplate } from "@/features/replay/radar/source";
import {
  ALL_BOX,
  LAKES,
  THRESHOLD_C,
  cToF,
  type LakeTemp,
  type SnowTown,
} from "@/lib/lakefx/core";
import { lakefxDef } from "@/lib/lakefx/style";
import { tvc } from "@/lib/tv/colors";
import {
  useColors,
  useFeed,
  useMapScene,
  useScene,
  heldFrame,
  sourceReady,
  waitSources,
} from "../core";
import s from "./LakeEffect.module.css";

type LakeFx = {
  lakes: LakeTemp[];
  towns: SnowTown[];
  sat: { start: number; end: number };
  radarEnd: number;
};
type Stage = "sat" | "radar" | "bars" | "card" | "end";

const GIBS = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best";
const SAT_STEP = 20 * 60_000;
const RADAR_STEP = 10 * 60_000;

/** A square around a town, `km` across. */
function square(lat: number, lon: number, km: number) {
  const dy = km / 2 / 111;
  const dx = dy / Math.cos((lat * Math.PI) / 180);
  return [
    [
      [lon - dx, lat - dy],
      [lon + dx, lat - dy],
      [lon + dx, lat + dy],
      [lon - dx, lat + dy],
      [lon - dx, lat - dy],
    ],
  ];
}

/**
 * Lake Effect From Space (W4-14): visible satellite (GOES East, NASA GIBS) loops the cloud
 * streets streaming off the Great Lakes in the last good daylight, cross fades into the radar's
 * snow bands, then the two day snow totals rise as 3D bars on the towns that got them, a card
 * sets each lake's water against the air a mile up, and an end card names the snowiest town.
 */
export default function LakeEffect() {
  const ctx = useScene();
  const colors = useColors();
  const { data } = useFeed<LakeFx>("/api/tv/lakefx", 900_000);
  const lakeId = String(ctx.opt.lake ?? "all");
  const pace = Number(ctx.opt.pace ?? 1);
  const showCard = ctx.opt.card !== "off";
  const [stage, setStage] = useState<Stage>("sat");
  const [clock, setClock] = useState<number | null>(null);
  const [grow, setGrow] = useState(0);
  const [pre, setPre] = useState({ n: 0, of: 0, up: false });

  const lake = LAKES.find((l) => l.id === lakeId);
  const box = lake?.box ?? ALL_BOX;
  const towns = (data?.towns ?? [])
    .filter(
      (t) =>
        t.lon >= box[0] &&
        t.lon <= box[2] &&
        t.lat >= box[1] &&
        t.lat <= box[3],
    )
    .slice(0, 8);

  useMapScene(
    (kit) => {
      if (!data) return;
      const m = kit.m as unknown as {
        setPaintProperty: (id: string, k: string, v: unknown) => void;
        getSource: (id: string) => { setData: (d: object) => void } | undefined;
      };
      const sats: number[] = [];
      for (let t = data.sat.start; t <= data.sat.end; t += SAT_STEP)
        sats.push(t);
      const radars: number[] = [];
      for (
        let t = data.radarEnd - 12 * RADAR_STEP;
        t <= data.radarEnd;
        t += RADAR_STEP
      )
        radars.push(t);
      const satIds = sats.map((t, j) => {
        const id = `lfx-s${j}`;
        kit.src(id, {
          type: "raster",
          tiles: [
            `${GIBS}/GOES-East_ABI_Band2_Red_Visible_1km/default/${new Date(t).toISOString().slice(0, 19)}Z/GoogleMapsCompatible_Level7/{z}/{y}/{x}.png`,
          ],
          tileSize: 256,
          maxzoom: 7,
        });
        kit.layer({
          id,
          type: "raster",
          source: id,
          paint: {
            "raster-opacity": j === 0 ? 1 : 0,
            "raster-fade-duration": 0,
            "raster-contrast": 0.3,
            "raster-brightness-min": 0.04,
          },
        });
        return id;
      });
      const radarIds = radars.map((t, j) => {
        const id = `lfx-r${j}`;
        kit.src(id, {
          type: "raster",
          tiles: [tileTemplate(Math.floor(t / 1000))],
          tileSize: 256,
          maxzoom: 10,
        });
        kit.layer({
          id,
          type: "raster",
          source: id,
          paint: { "raster-opacity": 0, "raster-fade-duration": 0 },
        });
        return id;
      });

      // Snow total bars and their labels.
      const maxIn = Math.max(1, ...towns.map((t) => t.inch));
      const span = Math.max(box[2] - box[0], (box[3] - box[1]) * 1.4);
      const width = Math.max(8, span * 2.6);
      const tall = span * 13000;
      const bars = (f: number) => ({
        type: "FeatureCollection",
        features: towns.map((t, i) => ({
          type: "Feature",
          properties: {
            h: Math.max(400, (t.inch / maxIn) * tall * f),
            top: i === 0 ? 1 : 0,
          },
          geometry: {
            type: "Polygon",
            coordinates: square(t.lat, t.lon, width),
          },
        })),
      });
      kit.src("lfx-bars", { type: "geojson", data: bars(0) });
      kit.layer({
        id: "lfx-bars",
        type: "fill-extrusion",
        source: "lfx-bars",
        paint: {
          "fill-extrusion-color": [
            "case",
            ["==", ["get", "top"], 1],
            pick(colors, "lakefx:top", lakefxDef("lakefx:top")),
            pick(colors, "lakefx:bar", lakefxDef("lakefx:bar")),
          ],
          "fill-extrusion-height": ["get", "h"],
          "fill-extrusion-opacity": 0.92,
        },
      });
      kit.src("lfx-lab", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: towns.map((t) => ({
            type: "Feature",
            properties: { label: `${t.name} ${t.inch}″` },
            geometry: { type: "Point", coordinates: [t.lon, t.lat] },
          })),
        },
      });
      kit.layer({
        id: "lfx-lab",
        type: "symbol",
        source: "lfx-lab",
        layout: {
          "text-field": ["get", "label"],
          "text-font": kit.bold(),
          "text-size": ctx.portrait ? 15 : 17,
          "text-offset": [0, 1.3],
          "text-anchor": "top",
          "text-allow-overlap": false,
        },
        paint: {
          "text-color": tvc(colors, "tv:text"),
          "text-halo-color": tvc(colors, "tv:ink"),
          "text-halo-width": 1.6,
          "text-opacity": 0,
        },
      });

      const cam = kit.fit(
        box,
        ctx.portrait ? { top: 0.2, bottom: 0.3 } : { top: 0.16, bottom: 0.14 },
      );
      kit.shot(cam, { ...cam, zoom: cam.zoom + 0.2 });

      const satMs = sats.length * 650 * pace;
      const fadeMs = 1300;
      const radarMs = radars.length * 430 * pace;
      const barMs = towns.length ? 5200 * pace : 2200;
      const cardMs = showCard ? 5200 : 0;
      const tSat = 900;
      const tRadar = tSat + satMs;
      const tBars = tRadar + fadeMs + radarMs;
      const tCard = tBars + barMs;
      const tEnd = tCard + cardMs;
      const shown = new Map<string, number>();
      const set = (id: string, o: number) => {
        const v = Math.round(o * 40) / 40;
        if (shown.get(id) === v) return;
        shown.set(id, v);
        m.setPaintProperty(id, "raster-opacity", v);
      };
      // A frame whose tiles are still coming holds the last full picture instead of a gap.
      const ready = new Map<string, boolean>();
      const loop = (ids: string[], f: number, k = 1) => {
        const ok = ids.map((id) => {
          if (!ready.get(id)) ready.set(id, sourceReady(kit.m, id));
          return ready.get(id)!;
        });
        const h = heldFrame(ok, f);
        const frac = Math.min(1, h.frac * 2.2);
        ids.forEach((id, j) =>
          set(id, k * (j === h.a ? 1 : j === h.next ? frac : 0)),
        );
      };
      let lastStage: Stage = "sat";
      let lastGrow = -1;
      let lastClock = 0;
      let pitched = false;
      let tick = 0;
      let done = 0;
      const begin = () => {
        const t0 = performance.now();
        tick = window.setInterval(
          () => {
            const el = performance.now() - t0;
            let st: Stage = "sat";
            if (el < tRadar) {
              const f = Math.max(0, ((el - tSat) / satMs) * (sats.length - 1));
              loop(satIds, Math.min(sats.length - 1, f));
              const c = sats[Math.min(sats.length - 1, Math.round(f))];
              if (c !== lastClock) setClock((lastClock = c));
            } else {
              st =
                el < tBars
                  ? "radar"
                  : el < tCard
                    ? "bars"
                    : el < tEnd
                      ? "card"
                      : "end";
              const fade = Math.min(1, (el - tRadar) / fadeMs);
              // The satellite dims under the radar but stays as the backdrop.
              loop(satIds, sats.length - 1, 1 - fade * 0.55);
              const f = Math.max(
                0,
                ((el - tRadar - fadeMs * 0.4) / radarMs) * (radars.length - 1),
              );
              loop(radarIds, Math.min(radars.length - 1, f), fade);
              if (st === "radar") {
                const c = radars[Math.min(radars.length - 1, Math.round(f))];
                if (c !== lastClock) setClock((lastClock = c));
              }
            }
            if (st === "bars" || st === "card" || st === "end") {
              const g = Math.min(1, (el - tBars) / (barMs * 0.75));
              const eased = 1 - Math.pow(1 - g, 3);
              const r = Math.round(eased * 60) / 60;
              if (r !== lastGrow) {
                lastGrow = r;
                m.getSource("lfx-bars")?.setData(bars(r));
                m.setPaintProperty("lfx-lab", "text-opacity", r > 0.6 ? 1 : 0);
                setGrow(r);
              }
              if (!pitched && !ctx.calm) {
                pitched = true;
                kit.m.easeTo({
                  ...cam,
                  zoom: cam.zoom + 0.35,
                  pitch: ctx.tier === "high" ? 55 : 45,
                  bearing: -14,
                  duration: 2200,
                  essential: true,
                });
              }
            }
            if (st !== lastStage) {
              lastStage = st;
              setStage(st);
            }
          },
          ctx.tier === "low" ? 110 : 60,
        );
        done = window.setTimeout(() => ctx.done(), 1000);
      };
      // Every satellite and radar frame fills behind the veil first, so the loop never pops in late.
      const stop = waitSources(
        kit.m,
        [...satIds, ...radarIds],
        ctx.tier === "low" ? 60000 : 45000,
        (n, of, ready) => {
          setPre({ n, of, up: ready });
          if (ready) begin();
        },
      );
      return () => {
        stop();
        clearInterval(tick);
        clearTimeout(done);
      };
    },
    [data, lakeId, pace, showCard, colors],
  );

  if (!data) return <div className={s.root} />;
  const warm = pick(colors, "lakefx:warm", lakefxDef("lakefx:warm"));
  const cold = pick(colors, "lakefx:cold", lakefxDef("lakefx:cold"));
  const go = pick(colors, "lakefx:go", lakefxDef("lakefx:go"));
  const when = clock
    ? new Date(clock).toLocaleString("en-US", {
        weekday: "short",
        hour: "numeric",
        minute: "2-digit",
        timeZone: "America/New_York",
      })
    : "";
  const rows = data.lakes.filter(
    (l) => (!lake || l.id === lake.id) && l.water != null && l.air != null,
  );
  const top = towns[0];

  return (
    <div
      className={s.root}
      data-portrait={ctx.portrait || undefined}
      style={{
        ["--warm" as string]: warm,
        ["--cold" as string]: cold,
        ["--go" as string]: go,
      }}
    >
      <Preload
        n={pre.n}
        of={pre.of}
        up={pre.up}
        label="Loading the view from space"
      />
      <header className={s.head}>
        <span>Lake Effect From Space</span>
        <b>{lake ? lake.name : "The Great Lakes"}</b>
      </header>
      {(stage === "sat" || stage === "radar") && (
        <section className={s.stage} key={stage}>
          <b>
            {stage === "sat"
              ? "Cloud streets stream off the lakes"
              : "Radar: the snow bands come ashore"}
          </b>
          <span>
            {stage === "sat"
              ? "GOES East visible satellite"
              : "Radar, last two hours"}
            {when && ` · ${when} ET`}
          </span>
        </section>
      )}
      {stage === "bars" &&
        (towns.length ? (
          <section className={s.stage} key="bars">
            <b>Snow piling up: two day totals</b>
            <span>Storm reports from spotters and the public</span>
          </section>
        ) : (
          <section className={s.stage} key="none">
            <b>No snow reports here in the last two days</b>
            <span>The bands above are what the radar sees now</span>
          </section>
        ))}
      {stage === "bars" && towns.length > 0 && (
        <ol className={s.list}>
          {towns.slice(0, 5).map((t, i) => (
            <li key={t.name + t.st} style={{ animationDelay: `${i * 160}ms` }}>
              <span>
                {t.name}, {t.st}
              </span>
              <b>{(t.inch * grow).toFixed(1)}″</b>
            </li>
          ))}
        </ol>
      )}
      {stage === "card" && (
        <section className={s.card}>
          <h3>Why the lakes make snow</h3>
          <p>
            When the water is about {THRESHOLD_C}°C (
            {Math.round((THRESHOLD_C * 9) / 5)}°F) warmer than the air a mile
            up, the lake feeds bands of snow.
          </p>
          <ul>
            {rows.map((l) => {
              const diff = l.water! - l.air!;
              return (
                <li key={l.id} data-go={diff >= THRESHOLD_C || undefined}>
                  <span className={s.name}>{l.name.replace("Lake ", "")}</span>
                  <em>
                    water {Math.round(cToF(l.water!))}° · air a mile up{" "}
                    {Math.round(cToF(l.air!))}°F
                  </em>
                  <span className={s.track}>
                    <span
                      className={s.fill}
                      style={{
                        transform: `scaleX(${Math.max(0.04, Math.min(1, diff / 25))})`,
                      }}
                    />
                    <span
                      className={s.mark}
                      style={{ left: `${(THRESHOLD_C / 25) * 100}%` }}
                    />
                  </span>
                  <b>{Math.round(diff)}°C apart</b>
                </li>
              );
            })}
          </ul>
          {rows.length === 0 && (
            <p>Lake temperatures are not reporting right now.</p>
          )}
        </section>
      )}
      {stage === "end" && (
        <div className={s.end}>
          <span>Lake effect, from space to your street</span>
          {top ? (
            <b>
              Most snow: {top.name}, {top.st} with {top.inch}″
            </b>
          ) : (
            <b>Watch the bands on live radar</b>
          )}
          <em>weather.sswx.space</em>
        </div>
      )}
    </div>
  );
}
