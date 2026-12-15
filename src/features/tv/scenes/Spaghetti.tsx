"use client";

import { useEffect, useMemo, useState } from "react";
import { pick } from "@/lib/colors/pick";
import { dataFetch, latest } from "@/lib/data/branch";
import {
  cityOdds,
  consensus,
  ribbon,
  smooth,
  type Odds,
  type SpagData,
  type TPt,
} from "@/lib/spaghetti/core";
import { spagDef } from "@/lib/spaghetti/style";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useMapScene, useScene } from "../core";
import s from "./Spaghetti.module.css";

type Lows = {
  cycle: string;
  storm: TPt[];
  members: { id: string; pts: TPt[] }[];
};

let memo: Promise<Lows | null> | null = null;
function useLows() {
  const [d, setD] = useState<Lows | null | undefined>(undefined);
  useEffect(() => {
    memo ??= latest()
      .then((l) =>
        l?.gefs
          ? dataFetch(l, "gefs/lows.json").then(
              (r) => r.json() as Promise<Lows>,
            )
          : null,
      )
      .catch(() => null);
    let on = true;
    memo.then((x) => on && setD(x));
    return () => {
      on = false;
    };
  }, []);
  return d;
}

const runStart = (cycle: string) =>
  Date.UTC(
    +cycle.slice(0, 4),
    +cycle.slice(4, 6) - 1,
    +cycle.slice(6, 8),
    +cycle.slice(8, 10),
  );
const when = (ms: number) =>
  new Date(ms).toLocaleString("en-US", {
    weekday: "short",
    hour: "numeric",
    timeZone: "America/New_York",
  });

/**
 * Spaghetti Storm Track (W4-16): every GEFS member draws its own path for the storm one after
 * another, a tangle of color, then the consensus ribbon (as wide as the members' spread) and the
 * bold mean track with its times land on top, a card gives the cities' odds of the center
 * passing close and the spread in arrival time, and an end card. Uses the strongest active NHC
 * storm when there is one (from NHC's a-deck), otherwise the GEFS winter low to watch.
 */
