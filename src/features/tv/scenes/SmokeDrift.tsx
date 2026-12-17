"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Recipe } from "@/lib/models/core";
import { MODEL_CITIES } from "@/lib/models/cities";
import { aqiBand, pm25Aqi } from "@/lib/air/scales";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useMapScene, useScene } from "../core";
import { LegendCard } from "./kit";
import {
  Hud,
  alpha,
  dayTicks,
  drawTimeChip,
  rr,
  stamp,
  useClipLoop,
  type HudCtx,
} from "./video/clip";
import { pickCallouts, type Rect } from "./video/callouts";
import { hex } from "./video/field";
import {
  blend,
  corners,
  cycleMs,
  feather,
  makeGrid,
  mercHeight,
  readNewest,
  sample,
  thin,
} from "./video/grid";
import sc from "./Scenes.module.css";

/**
 * Wildfire Smoke Drift (Jay's Social Corner, pick z02-15): HRRR's near-surface smoke drifting
 * across the country for 48 hours (the longest HRRR run of the day), the active wildfires glowing
 * where it starts, each city's smoke air quality number climbing and falling with it, and the
 * worst air held at the end. The numbers are EPA's PM2.5 AQI from the model's smoke alone (not a
 * measured AQI), and the video says so. Read on this device from NOAA through the frame worker.
 */
type P = Recipe & { key: string; hours?: number[] };
type Run = {
  tpl: string | null;
  cycles: string[];
  hours: number[];
  params: P[];
};
type City = { n: string; lat: number; lon: number; peak: number; at: number };
type Seq = {
  hours: number[];
  cycle: string;
  smoke: Float32Array[];
  cities: City[];
};
type Fire = {
  geometry: { coordinates: [number, number] };
  properties: { name: string; acres: number };
};

const BOX = makeGrid({ s: 22, n: 55, w: -128, e: -63, d: 0.5 });
const edge = (lat: number, lon: number) => feather(BOX, lat, lon);
/** Smoke (µg/m³) at each step of the color ramp, spaced on a log scale. */
export const SMOKE_STOPS = [2, 5, 12, 35, 80, 200];
const LOG = SMOKE_STOPS.map(Math.log);
const INTRO = 1;
const RUN = 12.5;
const HOLD = 3;
export const SMOKE_CLIP = INTRO + RUN + HOLD;
const tz = "America/Chicago";

