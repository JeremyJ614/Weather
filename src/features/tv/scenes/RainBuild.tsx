"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { fill } from "@/lib/models/tpl";
import type { Recipe } from "@/lib/models/core";
import { areaName, areaZone, padBox } from "@/lib/map/areas";
import { SWING_COLD, SWING_WARM } from "@/lib/map/swing";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useMapScene, useScene } from "../core";
import { LegendCard } from "./kit";
import {
  Hud,
  alpha,
  dayTicks,
  drawTimeChip,
  ease,
  rr,
  stamp,
  useClipLoop,
  type HudCtx,
} from "./video/clip";
import {
  addSpotlight,
  areaCam,
  traceStates,
  useArea,
  useMask,
  type AreaData,
} from "./video/area";
import sc from "./Scenes.module.css";

/**
 * Video 1, the rain build-up (Jay's Social Corner; picks U1, U2, U3): a model's running rain
 * total laid over a state, several states or a region, the area lit and the ground around it
 * dimmed, a timeline chip counting the weekday and hour, each big city's own total climbing, and a
 * last "storm total" picture held at the end. `mode: "snow"` is the snowfall build-up (pick N1):
 * HRRR's own running snowfall, or for GFS (which has none) the six-hour rain times its snow share
 * at 10:1, added up window by window. `mode: "swing"` is the temperature swing (pick N4): how many
 * degrees colder or warmer the model has it than the same time of day on the first forecast day,
 * the cold sweeping in as the front goes by, each city's own change, and "up to 30° colder by
 * Friday" in the title. HRRR and GFS fields are read from NOAA on this
 * device and drawn by the same code as the model pages; between two forecast frames the picture
 * fades, so the total grows smoothly. Numbers are the model's, labeled as such.
 */
type P = Recipe & {
  key: string;
  label: string;
  unit: string;
  colors: string[];
  levels?: number[];
  coarse?: boolean;
  hours?: number[];
};
type Run = {
  label: string;
  tpl: string | null;
  cycles: string[];
  hours: number[];
  params: P[];
};
type Seq = {
  bmps: ImageBitmap[];
  /** Forecast hour of each picture (the first is hour 0, empty). */
  hours: number[];
  /** Per picture, the total at each of the area's cities (the change, for the swing). */
  vals: (number | null)[][];
  /** The swing's temperature at each city, per picture. */
  now?: (number | null)[][];
  box: [number, number, number, number];
};

const FRAMES = 24;
const INTRO = 1.2;
const BUILD = 10;
const HOLD = 4.3;
export const RAIN_CLIP = INTRO + BUILD + HOLD;

const cycleMs = (c: string) =>
  Date.UTC(+c.slice(0, 4), +c.slice(4, 6) - 1, +c.slice(6, 8), +c.slice(8));

/** At most `n` hours, evenly spaced and always ending on the last. */
function thin(h: number[], n: number) {
  if (h.length <= n) return h;
  return Array.from(
    { length: n },
    (_, i) => h[Math.round((i * (h.length - 1)) / (n - 1))],
  );
}

