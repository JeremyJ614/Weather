"use client";

import { useEffect, useMemo, useState } from "react";
import { pick } from "@/lib/colors/pick";
import { dataFetch, latest } from "@/lib/data/branch";
import { earth24Def } from "@/lib/earth24/style";
import { subsolar, sunHeight, terminator } from "@/lib/earth24/sun";
import {
  heldFrame,
  pushCanvas,
  sourceReady,
  useColors,
  useMapScene,
  useScene,
  waitSources,
} from "../core";
import { Preload } from "./Preload";
import { rgb } from "./thermal";
import s from "./EarthDay.module.css";

type Earth24 = { built: string; end: string; hours: number[][] };

let memo: Promise<Earth24 | null> | null = null;
function useEarth24() {
  const [d, setD] = useState<Earth24 | null | undefined>(undefined);
  useEffect(() => {
    memo ??= latest()
      .then((l) =>
        l?.earth24
          ? dataFetch(l, "earth24/earth.json").then(
              (r) => r.json() as Promise<Earth24>,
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

const GIBS = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best";
const LIGHTS =
  "https://gibs.earthdata.nasa.gov/wms/epsg3857/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS=VIIRS_Black_Marble&CRS=EPSG:3857&BBOX=-20037508.34,-20037508.34,20037508.34,20037508.34&WIDTH=2048&HEIGHT=2048&FORMAT=image/jpeg&STYLES=";
const SATS = ["GOES-East_ABI_GeoColor", "GOES-West_ABI_GeoColor"];
const TOP = 85.0511;
const W = 512;
const H = 1024;
const MW = 128;
const MH = 256;
const LEAD = 1500;
const HOUR = 3600_000;
const merc = (lat: number) =>
  Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const YT = merc(TOP);
/** Canvas row of a latitude on a half globe canvas (mercator rows). */
const rowOf = (lat: number, h: number) =>
  ((YT - merc(Math.max(-TOP, Math.min(TOP, lat)))) / (2 * YT)) * h;

/**
 * Earth in 24 Hours (W4-12): the planet through one day. NASA GIBS GeoColor frames from GOES
 * East and West cross fade hour by hour on a turning globe, NASA's Black Marble city lights come
 * on wherever the sun has set, a glowing day and night line sweeps across, and GOES lightning
 * (GLM) sparks as dots. Ends on a card for the day.
 */
export default function EarthDay() {
  const ctx = useScene();
  const colors = useColors();
  const data = useEarth24();
  const hourMs = Number(ctx.opt.speed ?? 650);
  const step = Number(ctx.opt.frames ?? 2);
  const spin = ctx.opt.spin !== "off";
  const bolts = ctx.opt.lightning !== "off";
  const [t, setT] = useState(0);
  const [end, setEnd] = useState(false);
  const [pre, setPre] = useState({ n: 0, of: 0, up: false });

  useEffect(() => {
    if (!ctx.ctl) return;
    ctx.ctl.globe(true);
    return () => ctx.ctl?.globe(false);
  }, [ctx.ctl]);

  const start = data ? Date.parse(data.end) - 23 * HOUR : 0;
  const flashes = useMemo(() => {
    if (!data) return [];
    // Each sampled spot gets a moment inside its hour (seeded, so every render agrees).
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    return data.hours.map((h) => {
      const out: { lat: number; lon: number; at: number }[] = [];
      for (let i = 0; i + 1 < h.length; i += 2)
        out.push({ lat: h[i] / 10, lon: h[i + 1] / 10, at: rnd() });
      return out;
    });
  }, [data]);
  const total = useMemo(
    () => flashes.reduce((a, h) => a + h.length, 0),
    [flashes],
  );

  useMapScene(
    (kit) => {
      if (!data) return;
      const m = kit.m as typeof kit.m & {
        setPaintProperty: (id: string, k: string, v: unknown) => void;
        getZoom: () => number;
      };
      const night = rgb(
        pick(colors, "earth24:night", earth24Def("earth24:night")),
      );
      const line = pick(colors, "earth24:line", earth24Def("earth24:line"));
      const flash = rgb(
        pick(colors, "earth24:flash", earth24Def("earth24:flash")),
      );
      const ts = ctx.tier === "low" ? 512 : 256;

      // 1. The daytime planet under everything.
      kit.src("e24-day", {
        type: "raster",
        tiles: [
          `${GIBS}/BlueMarble_NextGeneration/default/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg`,
        ],
        tileSize: ts,
        maxzoom: 8,
      });
      kit.layer({
        id: "e24-day",
        type: "raster",
        source: "e24-day",
        paint: { "raster-fade-duration": 0 },
      });

      // 2. The night side: a shade and the city lights, each half of the world its own canvas.
      const lights = new Image();
      lights.crossOrigin = "anonymous";
      lights.src = LIGHTS;
      const mk = (w: number, h: number) => {
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        return c;
      };
      const halves = [-180, 0].map((lon0) => {
        const id = `e24-n${lon0 < 0 ? "w" : "e"}`;
        const main = mk(W, H);
        const top = mk(W, H);
        const mask = mk(MW, MH);
        const tmp = mk(W, H);
        const corners = [
          [lon0, TOP],
          [lon0 + 180, TOP],
          [lon0 + 180, -TOP],
          [lon0, -TOP],
        ];
        kit.src(id, {
          type: "canvas",
          canvas: main,
          animate: true,
          coordinates: corners,
        });
        kit.layer({
          id,
          type: "raster",
          source: id,
          paint: { "raster-fade-duration": 0 },
        });
        return { id, lon0, main, top, mask, tmp, corners };
      });

      // 3. GeoColor cloud frames, one layer per satellite per frame, cross faded.
      const hours: number[] = [];
      for (let h = 0; h <= 23; h += step) hours.push(h);
      if (hours[hours.length - 1] !== 23) hours.push(23);
      const frames = hours.map((h) => start + h * HOUR);
      const shown: number[] = frames.map((_, j) => (j === 0 ? 1 : 0));
      const ids: string[][] = frames.map((at, j) =>
        SATS.map((sat) => {
          const id = `e24-${j}-${sat.startsWith("GOES-East") ? "e" : "w"}`;
          const iso = new Date(at).toISOString().slice(0, 19) + "Z";
          kit.src(id, {
            type: "raster",
            tiles: [
              `${GIBS}/${sat}/default/${iso}/GoogleMapsCompatible_Level7/{z}/{y}/{x}.png`,
            ],
            tileSize: ts,
            maxzoom: 7,
          });
          kit.layer({
            id,
            type: "raster",
            source: id,
            paint: {
              "raster-opacity": j === 0 ? 1 : 0,
              "raster-fade-duration": 0,
            },
          });
          return id;
        }),
      );

      // 4. The day and night line and the lightning, above the clouds.
      for (const hf of halves) {
        const id = `${hf.id}-top`;
        kit.src(id, {
          type: "canvas",
          canvas: hf.top,
          animate: true,
          coordinates: hf.corners,
        });
        kit.layer({
          id,
          type: "raster",
          source: id,
          paint: { "raster-fade-duration": 0 },
        });
      }

      const cosLat: number[] = [];
      const sinLat: number[] = [];
      for (let y = 0; y < MH; y++) {
        const yy = YT - ((y + 0.5) / MH) * 2 * YT;
        const lat = 2 * Math.atan(Math.exp(yy)) - Math.PI / 2;
        cosLat.push(Math.cos(lat));
        sinLat.push(Math.sin(lat));
      }
      const RAD = Math.PI / 180;
      const ok = frames.map(() => false);
      const canv = halves.flatMap((hf) => [hf.id, `${hf.id}-top`]);
      let lastNight = -1;
      const draw = (tt: number) => {
        const sun = subsolar(start + tt * HOUR);
        // The night side moves a quarter degree a minute: repaint it only when it has moved.
        const night0 = lastNight < 0 || Math.abs(tt - lastNight) >= 0.04;
        if (night0) lastNight = tt;
        const sd = Math.sin(sun[0] * RAD);
        const cd = Math.cos(sun[0] * RAD);
        const path = terminator(sun, 1.5);
        for (const hf of halves) {
          // Night alpha from the sun's height: dusk starts at 2° up, full night at 8° down.
          if (night0) {
            const mx = hf.mask.getContext("2d")!;
            const img = mx.createImageData(MW, MH);
            const px = img.data;
            for (let x = 0; x < MW; x++) {
              const lon = hf.lon0 + ((x + 0.5) / MW) * 180;
              const cl = Math.cos((lon - sun[1]) * RAD);
              for (let y = 0; y < MH; y++) {
                const el =
                  Math.asin(sinLat[y] * sd + cosLat[y] * cd * cl) / RAD;
                const k = Math.max(0, Math.min(1, (2 - el) / 10));
                const a = k * k * (3 - 2 * k);
                const o = (y * MW + x) * 4;
                px[o] = night[0];
                px[o + 1] = night[1];
                px[o + 2] = night[2];
                px[o + 3] = Math.round(a * 225);
              }
            }
            mx.putImageData(img, 0, 0);
            const g = hf.main.getContext("2d")!;
            g.clearRect(0, 0, W, H);
            g.imageSmoothingEnabled = true;
            g.drawImage(hf.mask, 0, 0, W, H);
            if (lights.complete && lights.naturalWidth) {
              const tg = hf.tmp.getContext("2d")!;
              tg.globalCompositeOperation = "source-over";
              tg.clearRect(0, 0, W, H);
              const sx = hf.lon0 < 0 ? 0 : lights.naturalWidth / 2;
              tg.drawImage(
                lights,
                sx,
                0,
                lights.naturalWidth / 2,
                lights.naturalHeight,
                0,
                0,
                W,
                H,
              );
              tg.globalCompositeOperation = "destination-in";
              tg.drawImage(hf.mask, 0, 0, W, H);
              g.globalCompositeOperation = "lighter";
              g.drawImage(hf.tmp, 0, 0);
              g.globalCompositeOperation = "source-over";
            }
          }
          // The line, then lightning, on the top canvas.
          const tg = hf.top.getContext("2d")!;
          tg.clearRect(0, 0, W, H);
          tg.lineJoin = "round";
          const seg = path.filter(
            ([lon]) => lon >= hf.lon0 - 2 && lon <= hf.lon0 + 182,
          );
          for (const [width, alpha] of [
            [14, 0.12],
            [6, 0.35],
            [2, 0.95],
          ]) {
            tg.strokeStyle = line;
            tg.globalAlpha = alpha;
            tg.lineWidth = width;
            tg.beginPath();
            seg.forEach(([lon, lat], i) => {
              const x = ((lon - hf.lon0) / 180) * W;
              const y = rowOf(lat, H);
              if (i) tg.lineTo(x, y);
              else tg.moveTo(x, y);
            });
            tg.stroke();
          }
          tg.globalAlpha = 1;
          if (bolts) {
            tg.globalCompositeOperation = "lighter";
            const h0 = Math.floor(tt);
            for (const hh of [h0 - 1, h0]) {
              const list = flashes[hh];
              if (!list) continue;
              for (const f of list) {
                if (f.lon < hf.lon0 || f.lon >= hf.lon0 + 180) continue;
                const age = tt - (hh + f.at);
                if (age < 0 || age > 0.6) continue;
                const a = 1 - age / 0.6;
                const x = ((f.lon - hf.lon0) / 180) * W;
                const y = rowOf(f.lat, H);
                tg.fillStyle = `rgba(${flash},${(a * 0.35).toFixed(3)})`;
                tg.beginPath();
                tg.arc(x, y, 5 * a + 2, 0, Math.PI * 2);
                tg.fill();
                tg.fillStyle = `rgba(${flash},${a.toFixed(3)})`;
                tg.beginPath();
                tg.arc(x, y, 1.6, 0, Math.PI * 2);
                tg.fill();
              }
            }
            tg.globalCompositeOperation = "source-over";
          }
        }
        pushCanvas(
          kit.m,
          night0 ? canv : canv.filter((c) => c.endsWith("-top")),
        );
        // Cross fade: the frame on show stays solid, the next fades in above it. A frame whose
        // tiles are still coming holds the last full picture instead of showing a gap.
        ids.forEach((pair, j) => {
          if (!ok[j]) ok[j] = pair.every((id) => sourceReady(kit.m, id));
        });
        let f0 = 0;
        while (f0 + 1 < hours.length && hours[f0 + 1] <= tt) f0++;
        const pos =
          f0 + 1 < hours.length
            ? f0 + (tt - hours[f0]) / (hours[f0 + 1] - hours[f0])
            : f0;
        const hf = heldFrame(ok, pos);
        ids.forEach((pair, j) => {
          const o =
            j === hf.a
              ? 1
              : j === hf.next
                ? Math.round(Math.max(0, Math.min(1, hf.frac)) * 50) / 50
                : 0;
          if (shown[j] === o) return;
          shown[j] = o;
          for (const id of pair) m.setPaintProperty(id, "raster-opacity", o);
        });
      };

      // The camera: the whole globe framed, turning slowly with the day.
      const cv = kit.m.getCanvas();
      const z = Math.log2(
        (0.42 *
          Math.min(cv.clientWidth || 400, cv.clientHeight || 600) *
          2 *
          Math.PI) /
          512,
      );
      const run = 23 * hourMs;
      const from = {
        center: [-62, 18] as [number, number],
        zoom: z,
        pitch: 0,
        bearing: 0,
      };
      kit.m.jumpTo(from);
      draw(0);
      // Every frame's tiles fill behind the veil first, so the day plays smoothly from memory.
      let tick = 0;
      let done = 0;
      const begin = () => {
        if (spin && !ctx.calm)
          kit.m.easeTo({
            center: [-128, 22],
            zoom: z + 0.08,
            duration: LEAD + run,
            easing: (q: number) => q,
            essential: true,
          });

        const t0 = performance.now();
        let lastT = -1;
        let ended = false;
        tick = window.setInterval(
          () => {
            const el = performance.now() - t0 - LEAD;
            const tt = Math.max(0, Math.min(23, el / hourMs));
            draw(tt);
            const r = Math.round(tt * 4) / 4;
            if (r !== lastT) {
              lastT = r;
              setT(r);
            }
            if (!ended && el > run + 2200) {
              ended = true;
              setEnd(true);
            }
          },
          ctx.tier === "low" ? 120 : 60,
        );
        done = window.setTimeout(() => ctx.done(), 1200);
      };
      const stop = waitSources(
        kit.m,
        ["e24-day", ...ids.flat()],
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
    [data, colors, hourMs, step, spin, bolts],
  );

  if (data === null)
    return (
      <div className={s.root}>
        <p className={s.empty}>
          The day&apos;s lightning is being gathered from GOES. It refreshes
          twice a day.
        </p>
      </div>
    );
  if (!data) return <div className={s.root} />;

  const at = new Date(start + t * HOUR);
  const fmt = (d: Date, o: Intl.DateTimeFormatOptions) =>
    d.toLocaleString("en-US", { timeZone: "America/New_York", ...o });
  const sofar = flashes
    .slice(0, Math.floor(t) + 1)
    .reduce(
      (a, h, i) =>
        a +
        (i < Math.floor(t) ? h.length : h.filter((f) => f.at <= t - i).length),
      0,
    );
  const sun = subsolar(at.getTime());
  const usDay = sunHeight(39, -98, sun) > 0;

  return (
    <div className={s.root} data-portrait={ctx.portrait || undefined}>
      <Preload n={pre.n} of={pre.of} up={pre.up} label="Gathering the planet" />
      <header className={s.head}>
        <span>Earth in 24 Hours</span>
        <b>
          {fmt(new Date(start), { month: "long", day: "numeric" })} to{" "}
          {fmt(new Date(start + 23 * HOUR), { month: "long", day: "numeric" })}
        </b>
      </header>
      <section className={s.clock}>
        <b>{fmt(at, { weekday: "short", hour: "numeric" })}</b>
        <span>Eastern time</span>
        <div className={s.dots} aria-hidden>
          {Array.from({ length: 24 }, (_, i) => (
            <i key={i} data-on={i <= t || undefined} />
          ))}
        </div>
      </section>
      <section className={s.side} data-day={usDay || undefined}>
        <i />
        {usDay
          ? "Daytime over the United States"
          : "Night over the United States"}
      </section>
      {bolts && (
        <section className={s.count}>
          <b>{sofar.toLocaleString("en-US")}</b>
          <span>lightning spots seen by GOES</span>
        </section>
      )}
      <ul className={s.key}>
        <li>Clouds: GOES East and West GeoColor (NASA GIBS)</li>
        <li>City lights: NASA Black Marble</li>
        {bolts && <li>Dots: lightning, GOES GLM (sampled)</li>}
      </ul>
      {end && (
        <div className={s.end}>
          <span>One day on Earth</span>
          <b>24 hours, one turn of the planet</b>
          {bolts && (
            <em>
              <strong>{total.toLocaleString("en-US")}</strong> lightning spots
              lit up the Americas
            </em>
          )}
          <small>weather.sswx.space</small>
        </div>
      )}
    </div>
  );
}
