"use client";

import { useEffect, useMemo, useState } from "react";
import { nearestSites } from "@/features/replay/radar/level2/sites";
import { tileTemplate } from "@/features/replay/radar/source";
import { pick } from "@/lib/colors/pick";
import type { Fix, Meet } from "@/lib/chasereplay/core";
import { chaseRDef } from "@/lib/chasereplay/style";
import { tvc } from "@/lib/tv/colors";
import {
  useColors,
  useFeed,
  useMapScene,
  useScene,
  waitSources,
} from "../core";
import { Preload } from "./Preload";
import s from "./ChaseDayReplay.module.css";

type Chase = {
  title: string;
  day: string;
  tz: string;
  T0: number;
  miles: number;
  tornadoes: number;
  strongest: string | null;
  track: Fix[];
  torn: {
    name: string;
    ef: string;
    start: number;
    end: number;
    coords: [number, number][];
  }[];
  meets: Meet[];
};

const RUN: Record<string, number> = {
  xshort: 10000,
  short: 14000,
  normal: 19000,
  long: 25000,
  xlong: 32000,
};
const LEAD = 900;
/** IEM's picture carries a 36 px title band over the top of the map. */
const BAND = 36;

/** YYYYMMDDHHMM (UTC) of the five minute scan holding a moment. */
const stampOf = (ms: number) => {
  const d = new Date(Math.floor(ms / 300_000) * 300_000);
  const p = (k: number) => String(k).padStart(2, "0");
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}`;
};
const efOf = (ef: string) => Number(/\d/.exec(ef)?.[0] ?? -1);

/** The radar picture around a point, the national mosaic or one site's storm-relative velocity. */
const picUrl = (
  ms: number,
  lat: number,
  lon: number,
  w: number,
  h: number,
  site?: string,
  dx = 0.9,
  dy = 0.6,
) =>
  `/api/tv/stormcard/radar?ts=${stampOf(ms)}&bbox=${(lon - dx).toFixed(2)},${(lat - dy).toFixed(2)},${(lon + dx).toFixed(2)},${(lat + dy).toFixed(2)}&w=${w}&h=${h}${site ? `&site=${site}` : ""}`;

/** The picture with its title band cut off, as a blob URL a map image source can take. */
async function cropped(url: string): Promise<string | null> {
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    const bm = await createImageBitmap(await r.blob());
    const c = document.createElement("canvas");
    c.width = bm.width;
    c.height = bm.height - BAND;
    c.getContext("2d")!.drawImage(bm, 0, -BAND);
    const b = await new Promise<Blob | null>((ok) => c.toBlob(ok));
    return b ? URL.createObjectURL(b) : null;
  } catch {
    return null;
  }
}

/** A small glowing car seen from above, for the head of the route. */
function carImage(body: string, glass: string) {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  g.translate(32, 32);
  g.shadowColor = body;
  g.shadowBlur = 14;
  g.fillStyle = body;
  g.beginPath();
  g.roundRect(-11, -20, 22, 40, 8);
  g.fill();
  g.shadowBlur = 0;
  g.fillStyle = glass;
  g.beginPath();
  g.roundRect(-8, -12, 16, 9, 3);
  g.fill();
  g.beginPath();
  g.roundRect(-8, 8, 16, 6, 3);
  g.fill();
  return g.getImageData(0, 0, 64, 64);
}

/**
 * Chase Day Replay (W4-25): the owner's chase from their Chase Log. The route draws across the
 * map behind a car, archived radar plays in step with the drive, tornadoes of the day trace in as
 * they touched down, each intercept pops a picture in picture radar view of the storm, the clock
 * slows near the intercepts, and a stats card ends it. Home never shows: the first and last five
 * miles of the drive are cut on the server.
 */
export default function ChaseDayReplay() {
  const ctx = useScene();
  const colors = useColors();
  const day = String(ctx.opt.day ?? "");
  const run = RUN[String(ctx.opt.pace ?? "normal")] ?? RUN.normal;
  const follow = ctx.opt.camera === "follow";
  const pics = ctx.opt.pics !== "off";
  const mapRadar = ctx.opt.maprad !== "off";
  const velo = ctx.opt.velo !== "off";
  const hold = pics ? Number(ctx.opt.hold ?? 2.5) * 1000 : 0;
  const [pre, setPre] = useState({ n: 0, of: 0, up: false });
  const [phase, setPhase] = useState<string | null>(null);
  const { data } = useFeed<{ chase: Chase | null }>(
    `/api/tv/chase-replay${day ? `?day=${day}` : ""}`,
    900_000,
  );
  const c = data?.chase ?? null;
  const [at, setAt] = useState(0);
  const [meet, setMeet] = useState<Meet | null>(null);
  const [end, setEnd] = useState(false);

  // Video time to chase time, slowed around each intercept.
  const warp = useMemo(() => {
    if (!c || c.track.length < 2) return null;
    const a = c.track[0][0];
    const z = c.track[c.track.length - 1][0];
    const N = 400;
    const ts = Array.from({ length: N + 1 }, (_, i) => a + ((z - a) * i) / N);
    const wt = ts.map(
      (t) =>
        1 +
        c.meets.reduce(
          (s2, m) => s2 + 3 * Math.exp(-(((t - m.at) / 1500) ** 2)),
          0,
        ),
    );
    const cum = [0];
    for (let i = 1; i <= N; i++) cum.push(cum[i - 1] + (wt[i] + wt[i - 1]) / 2);
    const tot = cum[N];
    return (f: number) => {
      const goal = f * tot;
      let i = 0;
      while (i < N && cum[i + 1] < goal) i++;
      const fr =
        cum[i + 1] > cum[i] ? (goal - cum[i]) / (cum[i + 1] - cum[i]) : 0;
      return ts[i] + (ts[Math.min(N, i + 1)] - ts[i]) * fr;
    };
  }, [c]);

  // The strongest tornado's time on the ground, read in storm-relative velocity (fix list 14).
  const strong = useMemo(() => {
    if (!c || !velo || !c.torn.length) return null;
    const best = [...c.torn].sort(
      (x, y) => efOf(y.ef) - efOf(x.ef) || y.end - y.start - (x.end - x.start),
    )[0];
    if (!best?.coords.length) return null;
    const mid = best.coords[Math.floor(best.coords.length / 2)];
    const site = nearestSites(mid[1], mid[0], 1)[0];
    if (!site || !/^K[A-Z]{3}$/.test(site.id)) return null;
    const pad = Math.max(0, 900 - (best.end - best.start)) / 2;
    const from = best.start - pad;
    const to = best.end + pad;
    const n = Math.min(6, Math.max(2, Math.round((to - from) / 300)));
    const frames = Array.from(
      { length: n },
      (_, j) => (c.T0 + from + ((to - from) * j) / (n - 1)) * 1000,
    );
    return {
      name: best.name,
      ef: best.ef,
      from,
      to,
      lat: mid[1],
      lon: mid[0],
      site: site.id.slice(1),
      siteName: site.name,
      frames,
    };
  }, [c, velo]);

  // The intercept pictures load before the drive starts.
  useEffect(() => {
    if (!c || !pics) return;
    for (const m of c.meets) {
      const img = new Image();
      img.src = picUrl((c.T0 + m.at) * 1000, m.lat, m.lon, 720, 516);
    }
  }, [c, pics]);

  useMapScene(
    (kit) => {
      if (!c || !warp || c.track.length < 2) return;
      let gone = false;
      const m = kit.m as unknown as {
        setPaintProperty: (id: string, k: string, v: unknown) => void;
        getSource: (id: string) => { setData: (d: object) => void } | undefined;
        jumpTo: (o: object) => void;
      };
      const route = pick(colors, "chaser:route", chaseRDef("chaser:route"));
      const torn = pick(colors, "chaser:torn", chaseRDef("chaser:torn"));
      const ring = pick(colors, "chaser:meet", chaseRDef("chaser:meet"));
      const a = c.track[0][0];
      const z = c.track[c.track.length - 1][0];

      // Radar frames through the drive (at most 24), each its own layer.
      const step = Math.max(1200, Math.ceil((z - a) / 24 / 300) * 300);
      const frames: number[] = [];
      if (mapRadar) for (let t = a; t <= z + 1; t += step) frames.push(t);
      const radar = frames.map((t, j) => {
        const id = `cdr-r${j}`;
        kit.src(id, {
          type: "raster",
          tiles: [tileTemplate(c.T0 + t)],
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

      // Storm-relative velocity frames over the strongest tornado, cut free of their title band.
      const vel: string[] = [];
      const blobs: string[] = [];
      const velBox = strong
        ? (() => {
            const dx = 1.5;
            const dy = 1.05;
            const n = strong.lat + dy - (2 * dy * BAND) / 516;
            return {
              dx,
              dy,
              coords: [
                [strong.lon - dx, n],
                [strong.lon + dx, n],
                [strong.lon + dx, strong.lat - dy],
                [strong.lon - dx, strong.lat - dy],
              ],
            };
          })()
        : null;
      const velReady =
        strong && velBox
          ? Promise.all(
              strong.frames.map(async (ms, j) => {
                const url = await cropped(
                  picUrl(
                    ms,
                    strong.lat,
                    strong.lon,
                    720,
                    516,
                    strong.site,
                    velBox.dx,
                    velBox.dy,
                  ),
                );
                if (!url) return;
                blobs.push(url);
                if (gone) return;
                const id = `cdr-v${j}`;
                kit.src(id, { type: "image", url, coordinates: velBox.coords });
                kit.layer(
                  {
                    id,
                    type: "raster",
                    source: id,
                    paint: { "raster-opacity": 0, "raster-fade-duration": 0 },
                  },
                  "cdr-all",
                );
                vel[j] = id;
              }),
            )
          : Promise.resolve();

      const line = (pts: [number, number][]) => ({
        type: "Feature",
        properties: {},
        geometry: { type: "LineString", coordinates: pts },
      });
      kit.src("cdr-all", {
        type: "geojson",
        data: line(c.track.map((f) => [f[2], f[1]])),
      });
      kit.layer({
        id: "cdr-all",
        type: "line",
        source: "cdr-all",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": route,
          "line-width": 2,
          "line-opacity": 0.22,
          "line-dasharray": [1, 2],
        },
      });
      kit.src("cdr-torn", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      kit.layer({
        id: "cdr-torn-glow",
        type: "line",
        source: "cdr-torn",
        layout: { "line-cap": "round" },
        paint: {
          "line-color": torn,
          "line-width": 12,
          "line-blur": 8,
          "line-opacity": 0.6,
        },
      });
      kit.layer({
        id: "cdr-torn",
        type: "line",
        source: "cdr-torn",
        layout: { "line-cap": "round" },
        paint: { "line-color": torn, "line-width": 3.5 },
      });
      kit.src("cdr-done", { type: "geojson", data: line([]) });
      kit.layer({
        id: "cdr-glow",
        type: "line",
        source: "cdr-done",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": route,
          "line-width": 12,
          "line-blur": 9,
          "line-opacity": 0.55,
        },
      });
      kit.layer({
        id: "cdr-done",
        type: "line",
        source: "cdr-done",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": route, "line-width": 4 },
      });
      kit.src("cdr-meet", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      kit.layer({
        id: "cdr-meet",
        type: "circle",
        source: "cdr-meet",
        paint: {
          "circle-radius": ["get", "r"],
          "circle-color": ring,
          "circle-opacity": 0,
          "circle-stroke-color": ring,
          "circle-stroke-width": 3,
          "circle-stroke-opacity": ["get", "o"],
        },
      });
      kit.image("cdr-car", carImage(route, tvc(colors, "tv:ink")));
      kit.src("cdr-car", { type: "geojson", data: line([]) });
      kit.layer({
        id: "cdr-car",
        type: "symbol",
        source: "cdr-car",
        layout: {
          "icon-image": "cdr-car",
          "icon-size": ctx.portrait ? 0.55 : 0.65,
          "icon-rotate": ["get", "b"],
          "icon-rotation-alignment": "map",
          "icon-allow-overlap": true,
        },
      });

      let w = 180;
      let so = 90;
      let e = -180;
      let n = -90;
      for (const f of c.track) {
        w = Math.min(w, f[2]);
        e = Math.max(e, f[2]);
        so = Math.min(so, f[1]);
        n = Math.max(n, f[1]);
      }
      const cam = kit.fit(
        [w - 0.25, so - 0.2, e + 0.25, n + 0.2],
        ctx.portrait
          ? { top: 0.2, bottom: 0.3 }
          : { top: 0.16, bottom: 0.14, right: 0.3 },
      );
      if (!follow) kit.shot(cam, { ...cam, zoom: cam.zoom + 0.2 });

      const pos = (t: number) => {
        let i = 0;
        while (i < c.track.length - 2 && c.track[i + 1][0] < t) i++;
        const p = c.track[i];
        const q = c.track[i + 1];
        const f =
          q[0] > p[0]
            ? Math.max(0, Math.min(1, (t - p[0]) / (q[0] - p[0])))
            : 0;
        const lat = p[1] + (q[1] - p[1]) * f;
        const lon = p[2] + (q[2] - p[2]) * f;
        const b =
          (Math.atan2(
            (q[2] - p[2]) * Math.cos((p[1] * Math.PI) / 180),
            q[1] - p[1],
          ) *
            180) /
          Math.PI;
        return { i, lat, lon, b };
      };
      const shown = new Map<string, number>();
      let lastMeet = -1;
      let lastAt = -1;
      let lastPhase = false;
      let ended = false;
      // Each intercept holds the drive while its picture shows; the drive shortens to keep the clip.
      const drive = Math.max(run * 0.6, run - hold * c.meets.length);
      let t0 = 0;
      let paused = 0;
      let holdTill = 0;
      const held = new Set<number>();
      let tick = 0;
      let done = 0;
      const step2 = () => {
        const now = performance.now();
        if (now < holdTill) return;
        if (holdTill) {
          paused += now - holdTill;
          holdTill = 0;
        }
        const el = now - t0 - paused - LEAD;
        const f = Math.max(0, Math.min(1, el / drive));
        const t = warp(f);
        const p = pos(t);
        m.getSource("cdr-done")?.setData(
          line([
            ...c.track
              .slice(0, p.i + 1)
              .map((x) => [x[2], x[1]] as [number, number]),
            [p.lon, p.lat],
          ]),
        );
        m.getSource("cdr-car")?.setData({
          type: "Feature",
          properties: { b: p.b },
          geometry: { type: "Point", coordinates: [p.lon, p.lat] },
        });
        if (follow && !ctx.calm)
          m.jumpTo({
            center: [p.lon, p.lat],
            zoom: Math.max(cam.zoom + 1.6, 8.5),
            pitch: 45,
            bearing: 0,
          });
        // Tornadoes trace in while they are on the ground.
        m.getSource("cdr-torn")?.setData({
          type: "FeatureCollection",
          features: c.torn
            .filter((x) => x.start <= t && x.coords.length > 1)
            .map((x) => {
              const k = Math.max(
                2,
                Math.ceil(
                  x.coords.length *
                    Math.min(1, (t - x.start) / Math.max(60, x.end - x.start)),
                ),
              );
              return line(x.coords.slice(0, k));
            }),
        });
        // Rings pulse at each intercept for a moment of video time.
        m.getSource("cdr-meet")?.setData({
          type: "FeatureCollection",
          features: c.meets
            .filter((x) => t >= x.at && t - x.at < 2400)
            .map((x) => {
              const g = (t - x.at) / 2400;
              return {
                type: "Feature",
                properties: { r: 8 + g * 40, o: 1 - g },
                geometry: { type: "Point", coordinates: [x.lon, x.lat] },
              };
            }),
        });
        // Radar in step with the drive; storm-relative velocity while the strongest tornado is down.
        const inV =
          !!strong && vel.some(Boolean) && t >= strong.from && t <= strong.to;
        if (inV !== lastPhase) {
          lastPhase = inV;
          setPhase(inV && strong ? strong.siteName : null);
        }
        const fr = (t - a) / step;
        const j0 = Math.floor(fr);
        radar.forEach((id, j) => {
          const o =
            (inV ? 0.3 : 1) *
            (j === j0
              ? 0.78
              : j === j0 + 1
                ? Math.min(1, (fr - j0) * 2) * 0.78
                : 0);
          const v = Math.round(o * 20) / 20;
          if (shown.get(id) === v) return;
          shown.set(id, v);
          m.setPaintProperty(id, "raster-opacity", v);
        });
        if (strong) {
          const vf =
            ((t - strong.from) / Math.max(1, strong.to - strong.from)) *
            (strong.frames.length - 1);
          vel.forEach((id, j) => {
            if (!id) return;
            const v = inV ? (j === Math.round(vf) ? 0.88 : 0) : 0;
            if (shown.get(id) === v) return;
            shown.set(id, v);
            m.setPaintProperty(id, "raster-opacity", v);
          });
        }
        const mi = c.meets.findIndex((x) => t >= x.at && t - x.at < 3600);
        if (mi !== lastMeet) {
          lastMeet = mi;
          setMeet(mi >= 0 && pics ? c.meets[mi] : null);
          if (mi >= 0 && hold && !held.has(mi)) {
            held.add(mi);
            holdTill = now + hold;
          }
        }
        const rounded = Math.round(t / 60) * 60;
        if (rounded !== lastAt) {
          lastAt = rounded;
          setAt(t);
        }
        if (!ended && el > drive + 1200) {
          ended = true;
          setEnd(true);
        }
      };
      // Every radar frame, on the map and in velocity, loads before the car leaves.
      let stopWait = () => {};
      const begin = () => {
        if (gone || t0) return;
        t0 = performance.now();
        tick = window.setInterval(step2, ctx.tier === "low" ? 110 : 60);
      };
      done = window.setTimeout(() => ctx.done(), 900);
      void velReady.then(() => {
        if (gone) return;
        stopWait = waitSources(
          kit.m,
          [...radar, ...vel.filter(Boolean)],
          ctx.tier === "low" ? 14000 : 10000,
          (n, of, ready) => {
            setPre({ n, of, up: ready });
            if (ready) begin();
          },
        );
      });
      return () => {
        gone = true;
        stopWait();
        clearInterval(tick);
        clearTimeout(done);
        blobs.forEach((u) => URL.revokeObjectURL(u));
      };
    },
    [c, warp, colors, run, follow, strong, mapRadar, pics, hold],
  );

  if (!data) return <div className={s.root} />;
  if (!c || c.track.length < 2)
    return (
      <div className={s.root}>
        <p className={s.empty}>
          No chase to replay yet. Add one in your Chase Log.
        </p>
      </div>
    );

  const clock = (
    sec: number,
    o: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" },
  ) =>
    new Date((c.T0 + sec) * 1000).toLocaleString("en-US", {
      timeZone: c.tz,
      ...o,
    });
  const a = c.track[0][0];
  const done = Math.max(
    0,
    Math.min(1, (at - a) / Math.max(1, c.track[c.track.length - 1][0] - a)),
  );
  const seen = c.meets.filter((x) => x.at <= at).length;
  const best = c.meets.reduce<Meet | null>(
    (b, x) => (!b || x.mi < b.mi ? x : b),
    null,
  );
  // Speed of the car over the last few fixes, for the dash.
  let mph = 0;
  {
    let i = 0;
    while (i < c.track.length - 2 && c.track[i + 1][0] < at) i++;
    const p = c.track[Math.max(0, i - 3)];
    const q = c.track[Math.min(c.track.length - 1, i + 1)];
    const km =
      Math.hypot(
        (q[2] - p[2]) * 111.32 * Math.cos((p[1] * Math.PI) / 180),
        (q[1] - p[1]) * 110.57,
      ) || 0;
    const hrs = (q[0] - p[0]) / 3600;
    mph = hrs > 0 ? Math.min(90, Math.round((km / hrs) * 0.6214)) : 0;
  }

  return (
    <div className={s.root} data-portrait={ctx.portrait || undefined}>
      <Preload n={pre.n} of={pre.of} up={pre.up} label="Loading the radar" />
      <i className={s.vignette} aria-hidden />
      {phase && strong && !end && (
        <div className={s.velo} key={strong.name}>
          <b>Storm-relative velocity</b>
          <span>
            {strong.ef} {strong.name} on the ground · {phase} radar
          </span>
          <em>Green blows toward the radar, red away: side by side is spin</em>
        </div>
      )}
      <header className={s.head}>
        <span>Chase Day Replay</span>
        <b>{c.title}</b>
        <em>
          {new Date(`${c.day}T12:00:00Z`).toLocaleDateString("en-US", {
            weekday: "long",
            month: "long",
            day: "numeric",
            year: "numeric",
            timeZone: "UTC",
          })}
        </em>
      </header>
      <section className={s.clock}>
        <b>{clock(at)}</b>
        <i style={{ transform: `scaleX(${done})` }} />
      </section>
      <section className={s.stats}>
        <div>
          <b>{Math.round(c.miles * done)}</b>
          <span>miles</span>
        </div>
        <div>
          <b>{mph}</b>
          <span>mph</span>
        </div>
        <div>
          <b>{seen}</b>
          <span>{seen === 1 ? "tornado seen" : "tornadoes seen"}</span>
        </div>
      </section>
      {meet && !end && (
        <figure className={s.pip} key={meet.at}>
          {/* eslint-disable-next-line @next/next/no-img-element -- same origin radar picture for the capture */}
          <img
            alt=""
            src={picUrl((c.T0 + meet.at) * 1000, meet.lat, meet.lon, 720, 516)}
          />
          <i className={s.cross} />
          <figcaption>
            <b>
              Intercept: {meet.ef} {meet.name}
            </b>
            <span>
              {meet.mi} miles away at {clock(meet.at)}
            </span>
          </figcaption>
        </figure>
      )}
      {end && (
        <div className={s.end}>
          <span>{c.title}</span>
          <ul>
            <li>
              <strong>{c.miles.toLocaleString("en-US")}</strong> miles driven
            </li>
            <li>
              <strong>{c.tornadoes}</strong>{" "}
              {c.tornadoes === 1 ? "tornado" : "tornadoes"}
              {c.strongest ? `, strongest ${c.strongest}` : ""}
            </li>
            {best && (
              <li>
                Best moment: {best.ef} {best.name} from {best.mi} miles at{" "}
                {clock(best.at)}
              </li>
            )}
          </ul>
          <em>Log your chases at weather.sswx.space</em>
        </div>
      )}
    </div>
  );
}
