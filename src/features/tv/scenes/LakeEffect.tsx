"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Preload } from "./Preload";
import { pick } from "@/lib/colors/pick";
import { dataFetch, latest } from "@/lib/data/branch";
import { tileTemplate } from "@/features/replay/radar/source";
import {
  ALL_BOX,
  LAKES,
  THRESHOLD_C,
  cToF,
  type LakeTemp,
} from "@/lib/lakefx/core";
import { LAKEFX_SNOW, lakefxDef } from "@/lib/lakefx/style";
import { tvc } from "@/lib/tv/colors";
import {
  useColors,
  useFeed,
  useMapScene,
  useScene,
  sourceReady,
  waitSources,
} from "../core";
import { LegendCard } from "./kit";
import {
  Hud,
  alpha,
  drawTimeChip,
  rr,
  stamp,
  useClipLoop,
  type HudCtx,
} from "./video/clip";
import { glass, pop, riseText, smooth, sweep } from "./video/wow";
import sc from "./Scenes.module.css";

type LakeFx = {
  lakes: LakeTemp[];
  sat: { start: number; end: number };
};
type SnowTown = {
  name: string;
  st: string;
  lat: number;
  lon: number;
  inch: number;
};
type Snow = {
  valid: string;
  hours: number;
  box: [number, number, number, number];
  nx: number;
  ny: number;
  scale: number;
  max: { inch: number; lat: number; lon: number };
  towns: SnowTown[];
};
type Field = Snow & { v: Float32Array };
type Stage = "sat" | "radar" | "snow" | "card" | "end";

const GIBS = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best";
const SAT_STEP = 20 * 60_000;
const ET = "America/New_York";

let snowMemo: Promise<Field | null> | null = null;
/** NOHRSC's 48 hour snowfall analysis over the lakes (scripts/lakefx_snow.py, data branch). */
function loadSnow(): Promise<Field | null> {
  snowMemo ??= latest()
    .then(async (l) => {
      if (!l?.lakefx) return null;
      const meta = (await (
        await dataFetch(l, "lakefx/snow.json")
      ).json()) as Snow;
      const blob = await (await dataFetch(l, "lakefx/snow.png")).blob();
      const bmp = await createImageBitmap(blob);
      const c = document.createElement("canvas");
      c.width = meta.nx;
      c.height = meta.ny;
      const g = c.getContext("2d", { willReadFrequently: true })!;
      g.drawImage(bmp, 0, 0);
      const px = g.getImageData(0, 0, meta.nx, meta.ny).data;
      const v = new Float32Array(meta.nx * meta.ny);
      for (let i = 0; i < v.length; i++) v[i] = px[i * 4] / meta.scale;
      return { ...meta, v };
    })
    .catch(() => null);
  snowMemo.then((x) => {
    if (!x) snowMemo = null;
  });
  return snowMemo;
}

const inBox = (b: number[], lat: number, lon: number) =>
  lon >= b[0] && lon <= b[2] && lat >= b[1] && lat <= b[3];

/**
 * Lake Effect From Space (W12C redo, owner 2026-12-21). GOES East visible satellite loops the
 * cloud streets coming off the lakes, then the radar for the very same minutes is laid over it, so
 * the bands line up frame for frame. The snow those bands left is NOAA NOHRSC's measured 48 hour
 * analysis (a 4 km grid, not spotter reports), raised as a 3D field with the snowiest snowbelt
 * towns called out, then the water against the air a mile up, and a bright end card. Everything
 * runs on the clip clock (video/clip), so a saved video plays from its first second.
 */