export default function SmokeDrift() {
  const ctx = useScene();
  const colors = useColors();
  const { data: run, failed: noRun } = useFeed<Run>(
    "/api/models/run?model=hrrr",
    900_000,
  );
  const fires = useFeed<{ features: Fire[] }>(
    "/api/fire/map?layer=fires",
    900_000,
  ).data;
  const p = run?.params.find((x) => x.key === "smoke");
  // The 48 hour runs start at 00, 06, 12 and 18 UTC.
  const cycle = run?.cycles.find((c) => +c.slice(8) % 6 === 0) ?? "";
  const [seq, setSeq] = useState<Seq | null>(null);
  const [note, setNote] = useState("Reading the smoke forecast");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!run?.tpl || !p || !cycle) return;
    let live = true;
    (async () => {
      if (typeof Worker !== "function") return setFailed(true);
      const all = Array.from({ length: 25 }, (_, i) => i * 2);
      const got = await readNewest({
        tpl: run.tpl!,
        cycles: run.cycles.filter((c) => +c.slice(8) % 6 === 0),
        hours: thin(all, 25),
        recipes: [p],
        grid: BOX,
        live: () => live,
        note: (s) => setNote(s),
      });
      if (!live) return;
      if (got.hours.length < 4) return setFailed(true);
      const smoke = got.fields.map((f) => f[0]);
      setSeq({
        hours: got.hours,
        cycle: got.cycle,
        smoke,
        cities: worst(smoke),
      });
    })().catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
    // One read per run.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cycle, !!p]);

  const ramp = useMemo(
    () => SMOKE_STOPS.map((_, q) => hex(tvc(colors, `tv:smoke:${q}`))),
    [colors],
  );
  const start = seq ? cycleMs(seq.cycle) : 0;

  const at = (sec: number) => {
    const t = sec % SMOKE_CLIP;
    const q = Math.min(1, Math.max(0, (t - INTRO) / RUN));
    const n = seq?.hours.length ?? 1;
    const f = q * (n - 1);
    const i = Math.min(Math.floor(f), Math.max(0, n - 2));
    const k = f - i;
    const j = Math.min(i + 1, n - 1);
    const fh = seq ? seq.hours[i] + (seq.hours[j] - seq.hours[i]) * k : 0;
    return { i, j, k, f, fh, ms: start + fh * 3_600_000, end: t - INTRO - RUN };
  };

  const dc = useRef<HTMLCanvasElement | null>(null);
  const work = useRef<{
    small: HTMLCanvasElement;
    img: ImageData;
    px: Float32Array;
    S: Float32Array;
  } | null>(null);

  useClipLoop((sec) => {
    const c = dc.current;
    const w = work.current;
    if (!c || !w || !seq) return;
    const { i, j, k } = at(sec);
    blend(seq.smoke[i], seq.smoke[j], k, w.S);
    const g = c.getContext("2d")!;
    const W = c.width;
    const H = c.height;
    g.clearRect(0, 0, W, H);
    const { small, img, px } = w;
    const d = img.data;
    for (let q = 0, o = 0; q < px.length; q += 2, o += 4) {
      const v = sample(BOX, w.S, px[q], px[q + 1]);
      if (!(v > SMOKE_STOPS[0])) {
        d[o + 3] = 0;
        continue;
      }
      const lv = Math.log(v);
      let a0 = 0;
      while (a0 < LOG.length - 2 && lv > LOG[a0 + 1]) a0++;
      const t = Math.min(1, (lv - LOG[a0]) / (LOG[a0 + 1] - LOG[a0]));
      const A = ramp[a0];
      const B = ramp[a0 + 1];
      d[o] = A[0] + (B[0] - A[0]) * t;
      d[o + 1] = A[1] + (B[1] - A[1]) * t;
      d[o + 2] = A[2] + (B[2] - A[2]) * t;
      d[o + 3] =
        255 *
        Math.min(0.86, (Math.max(0, lv - LOG[0]) / (LOG[3] - LOG[0])) ** 1.1) *
        edge(px[q], px[q + 1]);
    }
    small.getContext("2d")!.putImageData(img, 0, 0);
    // A soft plume under a sharper one: smoke has no hard edge.
    g.save();
    g.imageSmoothingQuality = "high";
    g.filter = `blur(${Math.round(W / 160)}px)`;
    g.globalAlpha = 0.9;
    g.drawImage(small, 0, 0, W, H);
    g.filter = "none";
    g.globalAlpha = 0.55;
    g.drawImage(small, 0, 0, W, H);
    g.restore();
  }, !!seq);

  useMapScene(
    (kit) => {
      if (!seq) return;
      const W = ctx.tier === "low" ? 1000 : 1600;
      const H = mercHeight(BOX, W);
      const c = document.createElement("canvas");
      c.width = W;
      c.height = H;
      dc.current = c;
      const small = document.createElement("canvas");
      small.width = Math.round(W / 4);
      small.height = Math.round(H / 4);
      const px = new Float32Array(small.width * small.height * 2);
      const mTop = Math.log(Math.tan(Math.PI / 4 + (BOX.n * Math.PI) / 360));
      const mBot = Math.log(Math.tan(Math.PI / 4 + (BOX.s * Math.PI) / 360));
      for (let y = 0; y < small.height; y++) {
        const m = mTop + ((y + 0.5) / small.height) * (mBot - mTop);
        const lat = (Math.atan(Math.sinh(m)) * 180) / Math.PI;
        for (let x = 0; x < small.width; x++) {
          const o = (y * small.width + x) * 2;
          px[o] = lat;
          px[o + 1] = BOX.w + ((x + 0.5) / small.width) * (BOX.e - BOX.w);
        }
      }
      work.current = {
        small,
        img: new ImageData(small.width, small.height),
        px,
        S: new Float32Array(BOX.nx * BOX.ny),
      };
      kit.src("smoke-data", {
        type: "canvas",
        canvas: c,
        animate: true,
        coordinates: corners(BOX),
      });
      kit.layer({
        id: "smoke-data",
        type: "raster",
        source: "smoke-data",
        paint: {
          "raster-opacity": 1,
          "raster-fade-duration": 0,
          "raster-resampling": "linear",
        },
      });
      const cam = kit.fit(
        ctx.portrait ? [-124, 26, -68, 52] : [-126, 23, -65, 52],
      );
      kit.shot(cam, { ...cam, zoom: cam.zoom + 0.12 });
      ctx.done();
      return () => {
        dc.current = null;
        work.current = null;
      };
    },
    [seq],
  );

  const top = seq?.cities[0];
  const smoky = !!top && top.peak >= 9.1;
  useEffect(() => {
    ctx.title({
      kick: "Wildfire smoke",
      title: "Wildfire|Smoke Drift",
      sub: seq
        ? smoky
          ? `HRRR model near-surface smoke, the next ${seq.hours[seq.hours.length - 1]} hours · worst air ${top!.n}, AQI ${pm25Aqi(top!.peak)}`
          : `HRRR model near-surface smoke, the next ${seq.hours[seq.hours.length - 1]} hours`
        : "HRRR model near-surface smoke",
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seq, smoky]);
  useEffect(() => {
    if (noRun || failed) ctx.done();
    // ctx.done is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noRun, failed]);

  const big = useMemo(
    () =>
      (fires?.features ?? [])
        .filter((f) => {
          const [lon, lat] = f.geometry.coordinates;
          return (
            f.properties.acres >= 500 &&
            lat > BOX.s &&
            lat < BOX.n &&
            lon > BOX.w &&
            lon < BOX.e
          );
        })
        .sort((a, b) => b.properties.acres - a.properties.acres)
        .slice(0, 40),
    [fires],
  );

  const cityShow = useRef<{ ci: number; box: Rect }[] | null>(null);
  const cityKey = useRef("");
  const draw = (h: HudCtx) => {
    if (!seq) return;
    const { g, w, u } = h;
    const { i, j, k, fh, ms, end } = at(h.sec);
    const last = seq.hours[seq.hours.length - 1];
    const accent = tvc(colors, "tv:vid:edge");
    const panel = tvc(colors, "tv:vid:panel");
    const chipW = 340;
    const chipX = w - (chipW + (h.portrait ? 32 : 40)) * u;
    const chipY = h.portrait ? h.h * 0.205 : 40 * u;
    drawTimeChip(h, {
      x: chipX,
      y: chipY,
      w: chipW,
      stamp: stamp(ms, tz),
      p: last ? fh / last : 0,
      ticks: dayTicks(start, start + last * 3_600_000, tz),
      accent,
      panel,
      tag: "FORECAST",
    });
    const m = ctx.map as unknown as {
      project: (l: [number, number]) => { x: number; y: number };
    } | null;
    if (!m) return;

    // The fires: embers that flicker, the biggest one named.
    const ember = tvc(colors, "tv:smoke:fire");
    g.save();
    big.forEach((fire, n) => {
      const [lon, lat] = fire.geometry.coordinates;
      const s = m.project([lon, lat]);
      const r = (3 + Math.min(9, Math.sqrt(fire.properties.acres) / 45)) * u;
      const fl = 0.75 + 0.25 * Math.sin(h.sec * 9 + n * 2.3);
      g.globalAlpha = fl;
      g.beginPath();
      g.arc(s.x, s.y, r, 0, Math.PI * 2);
      g.fillStyle = ember;
      g.shadowColor = ember;
      g.shadowBlur = 22 * u;
      g.fill();
    });
    g.restore();

    const D = blend(seq.smoke[i], seq.smoke[j], k);
    const sizeKey = `${Math.round(w)}x${Math.round(h.h)}`;
    if (!cityShow.current || cityKey.current !== sizeKey) {
      cityKey.current = sizeKey;
      cityShow.current = pickCallouts(
        h,
        seq.cities,
        (l) => m.project(l),
        (c) => `${c.n.toUpperCase()} · VERY UNHEALTHY`,
        [
          [0, 0, w * (h.portrait ? 0.8 : 0.7), h.h * (h.portrait ? 0.2 : 0.22)],
          [chipX, chipY, w, chipY + 240 * u],
          h.portrait ? [0, h.h * 0.7, w, h.h] : [w * 0.5, h.h * 0.72, w, h.h],
          h.portrait
            ? [w * 0.06, h.h * 0.7 - 130 * u, w * 0.94, h.h * 0.7]
            : [0, h.h * 0.72, w * 0.5, h.h],
        ],
        6,
      );
    }
    for (const { ci, box } of cityShow.current) {
      const c = seq.cities[ci];
      const v = sample(BOX, D, c.lat, c.lon);
      const aqi = Number.isFinite(v) ? pm25Aqi(v) : null;
      const band = aqi == null ? null : aqiBand(aqi);
      const bi = band ? bandIndex(aqi!) : 0;
      const col = band ? tvc(colors, `tv:smoke:aqi${bi}`) : alpha(h.ink, 0.6);
      const s = m.project([c.lon, c.lat]);
      g.save();
      g.beginPath();
      g.arc(s.x, s.y, 6 * u, 0, Math.PI * 2);
      g.fillStyle = "#fff";
      g.shadowColor = col;
      g.shadowBlur = 12 * u;
      g.fill();
      g.restore();
      const [x0, y0, x1, y1] = box;
      g.strokeStyle = alpha(col, 0.8);
      g.lineWidth = 2 * u;
      g.beginPath();
      g.moveTo(s.x, s.y);
      g.lineTo(
        Math.min(Math.max(s.x, x0 + 14 * u), x1 - 14 * u),
        s.y < y0 ? y0 + 6 * u : y1 - 6 * u,
      );
      g.stroke();
      rr(g, x0, y0, x1 - x0, y1 - y0, 14 * u);
      g.fillStyle = alpha(panel, 0.88);
      g.fill();
      g.lineWidth = 1.5 * u;
      g.strokeStyle = alpha(col, 0.9);
      g.stroke();
      g.textAlign = "left";
      g.textBaseline = "alphabetic";
      g.font = `700 ${15 * u}px ${h.font.mono}`;
      g.letterSpacing = `${1.6 * u}px`;
      g.fillStyle = alpha(h.ink, 0.78);
      g.fillText(
        band ? `${c.n.toUpperCase()} · ${SHORT[bi]}` : c.n.toUpperCase(),
        x0 + 12 * u,
        y0 + 26 * u,
      );
      g.letterSpacing = "0px";
      if (aqi != null) {
        g.font = `800 ${40 * u}px ${h.font.display}`;
        g.fillStyle = col;
        const num = String(aqi);
        g.fillText(num, x0 + 12 * u, y1 - 14 * u);
        const nw = g.measureText(num).width;
        g.font = `700 ${13 * u}px ${h.font.mono}`;
        g.fillStyle = alpha(h.ink, 0.6);
        g.fillText("SMOKE AQI", x0 + 22 * u + nw, y1 - 18 * u);
      }
    }

    // The worst air, held at the end (or clean air, said plainly).
    if (end > -1.5) {
      const fade = Math.min(1, (end + 1.5) / 0.8);
      const peak = top ? pm25Aqi(top.peak) : 0;
      const when = top
        ? stamp(start + hourAt(seq.hours, top.at) * 3_600_000, tz)
        : null;
      const head = smoky
        ? `WORST AIR: ${top!.n.toUpperCase()}`
        : "CLEAN AIR AHEAD";
      const sub = smoky
        ? `SMOKE AQI ${peak} · ${aqiBand(peak).label.toUpperCase()} · ${when!.day} ${when!.time}`
        : `NO SMOKE PROBLEMS IN THE NEXT ${last} HOURS`;
      const col = smoky
        ? tvc(colors, `tv:smoke:aqi${bandIndex(peak)}`)
        : tvc(colors, "tv:smoke:aqi0");
      g.save();
      g.globalAlpha = fade;
      g.font = `700 ${15 * u}px ${h.font.mono}`;
      g.letterSpacing = `${1.3 * u}px`;
      const w2 = g.measureText(sub).width;
      g.letterSpacing = "0px";
      g.font = `800 ${40 * u}px ${h.font.display}`;
      const w1 = g.measureText(head).width;
      const bw = Math.min(w - 32 * u, Math.max(w1, w2) + 44 * u);
      const bx = h.portrait ? (w - bw) / 2 : 40 * u;
      const by = h.portrait ? h.h * 0.7 - 118 * u : h.h * 0.72 + 20 * u;
      rr(g, bx, by, bw, 92 * u, 20 * u);
      g.fillStyle = alpha(panel, 0.93);
      g.fill();
      g.lineWidth = 2.5 * u;
      g.strokeStyle = col;
      g.shadowColor = col;
      g.shadowBlur = 18 * u;
      g.stroke();
      g.shadowBlur = 0;
      g.textAlign = "left";
      g.textBaseline = "alphabetic";
      g.fillStyle = h.ink;
      g.fillText(head, bx + 22 * u, by + 46 * u);
      g.font = `700 ${15 * u}px ${h.font.mono}`;
      g.letterSpacing = `${1.3 * u}px`;
      g.fillStyle = col;
      g.fillText(sub, bx + 22 * u, by + 76 * u);
      g.restore();
    }
  };

  if (noRun || failed)
    return (
      <p className={sc.note}>This model run isn&apos;t answering right now</p>
    );
  if (!seq) return <p className={sc.note}>{note}</p>;
  return (
    <>
      <Hud draw={draw} />
      <LegendCard
        title="Near-surface smoke, µg/m³ (model forecast)"
        items={Array.from({ length: 11 }, (_, q) => {
          const a = ramp[Math.floor(q / 2)];
          const b = ramp[Math.min(ramp.length - 1, Math.ceil(q / 2))];
          const v = Math.exp(
            LOG[Math.floor(q / 2)] +
              (LOG[Math.min(LOG.length - 1, Math.ceil(q / 2))] -
                LOG[Math.floor(q / 2)]) /
                2,
          );
          return {
            label: String(Math.round(v)),
            color: `rgb(${a.map((x, c) => Math.round((x + b[c]) / 2)).join(",")})`,
          };
        })}
        foot={`HRRR ${seq.cycle.slice(8)}Z run · through hour ${seq.hours[seq.hours.length - 1]} · city numbers are EPA's PM2.5 AQI from the model's smoke alone, not a measured AQI${big.length ? " · fires from NIFC" : ""}`}
      />
    </>
  );
}

/** The categories in a word or two, to fit a city's pill. */
const SHORT = [
  "GOOD",
  "MODERATE",
  "SENSITIVE GROUPS",
  "UNHEALTHY",
  "VERY UNHEALTHY",
  "HAZARDOUS",
];

/** Which of the six AQI categories (0 Good to 5 Hazardous). */
const bandIndex = (aqi: number) =>
  aqi <= 50
    ? 0
    : aqi <= 100
      ? 1
      : aqi <= 150
        ? 2
        : aqi <= 200
          ? 3
          : aqi <= 300
            ? 4
            : 5;

/** The hour of a fractional picture index. */
function hourAt(hours: number[], f: number) {
  const i = Math.min(hours.length - 2, Math.max(0, Math.floor(f)));
  return hours[i] + (hours[i + 1] - hours[i]) * (f - i);
}

/**
 * The cities with the worst smoke at any hour, worst first (big cities break ties), with the
 * picture of their peak.
 */
function worst(smoke: Float32Array[]): City[] {
  const out: (City & { tier: number })[] = [];
  for (const [n, lat, lon, tier] of MODEL_CITIES) {
    if (
      lat < BOX.s + 1 ||
      lat > BOX.n - 1 ||
      lon < BOX.w + 1 ||
      lon > BOX.e - 1
    )
      continue;
    let peak = 0;
    let at = 0;
    smoke.forEach((d, q) => {
      const v = sample(BOX, d, lat, lon);
      if (v > peak) {
        peak = v;
        at = q;
      }
    });
    out.push({ n, lat, lon, peak, at, tier });
  }
  // Smoky cities first; with clean air everywhere, the big cities carry the story.
  return out
    .sort((a, b) => {
      const sa = a.peak >= 9.1;
      const sb = b.peak >= 9.1;
      if (sa !== sb) return sa ? -1 : 1;
      return sa ? b.peak - a.peak : a.tier - b.tier || b.peak - a.peak;
    })
    .map(({ n, lat, lon, peak, at }) => ({ n, lat, lon, peak, at }));
}