export default function RainBuild() {
  const ctx = useScene();
  const colors = useColors();
  const raw = [ctx.opt.area ?? "OH", ctx.opt.more ?? ""]
    .map(String)
    .filter(Boolean)
    .join(",");
  // `mode: "snow"` is the snowfall build-up (pick N1): the model's running snowfall, not rain.
  const snow = ctx.opt.mode === "snow";
  // `mode: "swing"` is the temperature swing (pick N4), always GFS (it needs days, not hours).
  const swing = ctx.opt.mode === "swing";
  const model = ctx.opt.model === "hrrr" && !swing ? "hrrr" : "gfs";
  const span = swing
    ? Math.min(120, Math.max(48, Number(ctx.opt.span) || 96))
    : Math.min(
        model === "hrrr" ? 18 : snow ? 120 : 240,
        Math.max(6, Number(ctx.opt.span) || 72),
      );
  const { data: area, failed: noArea } = useArea(raw);
  const { data: run, failed: noRun } = useFeed<Run>(
    `/api/models/run?model=${model}`,
    900_000,
  );
  // `mode: "radar"` is Video 2 (the future radar): the model's reflectivity, hour by hour, no running total.
  const radar = ctx.opt.mode === "radar";
  const p = run?.params.find(
    (x) =>
      x.key ===
      (radar
        ? "refc"
        : swing
          ? "tmp2m"
          : snow
            ? model === "hrrr"
              ? "asnow"
              : "snow6"
            : "apcp"),
  );
  const cycle = run?.cycles[0] ?? "";
  const mask = useMask(area, ctx, colors);
  const [seq, setSeq] = useState<Seq | null>(null);
  const [note, setNote] = useState("Reading the forecast");
  const [failed, setFailed] = useState(false);

  // The forecast frames, hour by hour, then the total at each city.
  const key = `${area?.codes.join("")}|${cycle}|${model}|${span}`;
  useEffect(() => {
    if (!area || !run || !p || !cycle) return;
    let live = true;
    (async () => {
      const { canDraw, drawFrame } = await import("@/features/models/frames");
      if (!canDraw() || !run.tpl) return setFailed(true);
      const box = padBox(area.bounds, 0.1);
      const hours = thin(
        (p.hours ?? run.hours).filter((h) => h >= (radar ? 0 : 1) && h <= span),
        FRAMES,
      );
      if (hours.length < 3) return setFailed(true);
      const tpl = p.coarse ? run.tpl.replace("0p25", "0p50") : run.tpl;
      const points = area.cities.map((c): [number, number] => [c.lat, c.lon]);
      if (swing) {
        // Day over day at the same time of day: hour h is measured against hour h mod 24, so
        // the night's cooling never reads as a front. Three-hourly where it can, so it sweeps.
        const step = span <= 96 ? 3 : 6;
        const hrs: number[] = [];
        for (let h = 24; h <= span; h += step) hrs.push(h);
        const url = (h: number) =>
          fill(tpl, cycle.slice(0, 8), cycle.slice(8), h);
        setNote("Measuring the temperature change");
        const { drawChanges } = await import("@/features/models/frames");
        const outs = await drawChanges({
          bases: Array.from({ length: 24 / step }, (_, k) => ({
            url: url(k * step),
            recipe: p,
          })),
          steps: hrs.map((h) => ({
            url: url(h),
            recipe: p,
            base: (h % 24) / step,
          })),
          cold: {
            recipe: { levels: SWING_COLD.map(([d]) => d) },
            colors: SWING_COLD.map((_, i) => tvc(colors, `tv:swing:cold:${i}`)),
          },
          warm: {
            recipe: { levels: SWING_WARM.map(([d]) => d) },
            colors: SWING_WARM.map((_, i) => tvc(colors, `tv:swing:warm:${i}`)),
          },
          box,
          width: ctx.tier === "low" ? 1100 : 1700,
          points,
        });
        if (!live) return;
        if (outs.length < 3) return setFailed(true);
        // The drop and the rise are two pictures; one canvas holds both.
        const maps = await Promise.all(
          outs.map(async (o) => {
            const [a, b] = await Promise.all([
              createImageBitmap(o.cold),
              createImageBitmap(o.warm),
            ]);
            const c = document.createElement("canvas");
            c.width = a.width;
            c.height = a.height;
            const g = c.getContext("2d")!;
            g.drawImage(a, 0, 0);
            g.drawImage(b, 0, 0);
            a.close();
            b.close();
            return createImageBitmap(c);
          }),
        );
        if (!live) return;
        setSeq({
          bmps: maps,
          hours: hrs.slice(0, outs.length),
          vals: outs.map((o) => o.change ?? []),
          now: outs.map((o) => o.now ?? []),
          box,
        });
        return;
      }
      if (snow && model === "gfs") {
        // GFS has no running snowfall: each six-hour window's rain times its snow share, added up.
        const steps = run.hours.filter((h) => h >= 6 && h <= span);
        if (steps.length < 2) return setFailed(true);
        setNote("Adding up the snowfall forecast");
        const { drawTotals } = await import("@/features/models/frames");
        const outs = await drawTotals({
          steps: steps.map((h) => ({
            url: fill(tpl, cycle.slice(0, 8), cycle.slice(8), h),
            recipe: {
              ...p,
              also: `${h - 6}-${h} hour acc`,
              extra: [`:CSNOW:surface:${h - 6}-${h} hour ave`],
            },
          })),
          colors: p.colors,
          box,
          width: ctx.tier === "low" ? 1100 : 1700,
          points,
        });
        if (!live) return;
        if (outs.length < 2) return setFailed(true);
        const maps = await Promise.all(
          outs.map((o) => createImageBitmap(o.png)),
        );
        if (!live) return;
        setSeq({
          bmps: [await blank(maps[0]), ...maps],
          hours: [0, ...steps.slice(0, outs.length)],
          vals: [area.cities.map(() => 0), ...outs.map((o) => o.values ?? [])],
          box,
        });
        return;
      }
      const got: ({ png: Blob; values: (number | null)[] } | null)[] =
        hours.map(() => null);
      let next = 0;
      let done = 0;
      const worker = async () => {
        while (live && next < hours.length) {
          const i = next++;
          for (let tries = 0; tries < 2 && !got[i]; tries++)
            try {
              const r = await drawFrame(
                {
                  url: fill(tpl, cycle.slice(0, 8), cycle.slice(8), hours[i]),
                  recipe: p,
                  colors: p.colors,
                  box,
                  width: ctx.tier === "low" ? 1100 : 1700,
                  cities: false,
                  points,
                },
                true,
              );
              got[i] = { png: r.png, values: r.values ?? [] };
            } catch {
              /* retried once; a gap ends the build there */
            }
          done++;
          if (live) setNote(`Drawing forecast hour ${done} of ${hours.length}`);
        }
      };
      await Promise.all([worker(), worker(), worker()]);
      if (!live) return;
      // Keep the unbroken run of frames from the start.
      const ok = got.findIndex((g) => !g);
      const n = ok < 0 ? got.length : ok;
      if (n < 3) return setFailed(true);
      const bmps = await Promise.all(
        got.slice(0, n).map((g) => createImageBitmap(g!.png)),
      );
      if (!live) return;
      setSeq({
        bmps: radar ? bmps : [await blank(bmps[0]), ...bmps],
        hours: radar ? hours.slice(0, n) : [0, ...hours.slice(0, n)],
        vals: [
          ...(radar ? [] : [area.cities.map(() => 0)]),
          ...got.slice(0, n).map((g) => g!.values),
        ],
        box,
      });
    })().catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
    // One load per area, run and span.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const dc = useRef<HTMLCanvasElement | null>(null);
  const cityShow = useRef<{ ci: number; box: Rect }[] | null>(null);
  const cityKey = useRef("");
  const inside = useRef<HTMLCanvasElement | null>(null);

  // The picture at second `sec`: which two forecast frames it sits between and how far.
  const at = (sec: number) => {
    const build = Math.min(1, Math.max(0, (sec % RAIN_CLIP) - INTRO) / BUILD);
    const q = sec % RAIN_CLIP < INTRO ? 0 : ease(build);
    const f = q * ((seq?.bmps.length ?? 1) - 1);
    const i = Math.min(Math.floor(f), Math.max(0, (seq?.bmps.length ?? 1) - 2));
    return { q, i, k: f - i };
  };

  useClipLoop((sec) => {
    const c = dc.current;
    if (!c || !seq || !inside.current) return;
    const { i, k } = at(sec);
    const g = c.getContext("2d")!;
    g.clearRect(0, 0, c.width, c.height);
    g.globalAlpha = 1;
    g.drawImage(seq.bmps[i], 0, 0, c.width, c.height);
    if (k > 0.001) {
      g.globalAlpha = k;
      g.drawImage(seq.bmps[i + 1], 0, 0, c.width, c.height);
      g.globalAlpha = 1;
    }
    // Rain shows only inside the spotlight.
    g.globalCompositeOperation = "destination-in";
    g.drawImage(inside.current, 0, 0);
    g.globalCompositeOperation = "source-over";
  }, !!seq);

  useMapScene(
    (kit) => {
      if (!area || !seq) return;
      const c = document.createElement("canvas");
      c.width = seq.bmps[0].width;
      c.height = seq.bmps[0].height;
      dc.current = c;
      cityShow.current = null;
      const cut = document.createElement("canvas");
      cut.width = c.width;
      cut.height = c.height;
      const cg = cut.getContext("2d")!;
      cg.fillStyle = "#000";
      traceStates(cg, area, seq.box, c.width, c.height);
      cg.fill("nonzero");
      inside.current = cut;
      const [w, s, e, n] = seq.box;
      kit.src("rb-data", {
        type: "canvas",
        canvas: c,
        animate: true,
        coordinates: [
          [w, n],
          [e, n],
          [e, s],
          [w, s],
        ],
      });
      kit.layer({
        id: "rb-data",
        type: "raster",
        source: "rb-data",
        paint: {
          "raster-opacity": 0.9,
          "raster-fade-duration": 0,
          "raster-resampling": "linear",
        },
      });
      addSpotlight(kit, area, mask, colors);
      const cam = areaCam(kit, area, ctx);
      kit.shot(cam, { ...cam, zoom: cam.zoom + 0.1 });
      ctx.done();
      return () => {
        dc.current = null;
        inside.current = null;
      };
    },
    [area, seq, mask],
  );

  useEffect(() => {
    if (area)
      ctx.title({
        kick: radar
          ? "Future radar"
          : swing
            ? "Temperature swing"
            : snow
              ? "Snow forecast"
              : "Rain forecast",
        title: `${areaName(area.codes).replace(/^the /, "The ")}|${radar ? "Future Radar" : swing ? "Temperature Swing" : snow ? "Snowfall Build-Up" : "Rain Build-Up"}`,
        sub: swing
          ? swingLine(seq, cycle ? cycleMs(cycle) : 0, areaZone(area.codes))
          : radar
            ? `HRRR model simulated radar, the next ${seq ? seq.hours[seq.hours.length - 1] : span} hours`
            : `${model === "hrrr" ? "HRRR" : "GFS"} model, running ${snow ? "snowfall" : "total"} for the next ${seq ? seq.hours[seq.hours.length - 1] : span} hours`,
      });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [area, model, seq, radar, snow, swing, cycle]);
  useEffect(() => {
    if (noArea || noRun || failed) ctx.done();
    // ctx.done is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noArea, noRun, failed]);

  const tz = area ? areaZone(area.codes) : "America/New_York";
  const start = cycle ? cycleMs(cycle) : 0;
  const ramp = useMemo(() => {
    if (swing) {
      const side = (list: [number, string][], key: string) => (d: number) => {
        let c = tvc(colors, `${key}0`);
        list.forEach(([x], i) => {
          if (d >= x) c = tvc(colors, `${key}${i}`);
        });
        return c;
      };
      const cold = side(SWING_COLD, "tv:swing:cold:");
      const warm = side(SWING_WARM, "tv:swing:warm:");
      return (v: number) => (v < 0 ? cold(-v) : warm(v));
    }
    const lv = p?.levels ?? [];
    return (v: number) => {
      let c = p?.colors[0] ?? "#c7e9c0";
      lv.forEach((x, i) => {
        if (v >= x) c = p?.colors[Math.min(i, p.colors.length - 1)] ?? c;
      });
      return c;
    };
  }, [p, swing, colors]);

  // The swing's biggest change among all the area's cities by the last picture, for the title and
  // the held "biggest swing" tag alike.
  const swingTop = useMemo(() => {
    if (!swing || !seq || !area) return null;
    let at = -1;
    let v = 0;
    seq.vals[seq.vals.length - 1].forEach((x, i) => {
      if (x != null && Math.abs(x) > Math.abs(v)) {
        v = x;
        at = i;
      }
    });
    return at < 0 ? null : { v, n: area.cities[at].n };
  }, [swing, seq, area]);

  const show = swing ? degrees : snow ? snowIn : inches;
  const draw = (h: HudCtx) => {
    if (!seq || !area || !p) return;
    const { g, w, u } = h;
    const { i, k } = at(h.sec);
    const f = i + k;
    // Hours into the run, between this picture and the next.
    const j = Math.min(i + 1, seq.hours.length - 1);
    const fh = seq.hours[i] + (seq.hours[j] - seq.hours[i]) * k;
    const last = seq.hours[seq.hours.length - 1];
    const accent = tvc(colors, "tv:vid:edge");
    const panel = tvc(colors, "tv:vid:panel");
    const total = tvc(colors, "tv:vid:total");
    const chipW = 340;
    const chipX = h.portrait ? w - (chipW + 32) * u : w - (chipW + 40) * u;
    const chipY = h.portrait ? h.h * 0.205 : 40 * u;
    drawTimeChip(h, {
      x: chipX,
      y: chipY,
      w: chipW,
      stamp: stamp(start + fh * 3_600_000, tz),
      p: last ? fh / last : 0,
      ticks: dayTicks(start, start + last * 3_600_000, tz),
      accent,
      panel,
      tag: "FORECAST",
    });
    if (radar) return;
    // Each big city's own number, climbing with the map.
    const m = ctx.map as unknown as {
      project: (l: [number, number]) => { x: number; y: number };
    } | null;
    if (!m) return;
    const sizeKey = `${Math.round(w)}x${Math.round(h.h)}`;
    if (!cityShow.current || cityKey.current !== sizeKey) {
      cityKey.current = sizeKey;
      cityShow.current = pickCallouts(
        h,
        area.cities,
        (l) => m.project(l),
        swing ? (c) => `${c.n.toUpperCase()} · 100°` : undefined,
        [
          // The title, the clock chip and the storm-total tag, and the legend.
          [0, 0, w * (h.portrait ? 0.8 : 0.7), h.h * (h.portrait ? 0.2 : 0.22)],
          [chipX, chipY, w, chipY + 240 * u],
          h.portrait ? [0, h.h * 0.7, w, h.h] : [w * 0.5, h.h * 0.72, w, h.h],
          // The storm-total tag at the end.
          h.portrait
            ? [w * 0.08, h.h * 0.7 - 96 * u, w * 0.92, h.h * 0.7]
            : [w * 0.4, chipY + 150 * u, w, chipY + 240 * u],
        ],
      );
    }
    const top = { v: swing ? 0 : -1, n: "" };
    for (const { ci, box } of cityShow.current) {
      const c = area.cities[ci];
      const a = seq.vals[i][ci];
      const b = seq.vals[j][ci];
      const v =
        a == null && b == null
          ? null
          : (a ?? 0) + ((b ?? a ?? 0) - (a ?? 0)) * k;
      // The swing's own temperature, between the two pictures.
      const t0 = seq.now?.[i]?.[ci];
      const t1 = seq.now?.[j]?.[ci];
      const temp =
        t0 == null && t1 == null
          ? null
          : (t0 ?? 0) + ((t1 ?? t0 ?? 0) - (t0 ?? 0)) * k;
      const s = m.project([c.lon, c.lat]);
      const col =
        v != null && (swing ? Math.abs(v) >= 2 : v >= (snow ? 0.05 : 0.01))
          ? ramp(v)
          : alpha(h.ink, 0.6);
      g.save();
      g.beginPath();
      g.arc(s.x, s.y, 6 * u, 0, Math.PI * 2);
      g.fillStyle = "#fff";
      g.shadowColor = col;
      g.shadowBlur = 10 * u;
      g.fill();
      g.restore();
      // The pill sits where `pickCallouts` found room, tied to its dot by a short line.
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
        swing && temp != null
          ? `${c.n.toUpperCase()} · ${Math.round(temp)}°`
          : c.n.toUpperCase(),
        x0 + 12 * u,
        y0 + 26 * u,
      );
      g.letterSpacing = "0px";
      if (v != null) {
        g.font = `800 ${40 * u}px ${h.font.display}`;
        g.fillStyle = col;
        g.fillText(show(v), x0 + 12 * u, y1 - 14 * u);
      }
      if (
        swing ? v != null && Math.abs(v) > Math.abs(top.v) : (v ?? -1) > top.v
      ) {
        top.v = v ?? -1;
        top.n = c.n;
      }
    }
    // The last picture: the storm total.
    const fin = Math.min(
      1,
      Math.max(0, (h.sec % RAIN_CLIP) - (INTRO + BUILD)) / 0.8,
    );
    const big = swing ? (swingTop ?? { v: 0, n: "" }) : top;
    const wet = swing ? Math.abs(big.v) >= 3 : big.v >= (snow ? 0.1 : 0.01);
    if (f >= seq.bmps.length - 1.001 && fin > 0 && (wet || snow || swing)) {
      g.save();
      g.globalAlpha = fin;
      const text = wet
        ? `${swing ? "BIGGEST SWING" : "STORM TOTAL"}  ${show(big.v)} ${big.n.toUpperCase()}`
        : swing
          ? "NO BIG TEMPERATURE SWING IN THIS FORECAST"
          : "NO MEASURABLE SNOW IN THIS FORECAST";
      g.font = `800 ${34 * u}px ${h.font.display}`;
      const bw = g.measureText(text).width + 44 * u;
      const bx = h.portrait ? (w - bw) / 2 : w - 40 * u - bw;
      const by = h.portrait ? h.h * 0.7 - 80 * u : chipY + 160 * u;
      rr(g, Math.max(10 * u, bx), by, bw, 62 * u, 31 * u);
      g.fillStyle = alpha(panel, 0.92);
      g.fill();
      g.lineWidth = 2.5 * u;
      g.strokeStyle = total;
      g.stroke();
      g.textBaseline = "middle";
      g.textAlign = "left";
      g.fillStyle = total;
      g.fillText(text, Math.max(10 * u, bx) + 22 * u, by + 33 * u);
      g.restore();
    }
  };

  if (noArea || noRun || failed)
    return (
      <p className={sc.note}>
        {noArea
          ? "The map boundaries aren't answering right now"
          : "This model run isn't answering right now"}
      </p>
    );
  if (!seq || !p)
    return <p className={sc.note}>{area ? note : "Getting the area"}</p>;

  const lv = p.levels ?? [];
  const items = swing
    ? [
        ...SWING_COLD.map(([d], q) => ({
          label: `−${d}°`,
          color: tvc(colors, `tv:swing:cold:${q}`),
        })).reverse(),
        ...SWING_WARM.map(([d], q) => ({
          label: `+${d}°`,
          color: tvc(colors, `tv:swing:warm:${q}`),
        })),
      ]
    : p.colors.slice(0, lv.length || p.colors.length).map((c, j) => ({
        label: `${lv[j] ?? j}${radar ? "" : '"'}`,
        color: c,
      }));
  const run0 = cycle ? `${cycle.slice(8)}Z` : "";
  const hrs = seq.hours[seq.hours.length - 1];
  return (
    <>
      <Hud draw={draw} />
      <LegendCard
        title={
          radar
            ? "Simulated radar, dBZ (model forecast)"
            : swing
              ? "Temperature change, °F (model forecast)"
              : snow
                ? "Snowfall total, inches (model forecast)"
                : "Rain total, inches (model forecast)"
        }
        items={items}
        foot={`${model === "hrrr" ? "HRRR" : "GFS"} ${run0} run · through hour ${hrs}${swing ? ` · vs. the same time of day on day one, city numbers are the model's` : radar ? " · a forecast, not live radar" : snow && model === "gfs" ? " · 10:1 snow-to-liquid, city numbers are the model's" : " · city numbers are the model's"}`}
      />
    </>
  );
}

type Rect = [number, number, number, number];

/** A change in degrees, signed: −34°, +8°, 0°. */
const degrees = (v: number) => {
  const n = Math.round(v);
  return `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n)}°`;
};

/**
 * The title line: the biggest change among the area's cities by the last picture ("Up to 34°
 * colder by FRI 7 PM"), or what the picture shows when nothing swings much.
 */
function swingLine(seq: Seq | null, start: number, tz: string) {
  if (!seq) return "GFS model, change in temperature";
  const fin = seq.vals[seq.vals.length - 1].filter(
    (x): x is number => x != null,
  );
  const lo = Math.min(0, ...fin);
  const hi = Math.max(0, ...fin);
  const big = -lo >= hi ? lo : hi;
  const day = (h: number) => stamp(start + h * 3_600_000, tz);
  if (Math.abs(big) < 3)
    return "GFS model, change from the same time of day on day one";
  const end = day(seq.hours[seq.hours.length - 1]);
  return `Up to ${Math.round(Math.abs(big))}° ${big < 0 ? "colder" : "warmer"} by ${end.day} ${end.time} · GFS model`;
}

/** 0.4" under ten inches, whole inches past that. */
const snowIn = (v: number) => `${v >= 10 ? Math.round(v) : v.toFixed(1)}"`;

/** 0.04" under an inch, 1.3" up to ten, whole inches past that. */
const inches = (v: number) =>
  `${v >= 10 ? Math.round(v) : v >= 1 ? v.toFixed(1) : v.toFixed(2)}"`;

/**
 * The cities to label, biggest first, each with the spot for its pill (above or below its dot,
 * to the right or left) that is on the picture and clear of the title, the chip, the legend and
 * every pill already placed.
 */
function pickCallouts(
  h: HudCtx,
  cities: AreaData["cities"],
  project: (l: [number, number]) => { x: number; y: number },
  /** The text a pill has to fit (the biggest it will show); the name by default. */
  label: ((c: AreaData["cities"][number]) => string) | undefined,
  taken: Rect[],
) {
  const { g, u, w } = h;
  const out: { ci: number; box: Rect }[] = [];
  const max = cities.length > 20 ? 9 : 7;
  g.save();
  g.font = `700 ${15 * u}px ${h.font.mono}`;
  g.letterSpacing = `${1.6 * u}px`;
  const boxes = [...taken];
  const dots: { x: number; y: number }[] = [];
  for (let ci = 0; ci < cities.length && out.length < max; ci++) {
    const c = cities[ci];
    const s = project([c.lon, c.lat]);
    // One label per cluster: a suburb never stands next to its big city.
    if (dots.some((d) => Math.hypot(d.x - s.x, d.y - s.y) < 150 * u)) continue;
    const pw = Math.max(
      g.measureText(label ? label(c) : c.n.toUpperCase()).width + 26 * u,
      118 * u,
    );
    const ph = 84 * u;
    const spots: Rect[] = [
      [s.x + 8 * u, s.y - ph - 8 * u, s.x + 8 * u + pw, s.y - 8 * u],
      [s.x + 8 * u, s.y + 8 * u, s.x + 8 * u + pw, s.y + 8 * u + ph],
      [s.x - 8 * u - pw, s.y - ph - 8 * u, s.x - 8 * u, s.y - 8 * u],
      [s.x - 8 * u - pw, s.y + 8 * u, s.x - 8 * u, s.y + 8 * u + ph],
    ];
    const box = spots.find(
      (r) =>
        r[0] > 6 &&
        r[2] < w - 6 &&
        r[1] > 6 &&
        r[3] < h.h - 6 &&
        !boxes.some(
          (b) => r[0] < b[2] && r[2] > b[0] && r[1] < b[3] && r[3] > b[1],
        ),
    );
    if (!box) continue;
    boxes.push(box);
    dots.push(s);
    out.push({ ci, box });
  }
  g.restore();
  return out;
}

/** An empty picture the size of `like`: the map before any rain has fallen. */
async function blank(like: ImageBitmap) {
  const c = document.createElement("canvas");
  c.width = like.width;
  c.height = like.height;
  return createImageBitmap(c);
}

export type { AreaData };