export default function LakeEffect() {
  const ctx = useScene();
  const colors = useColors();
  const { data } = useFeed<LakeFx>("/api/tv/lakefx", 900_000);
  const [snow, setSnow] = useState<Field | null | undefined>(undefined);
  const lakeId = String(ctx.opt.lake ?? "all");
  const pace = Math.max(0.5, Number(ctx.opt.pace ?? 1) || 1);
  const showCard = ctx.opt.card !== "off";
  const [pre, setPre] = useState({ n: 0, of: 0, up: false });
  const [stage, setStage] = useState<Stage>("sat");

  useEffect(() => {
    let on = true;
    loadSnow().then((x) => on && setSnow(x));
    return () => {
      on = false;
    };
  }, []);

  const lake = LAKES.find((l) => l.id === lakeId);
  const box = lake?.box ?? ALL_BOX;
  const ramp = useMemo(
    () =>
      LAKEFX_SNOW.map((_, i) =>
        pick(colors, `lakefx:snow:${i}`, lakefxDef(`lakefx:snow:${i}`)),
      ),
    [colors],
  );
  const towns = useMemo(
    () =>
      (snow?.towns ?? []).filter((t) => inBox(box, t.lat, t.lon)).slice(0, 5),
    [snow, box],
  );

  // The beats, in seconds of the clip.
  const sats = useMemo(() => {
    if (!data) return [];
    const out: number[] = [];
    for (let t = data.sat.start; t <= data.sat.end; t += SAT_STEP) out.push(t);
    return out;
  }, [data]);
  const frame = 0.48 * pace;
  const T = useMemo(() => {
    const loop = Math.max(1, sats.length) * frame;
    const sat = 0.8;
    const radar = sat + loop;
    const snowAt = radar + loop + 0.6;
    const card = snowAt + (snow ? 6.2 : 2.6) * pace;
    const end = card + (showCard ? 5.6 * pace : 0);
    return { sat, radar, snow: snowAt, card, end, len: end + 3.8 };
  }, [sats.length, frame, snow, pace, showCard]);
  const stageAt = (t: number): Stage =>
    t < T.radar
      ? "sat"
      : t < T.snow
        ? "radar"
        : t < T.card
          ? "snow"
          : t < T.end
            ? "card"
            : "end";

  // Seconds of the clip since the frames finished loading (a recording restarts it at zero).
  const start = useRef<number | null>(null);
  useEffect(() => {
    const zero = () => {
      start.current = 0;
    };
    window.addEventListener("sswx:clip", zero);
    return () => window.removeEventListener("sswx:clip", zero);
  }, []);
  /** The clip loop's latest reading, and the clip time the HUD draws (one clock for both). */
  const lastSec = useRef(0);
  const now = useRef(-1);
  const clipT = (sec: number) => {
    if (start.current == null) return -1;
    return Math.min(T.len, Math.max(0, sec - start.current) % (T.len + 1.2));
  };

  const live = useRef<{
    set: (id: string, o: number) => void;
    setH: (k: number) => void;
    setGlow: (k: number) => void;
    satIds: string[];
    radIds: string[];
    cam: { center: [number, number]; zoom: number };
  } | null>(null);

  useMapScene(
    (kit) => {
      if (!data || !sats.length || snow === undefined) return;
      const m = kit.m as unknown as {
        setPaintProperty: (id: string, k: string, v: unknown) => void;
      };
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
            "raster-contrast": 0.32,
            "raster-brightness-min": 0.03,
          },
        });
        return id;
      });
      // Radar at the satellite's own minutes (the composite runs every 5 minutes).
      const radIds = sats.map((t, j) => {
        const id = `lfx-r${j}`;
        kit.src(id, {
          type: "raster",
          tiles: [
            tileTemplate(
              Math.floor((Math.round(t / 300_000) * 300_000) / 1000),
            ),
          ],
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

      // The measured snow: a soft glow under 3D columns, grouped into small cells.
      let setH = (k: number) => void k;
      let setGlow = (k: number) => void k;
      if (snow) {
        const step = ctx.tier === "low" ? 4 : ctx.tier === "mid" ? 3 : 2;
        const D = 0.04;
        const [W0, , , N0] = snow.box;
        const feats: object[] = [];
        let top = 0;
        for (let y = 0; y + step <= snow.ny; y += step)
          for (let x = 0; x + step <= snow.nx; x += step) {
            let v = 0;
            for (let dy = 0; dy < step; dy++)
              for (let dx = 0; dx < step; dx++)
                v = Math.max(v, snow.v[(y + dy) * snow.nx + x + dx]);
            if (v < LAKEFX_SNOW[0]) continue;
            const w = W0 + x * D;
            const n = N0 - y * D;
            const e = w + step * D;
            const s = n - step * D;
            if (
              !inBox(
                [box[0] - 1, box[1] - 1, box[2] + 1, box[3] + 1],
                (n + s) / 2,
                (w + e) / 2,
              )
            )
              continue;
            top = Math.max(top, v);
            feats.push({
              type: "Feature",
              properties: { in: Math.round(v * 10) / 10 },
              geometry: {
                type: "Polygon",
                coordinates: [
                  [
                    [w, s],
                    [e, s],
                    [e, n],
                    [w, n],
                    [w, s],
                  ],
                ],
              },
            });
          }
        const color: unknown[] = ["step", ["get", "in"], ramp[0]];
        LAKEFX_SNOW.slice(1).forEach((v, i) => color.push(v, ramp[i + 1]));
        // The glow: the whole grid painted once, drawn smooth.
        const glowC = document.createElement("canvas");
        glowC.width = snow.nx;
        glowC.height = snow.ny;
        const gg = glowC.getContext("2d")!;
        const img = gg.createImageData(snow.nx, snow.ny);
        const rgb = ramp.map((h) =>
          [1, 3, 5].map((o) => parseInt(h.slice(o, o + 2), 16)),
        );
        for (let i = 0; i < snow.v.length; i++) {
          const v = snow.v[i];
          if (v < 0.3) continue;
          let q = 0;
          while (q < LAKEFX_SNOW.length - 1 && v >= LAKEFX_SNOW[q + 1]) q++;
          img.data[i * 4] = rgb[q][0];
          img.data[i * 4 + 1] = rgb[q][1];
          img.data[i * 4 + 2] = rgb[q][2];
          img.data[i * 4 + 3] = Math.round(255 * Math.min(0.85, 0.25 + v / 10));
        }
        gg.putImageData(img, 0, 0);
        const [bw, bs, be, bn] = snow.box;
        kit.src("lfx-glow", {
          type: "image",
          url: glowC.toDataURL(),
          coordinates: [
            [bw, bn],
            [be, bn],
            [be, bs],
            [bw, bs],
          ],
        });
        kit.layer({
          id: "lfx-glow",
          type: "raster",
          source: "lfx-glow",
          paint: {
            "raster-opacity": 0,
            "raster-fade-duration": 0,
            "raster-resampling": "linear",
          },
        });
        kit.src("lfx-snow", {
          type: "geojson",
          data: { type: "FeatureCollection", features: feats },
        });
        const span = Math.max(box[2] - box[0], (box[3] - box[1]) * 1.4);
        const H = (span / 18) * 160_000;
        const unit = H / Math.max(6, top);
        kit.layer({
          id: "lfx-snow",
          type: "fill-extrusion",
          source: "lfx-snow",
          paint: {
            "fill-extrusion-color": color,
            "fill-extrusion-height": 0,
            "fill-extrusion-opacity": 0,
            "fill-extrusion-vertical-gradient": true,
          },
        });
        let lastH = -1;
        setH = (k) => {
          const r = Math.round(k * 80) / 80;
          if (r === lastH) return;
          lastH = r;
          m.setPaintProperty(
            "lfx-snow",
            "fill-extrusion-opacity",
            Math.min(0.92, r * 4),
          );
          m.setPaintProperty("lfx-snow", "fill-extrusion-height", [
            "*",
            ["get", "in"],
            unit * r,
          ]);
        };
        let lastG = -1;
        setGlow = (k) => {
          const r = Math.round(k * 40) / 40;
          if (r === lastG) return;
          lastG = r;
          m.setPaintProperty("lfx-glow", "raster-opacity", r);
        };
      }
      const shown = new Map<string, number>();
      const set = (id: string, o: number) => {
        const v = Math.round(o * 40) / 40;
        if (shown.get(id) === v) return;
        shown.set(id, v);
        m.setPaintProperty(id, "raster-opacity", v);
      };
      const cam = kit.fit(
        box,
        ctx.portrait ? { top: 0.22, bottom: 0.3 } : { top: 0.16, bottom: 0.16 },
      );
      kit.shot(cam);
      live.current = { set, setH, setGlow, satIds, radIds, cam };
      // Every frame fills behind the veil first, so the loop never pops in late.
      const stop = waitSources(
        kit.m,
        [...satIds, ...radIds],
        ctx.tier === "low" ? 60000 : 45000,
        (n, of, ready) => {
          setPre({ n, of, up: ready });
          if (ready && start.current == null) {
            start.current = lastSec.current;
            ctx.done();
          }
        },
      );
      return () => {
        stop();
        live.current = null;
        start.current = null;
      };
    },
    [data, sats, snow, lakeId, ramp],
  );

  // The clock: which frames show, how tall the snow stands, where the camera is.
  const ready = useRef(new Map<string, boolean>());
  const stageRef = useRef<Stage>("sat");
  useClipLoop(
    (sec) => {
      lastSec.current = sec;
      const L = live.current;
      const mm = ctx.map as unknown as {
        jumpTo: (o: object) => void;
      } | null;
      const t = clipT(sec);
      now.current = t;
      if (!L || !mm || t < 0) return;
      const st = stageAt(t);
      if (st !== stageRef.current) {
        stageRef.current = st;
        setStage(st);
      }
      const n = L.satIds.length;
      const ok = (id: string) => {
        if (!ready.current.get(id))
          ready.current.set(id, sourceReady(ctx.map!, id));
        return ready.current.get(id)!;
      };
      // Frame f of the loop (the second pass carries the radar).
      const pass =
        t < T.radar
          ? (t - T.sat) / frame
          : t < T.snow
            ? (t - T.radar) / frame
            : n - 1;
      const f = Math.max(0, Math.min(n - 1, pass));
      let a = Math.floor(f);
      while (a > 0 && !ok(L.satIds[a])) a--;
      const k = Math.min(1, (f - Math.floor(f)) * 2.2);
      const b = Math.min(n - 1, a + 1);
      const dim = t < T.snow ? 1 : 1 - 0.45 * smooth((t - T.snow) / 1.2);
      L.satIds.forEach((id, j) =>
        L.set(id, dim * (j === a ? 1 : j === b && b !== a ? k : 0)),
      );
      const rIn =
        t < T.radar
          ? 0
          : t < T.snow
            ? smooth((t - T.radar) / 0.8)
            : 1 - smooth((t - T.snow) / 1);
      L.radIds.forEach((id, j) =>
        L.set(id, 0.85 * rIn * (j === a ? 1 : j === b && b !== a ? k : 0)),
      );
      const grow = smooth((t - T.snow - 0.6) / (2.6 * pace));
      L.setH(grow);
      L.setGlow(
        0.75 *
          smooth((t - T.snow) / 1.2) *
          (1 - 0.35 * smooth((t - T.end) / 1)),
      );
      if (ctx.editing) return;
      const c = L.cam;
      const lift = ctx.calm ? 0 : smooth((t - T.snow) / (3 * pace));
      const drift = ctx.calm ? 0 : t / T.len;
      mm.jumpTo({
        center: [c.center[0] + 0.3 * drift, c.center[1] + 0.5 * lift],
        zoom: c.zoom + 0.12 * drift + 0.25 * lift,
        pitch: (ctx.tier === "low" ? 42 : 56) * lift,
        bearing: -16 * lift,
      });
    },
    !!data && snow !== undefined,
  );

  useEffect(() => {
    const sub =
      stage === "sat"
        ? "Cloud streets off the lakes, GOES East visible satellite"
        : stage === "radar"
          ? "Radar laid over the same minutes: the bands come ashore"
          : stage === "snow"
            ? `What fell: NOAA NOHRSC ${snow?.hours ?? 48} hour snowfall analysis`
            : stage === "card"
              ? "Why the lakes make snow"
              : "Lake effect, from space to your street";
    ctx.title({
      kick: "Winter",
      title: `Lake Effect|${lake ? lake.name.replace("Lake ", "") : "From Space"}`,
      sub,
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, snow, lake]);

  const panel = tvc(colors, "tv:vid:panel");
  const warm = pick(colors, "lakefx:warm", lakefxDef("lakefx:warm"));
  const cold = pick(colors, "lakefx:cold", lakefxDef("lakefx:cold"));
  const go = pick(colors, "lakefx:go", lakefxDef("lakefx:go"));
  const ice = ramp[3];

  const draw = (h: HudCtx) => {
    if (!data) return;
    const t = now.current;
    if (t < 0) return;
    const { g, w, u } = h;
    const st = stageAt(t);
    const n = sats.length;

    // Clock chip while the loop plays.
    if (st === "sat" || st === "radar") {
      const pass = st === "sat" ? (t - T.sat) / frame : (t - T.radar) / frame;
      const f = Math.max(0, Math.min(n - 1, pass));
      const ms = sats[0] + (sats[n - 1] - sats[0]) * (f / Math.max(1, n - 1));
      drawTimeChip(h, {
        x: w - (420 + (h.portrait ? 32 : 40)) * u,
        y: h.portrait ? h.h * 0.205 : 40 * u,
        w: 420,
        stamp: stamp(ms, ET),
        p: f / Math.max(1, n - 1),
        ticks: [],
        accent: st === "radar" ? go : ice,
        panel,
        tag: st === "radar" ? "SATELLITE + RADAR" : "GOES EAST VISIBLE",
      });
    }

    // Town call-outs on the 3D snow.
    const m = ctx.map as unknown as {
      project: (l: [number, number]) => { x: number; y: number };
    } | null;
    if (snow && m && (st === "snow" || st === "card")) {
      const fade = st === "card" ? 1 - smooth((t - T.card) / 0.5) : 1;
      const placed: { x: number; y: number; w: number; h: number }[] = [];
      towns.forEach((tw, i) => {
        const k = smooth((t - T.snow - 1.2 - i * 0.35 * pace) / 0.6) * fade;
        if (k <= 0.01) return;
        const p = m.project([tw.lon, tw.lat]);
        const val =
          tw.inch * Math.min(1, smooth((t - T.snow - 0.6) / (2.6 * pace)));
        g.save();
        g.globalAlpha = k;
        const label = `${tw.name}, ${tw.st}`;
        g.font = `800 ${(i === 0 ? 40 : 30) * u}px ${h.font.display}`;
        const num = `${val.toFixed(1)}″`;
        const nw = g.measureText(num).width;
        g.font = `700 ${14 * u}px ${h.font.mono}`;
        const lw = g.measureText(label.toUpperCase()).width;
        const bw = Math.max(nw, lw) + 32 * u;
        const bh = (i === 0 ? 92 : 78) * u;
        const bx = Math.min(w - bw - 12 * u, Math.max(12 * u, p.x - bw / 2));
        let by = p.y - bh - 60 * u * pop(k);
        for (const q of placed)
          if (
            bx < q.x + q.w &&
            bx + bw > q.x &&
            by < q.y + q.h &&
            by + bh > q.y
          )
            by = q.y - bh - 8 * u;
        by = Math.max(h.portrait ? h.h * 0.2 : 120 * u, by);
        placed.push({ x: bx, y: by, w: bw, h: bh });
        const col = i === 0 ? ramp[6] : ramp[4];
        g.strokeStyle = alpha(col, 0.9);
        g.lineWidth = 2 * u;
        g.beginPath();
        g.moveTo(p.x, p.y);
        g.lineTo(Math.min(bx + bw - 8 * u, Math.max(bx + 8 * u, p.x)), by + bh);
        g.stroke();
        g.beginPath();
        g.arc(p.x, p.y, 6 * u, 0, Math.PI * 2);
        g.fillStyle = "#ffffff";
        g.shadowColor = col;
        g.shadowBlur = 16 * u;
        g.fill();
        g.shadowBlur = 0;
        glass(h, bx, by, bw, bh, {
          edge: col,
          r: 18,
          a: 0.86,
          glow: i === 0 ? 24 : 0,
        });
        g.textAlign = "left";
        g.textBaseline = "alphabetic";
        g.font = `700 ${14 * u}px ${h.font.mono}`;
        g.letterSpacing = `${1.6 * u}px`;
        g.fillStyle = alpha("#ffffff", 0.8);
        g.fillText(label.toUpperCase(), bx + 16 * u, by + 26 * u);
        g.letterSpacing = "0px";
        g.font = `800 ${(i === 0 ? 40 : 30) * u}px ${h.font.display}`;
        g.fillStyle = "#ffffff";
        g.shadowColor = col;
        g.shadowBlur = 12 * u;
        g.fillText(num, bx + 16 * u, by + bh - 18 * u);
        if (i === 0) {
          g.shadowBlur = 0;
          g.font = `800 ${13 * u}px ${h.font.mono}`;
          g.letterSpacing = `${1.6 * u}px`;
          g.fillStyle = col;
          g.textAlign = "right";
          g.fillText("MOST SNOW", bx + bw - 14 * u, by + bh - 22 * u);
        }
        g.restore();
      });
    }

    // Why the lakes make snow: each lake's water against the air a mile up.
    if (st === "card") {
      const rows = data.lakes.filter(
        (l) => (!lake || l.id === lake.id) && l.water != null && l.air != null,
      );
      const k =
        smooth((t - T.card) / 0.6) * (1 - smooth((t - T.end + 0.4) / 0.4));
      const cw = Math.min(w - 48 * u, 820 * u);
      const rowH = 86 * u;
      const ch = 150 * u + Math.max(1, rows.length) * rowH;
      const cx = (w - cw) / 2;
      const cy = Math.max(h.portrait ? h.h * 0.22 : 110 * u, (h.h - ch) / 2);
      g.save();
      g.globalAlpha = k;
      g.translate(0, (1 - k) * 24 * u);
      glass(h, cx, cy, cw, ch, { edge: go, r: 26, a: 0.9, glow: 30 });
      g.textAlign = "left";
      g.font = `800 ${44 * u}px ${h.font.display}`;
      g.fillStyle = "#ffffff";
      g.fillText("Why the lakes make snow", cx + 30 * u, cy + 62 * u);
      g.font = `500 ${18 * u}px ${h.font.body}`;
      g.fillStyle = alpha("#ffffff", 0.82);
      g.fillText(
        `Water ${THRESHOLD_C}°C (${Math.round((THRESHOLD_C * 9) / 5)}°F) warmer than the air a mile up feeds the bands.`,
        cx + 30 * u,
        cy + 100 * u,
      );
      if (!rows.length) {
        g.fillText(
          "Lake temperatures are not reporting right now.",
          cx + 30 * u,
          cy + 160 * u,
        );
      }
      rows.forEach((l, i) => {
        const y = cy + 130 * u + i * rowH;
        const diff = l.water! - l.air!;
        const on = diff >= THRESHOLD_C;
        const kk = smooth((t - T.card - 0.4 - i * 0.18 * pace) / 0.8);
        g.font = `800 ${26 * u}px ${h.font.display}`;
        g.fillStyle = "#ffffff";
        g.fillText(l.name.replace("Lake ", ""), cx + 30 * u, y + 30 * u);
        g.font = `600 ${15 * u}px ${h.font.mono}`;
        g.fillStyle = warm;
        g.fillText(
          `WATER ${Math.round(cToF(l.water!))}°F`,
          cx + 30 * u,
          y + 56 * u,
        );
        g.fillStyle = cold;
        g.fillText(
          `AIR ${Math.round(cToF(l.air!))}°F`,
          cx + 170 * u,
          y + 56 * u,
        );
        const tx = cx + 300 * u;
        const tw2 = cw - 300 * u - 150 * u;
        rr(g, tx, y + 18 * u, tw2, 18 * u, 9 * u);
        g.fillStyle = alpha("#ffffff", 0.1);
        g.fill();
        const fill = Math.max(0.04, Math.min(1, diff / 25)) * kk;
        rr(g, tx, y + 18 * u, tw2 * fill, 18 * u, 9 * u);
        const gr = g.createLinearGradient(tx, 0, tx + tw2, 0);
        gr.addColorStop(0, cold);
        gr.addColorStop(1, on ? go : warm);
        g.fillStyle = gr;
        g.fill();
        const mx = tx + tw2 * (THRESHOLD_C / 25);
        g.fillStyle = "#ffffff";
        g.fillRect(mx - 1.5 * u, y + 10 * u, 3 * u, 34 * u);
        g.font = `800 ${26 * u}px ${h.font.display}`;
        g.textAlign = "right";
        g.fillStyle = on ? go : "#ffffff";
        g.fillText(`${Math.round(diff * kk)}°C`, cx + cw - 30 * u, y + 34 * u);
        g.font = `700 ${12 * u}px ${h.font.mono}`;
        g.fillStyle = on ? go : alpha("#ffffff", 0.7);
        g.fillText(
          on ? "SNOW MACHINE ON" : "BELOW THE LINE",
          cx + cw - 30 * u,
          y + 56 * u,
        );
        g.textAlign = "left";
      });
      g.restore();
    }

    // The end card.
    if (st === "end") {
      const e = smooth((t - T.end) / 0.8);
      const top = towns[0];
      g.save();
      g.fillStyle = `rgba(2,5,12,${0.55 * e})`;
      g.fillRect(0, 0, w, h.h);
      const bw = Math.min(w - 48 * u, 900 * u);
      const bh = 320 * u;
      const bx = (w - bw) / 2;
      const by = (h.h - bh) / 2;
      g.globalAlpha = e;
      glass(h, bx, by, bw, bh, { edge: ice, glow: 40, r: 30, a: 0.9 });
      riseText(
        h,
        "LAKE EFFECT",
        w / 2,
        by + 132 * u,
        Math.min(1, (t - T.end) / 1.2),
        {
          size: 104,
          color: "#ffffff",
          align: "center",
          glow: ice,
        },
      );
      sweep(h, bx, by, bw, bh, (t - T.end - 0.9) / 1.4, {
        color: ice,
        a: 0.26,
        r: 30,
      });
      g.textAlign = "center";
      g.font = `700 ${30 * u}px ${h.font.display}`;
      g.fillStyle = ice;
      g.fillText(
        top
          ? `Most snow: ${top.name}, ${top.st} with ${top.inch}″ in ${snow?.hours ?? 48} hours`
          : snow
            ? `Quiet: no snowbelt town over half an inch in ${snow.hours} hours`
            : "Watch the bands on live radar",
        w / 2,
        by + 196 * u,
      );
      g.font = `700 ${17 * u}px ${h.font.mono}`;
      g.letterSpacing = `${3 * u}px`;
      g.fillStyle = "#ffffff";
      g.fillText("WINTER CENTER · WEATHER.SSWX.SPACE", w / 2, by + 250 * u);
      g.letterSpacing = `${1.4 * u}px`;
      g.font = `600 ${13 * u}px ${h.font.mono}`;
      g.fillStyle = alpha("#ffffff", 0.7);
      g.fillText(
        snow
          ? "SNOW: NOAA NOHRSC ANALYSIS · SATELLITE: GOES EAST · RADAR: NWS"
          : "SATELLITE: GOES EAST · RADAR: NWS",
        w / 2,
        by + 286 * u,
      );
      g.restore();
    }
  };

  if (!data || snow === undefined) return null;
  return (
    <>
      <Preload
        n={pre.n}
        of={pre.of}
        up={pre.up}
        label="Loading the view from space"
      />
      <Hud draw={draw} />
      {snow && stage === "snow" && (
        <LegendCard
          title={`Snow, last ${snow.hours} hours (inches)`}
          items={LAKEFX_SNOW.map((v, i) => ({ label: `${v}`, color: ramp[i] }))}
          foot={`NOAA NOHRSC snowfall analysis to ${new Date(snow.valid).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", timeZone: ET })} ET · gauges and radar on a 4 km grid`}
        />
      )}
      {!snow && stage === "snow" && (
        <p className={sc.note}>
          The snowfall analysis is being built. It refreshes twice a day.
        </p>
      )}
    </>
  );
}