export default function Spaghetti() {
  const ctx = useScene();
  const colors = useColors();
  const pace = Number(ctx.opt.pace ?? 1);
  const want = String(ctx.opt.kind ?? "auto");
  const { data: trop } = useFeed<{ storm: SpagData | null }>(
    "/api/tv/spaghetti",
    1_800_000,
  );
  const lows = useLows();
  const [stage, setStage] = useState<"draw" | "mean" | "odds" | "end">("draw");
  const [drawn, setDrawn] = useState(0);
  const [cities, setCities] = useState<
    [number, number, number, string, string][] | null
  >(null);
  useEffect(() => {
    let on = true;
    import("@/data/us-cities.json").then(
      (m) =>
        on &&
        setCities(
          (m.default as [number, number, number, string, string][]).slice(
            0,
            400,
          ),
        ),
    );
    return () => {
      on = false;
    };
  }, []);

  const data = useMemo<SpagData | null>(() => {
    const winter: SpagData | null =
      lows && lows.members.length
        ? {
            kind: "winter",
            name: "The storm to watch",
            cycle: lows.cycle,
            members: lows.members,
          }
        : null;
    if (want === "winter") return winter;
    if (want === "tropical") return trop?.storm ?? null;
    return trop?.storm ?? winter;
  }, [lows, trop, want]);

  const { mean, spread } = useMemo(
    () => (data ? consensus(data.members) : { mean: [], spread: [] }),
    [data],
  );
  const radius = data?.kind === "tropical" ? 120 : 320;
  const odds = useMemo<Odds[]>(
    () => (data && cities ? cityOdds(data.members, cities, radius, 5) : []),
    [data, cities, radius],
  );

  useMapScene(
    (kit) => {
      if (!data || mean.length < 2) return;
      const m = kit.m as unknown as {
        setPaintProperty: (id: string, k: string, v: unknown) => void;
        getSource: (id: string) => { setData: (d: object) => void } | undefined;
      };
      const lines = data.members.map((mm) => smooth(mm.pts, 8));
      const t0run = runStart(data.cycle);
      let w = 180;
      let so = 90;
      let e = -180;
      let n = -90;
      for (const l of lines)
        for (const [lon, lat] of l) {
          w = Math.min(w, lon);
          e = Math.max(e, lon);
          so = Math.min(so, lat);
          n = Math.max(n, lat);
        }
      const padX = Math.max(1.5, (e - w) * 0.12);
      const padY = Math.max(1, (n - so) * 0.12);
      const pal = Array.from({ length: 6 }, (_, i) =>
        pick(colors, `spag:${i}`, spagDef(`spag:${i}`)),
      );
      const meanC = pick(colors, "spag:mean", spagDef("spag:mean"));
      const ribC = pick(colors, "spag:ribbon", spagDef("spag:ribbon"));
      const empty = { type: "FeatureCollection", features: [] };
      kit.src("spg-rib", { type: "geojson", data: empty });
      kit.layer({
        id: "spg-rib",
        type: "fill",
        source: "spg-rib",
        paint: { "fill-color": ribC, "fill-opacity": 0 },
      });
      kit.src("spg-m", { type: "geojson", data: empty });
      kit.layer({
        id: "spg-glow",
        type: "line",
        source: "spg-m",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": ["get", "c"],
          "line-width": ctx.portrait ? 6 : 8,
          "line-blur": 6,
          "line-opacity": ["*", 0.35, ["get", "o"]],
        },
      });
      kit.layer({
        id: "spg-m",
        type: "line",
        source: "spg-m",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": ["get", "c"],
          "line-width": ctx.portrait ? 1.8 : 2.2,
          "line-opacity": ["get", "o"],
        },
      });
      kit.src("spg-mean", { type: "geojson", data: empty });
      kit.layer({
        id: "spg-mean-glow",
        type: "line",
        source: "spg-mean",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": ribC,
          "line-width": 16,
          "line-blur": 10,
          "line-opacity": 0.7,
        },
      });
      kit.layer({
        id: "spg-mean",
        type: "line",
        source: "spg-mean",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": meanC, "line-width": 5 },
      });
      kit.src("spg-t", { type: "geojson", data: empty });
      kit.layer({
        id: "spg-t",
        type: "circle",
        source: "spg-t",
        paint: {
          "circle-radius": 5,
          "circle-color": meanC,
          "circle-stroke-color": tvc(colors, "tv:ink"),
          "circle-stroke-width": 2,
        },
      });
      kit.layer({
        id: "spg-tl",
        type: "symbol",
        source: "spg-t",
        layout: {
          "text-field": ["get", "label"],
          "text-font": kit.bold(),
          "text-size": ctx.portrait ? 14 : 16,
          "text-offset": [0, 1.1],
          "text-anchor": "top",
        },
        paint: {
          "text-color": tvc(colors, "tv:text"),
          "text-halo-color": tvc(colors, "tv:ink"),
          "text-halo-width": 1.5,
        },
      });

      const cam = kit.fit(
        [w - padX, so - padY, e + padX, n + padY],
        ctx.portrait
          ? { top: 0.2, bottom: 0.3 }
          : { top: 0.17, bottom: 0.14, right: 0.22 },
      );
      kit.shot(
        { ...cam, zoom: cam.zoom - 0.2 },
        { ...cam, zoom: cam.zoom + 0.15 },
      );

      const each = 170 * pace;
      const grow = 420 * pace;
      const lead = 800;
      const drawEnd = lead + each * (lines.length - 1) + grow;
      const tMean = drawEnd + 700;
      const meanMs = 1800 * pace;
      const tOdds = tMean + meanMs + 1200;
      const tEnd = tOdds + 4800;
      const meanLine = smooth(mean, 8);
      const rib = ribbon(mean, spread, data.kind === "tropical" ? 40 : 80);
      const ticks = mean.filter(
        (p, i) => i === 0 || p[0] % 24 === 0 || i === mean.length - 1,
      );

      let last = "";
      let lastDrawn = -1;
      let lastStage = "draw";
      const t0 = performance.now();
      const tick = setInterval(
        () => {
          const el = performance.now() - t0;
          // Members, each growing along its path in turn; they dim once the mean arrives.
          const dim = el > tMean ? Math.max(0.35, 1 - (el - tMean) / 900) : 1;
          const feats = [];
          let count = 0;
          for (let i = 0; i < lines.length; i++) {
            const f = Math.min(1, Math.max(0, (el - lead - i * each) / grow));
            if (f <= 0) break;
            count++;
            const l = lines[i];
            const k = Math.max(2, Math.ceil(l.length * f));
            feats.push({
              type: "Feature",
              properties: { c: pal[i % pal.length], o: 0.85 * dim },
              geometry: {
                type: "LineString",
                coordinates: l.slice(0, k).map((p) => [p[0], p[1]]),
              },
            });
          }
          const key = `${count}|${Math.round(((el - lead) / each) * 4)}|${dim.toFixed(2)}`;
          if (key !== last && el < tMean + 1000) {
            last = key;
            m.getSource("spg-m")?.setData({
              type: "FeatureCollection",
              features: feats,
            });
          }
          if (count !== lastDrawn) {
            lastDrawn = count;
            setDrawn(count);
          }
          if (el > tMean) {
            const f = Math.min(1, (el - tMean) / meanMs);
            m.setPaintProperty("spg-rib", "fill-opacity", 0.28 * f);
            if (f < 1 || last !== "meanDone") {
              const k = Math.max(2, Math.ceil(meanLine.length * f));
              m.getSource("spg-mean")?.setData({
                type: "Feature",
                properties: {},
                geometry: {
                  type: "LineString",
                  coordinates: meanLine.slice(0, k).map((p) => [p[0], p[1]]),
                },
              });
              m.getSource("spg-rib")?.setData({
                type: "Feature",
                properties: {},
                geometry: { type: "Polygon", coordinates: [rib] },
              });
              const reach = meanLine[k - 1][2];
              m.getSource("spg-t")?.setData({
                type: "FeatureCollection",
                features: ticks
                  .filter((p) => p[0] <= reach)
                  .map((p) => ({
                    type: "Feature",
                    properties: { label: when(t0run + p[0] * 3600_000) },
                    geometry: { type: "Point", coordinates: [p[2], p[1]] },
                  })),
              });
              if (f >= 1) last = "meanDone";
            }
          }
          const st =
            el < tMean
              ? "draw"
              : el < tOdds
                ? "mean"
                : el < tEnd
                  ? "odds"
                  : "end";
          if (st !== lastStage) {
            lastStage = st;
            setStage(st);
          }
        },
        ctx.tier === "low" ? 110 : 60,
      );
      const done = setTimeout(() => ctx.done(), 900);
      return () => {
        clearInterval(tick);
        clearTimeout(done);
      };
    },
    [data, mean, spread, colors, pace],
  );

  if (lows === undefined && !trop) return <div className={s.root} />;
  if (!data)
    return (
      <div className={s.root}>
        <p className={s.empty}>
          No storm to track right now: the ensemble has no well defined low over
          the US and the tropics are quiet.
        </p>
      </div>
    );

  const t0run = runStart(data.cycle);
  const range = (o: Odds) =>
    o.first === o.last
      ? when(t0run + o.first * 3600_000)
      : `${when(t0run + o.first * 3600_000)} to ${when(t0run + o.last * 3600_000)}`;
  const deep =
    data.kind === "winter" && mean.length
      ? Math.round(Math.min(...mean.map((p) => p[3])))
      : null;
  const peak =
    data.kind === "tropical" && mean.length
      ? Math.round(Math.max(...mean.map((p) => p[3])))
      : null;

  return (
    <div className={s.root} data-portrait={ctx.portrait || undefined}>
      <header className={s.head}>
        <span>Spaghetti Storm Track</span>
        <b>{data.name}</b>
        <em>
          GEFS {data.cycle.slice(8, 10)}Z run,{" "}
          {new Date(t0run).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            timeZone: "UTC",
          })}
        </em>
      </header>
      <section className={s.count}>
        <b>{drawn}</b>
        <span>of {data.members.length} ensemble members</span>
      </section>
      {stage === "draw" && (
        <section className={s.caption}>
          Each line is one run of the model with slightly different starting
          weather
        </section>
      )}
      {stage === "mean" && (
        <section className={s.caption} key="mean">
          The bold line is the consensus; the ribbon shows how far the members
          spread
          {deep != null && ` · lowest pressure about ${deep} mb`}
          {peak != null && ` · peak winds about ${peak} kt`}
        </section>
      )}
      {(stage === "odds" || stage === "end") && odds.length > 0 && (
        <section className={s.odds} data-out={stage === "end" || undefined}>
          <h3>
            Odds the center passes within{" "}
            {data.kind === "tropical" ? "75" : "200"} miles
          </h3>
          <ol>
            {odds.map((o, i) => (
              <li
                key={o.name + o.st}
                style={{ animationDelay: `${i * 140}ms` }}
              >
                <span>
                  {o.name}, {o.st}
                </span>
                <i>
                  <u style={{ transform: `scaleX(${o.pct / 100})` }} />
                </i>
                <b>{o.pct}%</b>
                <em>{range(o)} ET</em>
              </li>
            ))}
          </ol>
        </section>
      )}
      {stage === "end" && (
        <div className={s.end}>
          <span>Many runs, one forecast</span>
          <b>
            {data.members.length} paths for{" "}
            {data.name.toLowerCase().startsWith("the")
              ? data.name.toLowerCase()
              : data.name}
          </b>
          {odds[0] && (
            <em>
              Best odds: {odds[0].name}, {odds[0].st} at {odds[0].pct}%
            </em>
          )}
          <small>weather.sswx.space</small>
        </div>
      )}
    </div>
  );
}
