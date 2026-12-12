"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { fill } from "@/lib/models/tpl";
import type { Recipe } from "@/lib/models/core";
import { dayWindows, highColor, HIGH_STEPS } from "@/lib/map/highs";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useMapScene, useScene } from "../core";
import { LegendCard } from "./kit";
import { Hud, alpha, ease, rr, useClipLoop, type HudCtx } from "./video/clip";
import { traceStates, useMask, type AreaData } from "./video/area";
import { pickCallouts } from "./video/callouts";
import sc from "./Scenes.module.css";

/**
 * The week's highs (Jay's Social Corner, upgrade list A6): the lower 48 painted with the GFS
 * model's forecast high for each of the next seven days, one day after another, each blending
 * into the next so the warm air visibly sweeps across the country. A weekday plate and a rail of
 * seven days keep the place in the week, the big cities print their own high and count to the
 * next day's, and the last seconds name the warmest and the coldest high of the week. The fields
 * are NOAA's own, read on this device (or the render server) and painted by the model pages' code.
 * A day's high is the highest value over the day's three-hourly fields (12Z to 12Z, so every
 * afternoon in the country is inside one window).
 */
type P = Recipe & { key: string; coarse?: boolean };
type Run = { tpl: string | null; cycles: string[]; params: P[] };
type Seq = {
  bmps: ImageBitmap[];
  /** The date (YYYY-MM-DD) of each day's afternoon. */
  dates: string[];
  /** Per day, the high at each of CITIES. */
  high: (number | null)[][];
  box: [number, number, number, number];
};

/** The big cities that print a number: spread over the country so the pills never crowd. */
const CITIES: { n: string; lat: number; lon: number }[] = [
  { n: "New York", lat: 40.71, lon: -74.0 },
  { n: "Los Angeles", lat: 34.05, lon: -118.24 },
  { n: "Chicago", lat: 41.88, lon: -87.63 },
  { n: "Dallas", lat: 32.78, lon: -96.8 },
  { n: "Houston", lat: 29.76, lon: -95.37 },
  { n: "Atlanta", lat: 33.75, lon: -84.39 },
  { n: "Miami", lat: 25.76, lon: -80.19 },
  { n: "Denver", lat: 39.74, lon: -104.99 },
  { n: "Phoenix", lat: 33.45, lon: -112.07 },
  { n: "Seattle", lat: 47.61, lon: -122.33 },
  { n: "Minneapolis", lat: 44.98, lon: -93.27 },
  { n: "Boston", lat: 42.36, lon: -71.06 },
  { n: "Kansas City", lat: 39.1, lon: -94.58 },
  { n: "Salt Lake City", lat: 40.76, lon: -111.89 },
  { n: "San Francisco", lat: 37.77, lon: -122.42 },
  { n: "Nashville", lat: 36.16, lon: -86.78 },
  { n: "Oklahoma City", lat: 35.47, lon: -97.52 },
  { n: "Detroit", lat: 42.33, lon: -83.05 },
  { n: "Charlotte", lat: 35.23, lon: -80.84 },
  { n: "Las Vegas", lat: 36.17, lon: -115.14 },
  { n: "Billings", lat: 45.78, lon: -108.5 },
  { n: "New Orleans", lat: 29.95, lon: -90.07 },
  { n: "Omaha", lat: 41.26, lon: -95.93 },
  { n: "Albuquerque", lat: 35.08, lon: -106.65 },
  { n: "Pittsburgh", lat: 40.44, lon: -79.99 },
  { n: "Portland", lat: 45.52, lon: -122.68 },
  { n: "San Antonio", lat: 29.42, lon: -98.49 },
  { n: "Fargo", lat: 46.88, lon: -96.79 },
];
const BOUNDS: [number, number, number, number] = [-125, 24.3, -66.8, 49.6];
const FIELD_BOX: [number, number, number, number] = [-130, 21, -62, 53];
const INTRO = 1.3;
const OUTRO = 3.2;
export const WEEK_HIGHS_CLIP = 16.5;
const DAYS = [
  "SUNDAY",
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
];
const MONTHS = [
  "JAN",
  "FEB",
  "MAR",
  "APR",
  "MAY",
  "JUN",
  "JUL",
  "AUG",
  "SEP",
  "OCT",
  "NOV",
  "DEC",
];
const weekday = (date: string) =>
  DAYS[new Date(`${date}T12:00:00Z`).getUTCDay()];
const dayLabel = (date: string) =>
  `${MONTHS[+date.slice(5, 7) - 1]} ${+date.slice(8, 10)}`;
const LEGEND_AT = [0, 20, 40, 60, 70, 80, 90, 100, 110];

export default function WeekHighs() {
  const ctx = useScene();
  const colors = useColors();
  const { data: run, failed: noRun } = useFeed<Run>(
    "/api/models/run?model=gfs",
    900_000,
  );
  const { data: area, failed: noArea } = useFeed<AreaData>(
    "/api/maps/conus",
    86_400_000,
  );
  const mask = useMask(area, ctx, colors);
  const inside = useRef<HTMLCanvasElement | null>(null);
  const p = run?.params.find((x) => x.key === "tmp2m");
  const cycle = run?.cycles[0] ?? "";
  const [seq, setSeq] = useState<Seq | null>(null);
  const [note, setNote] = useState("Reading the forecast");
  const [failed, setFailed] = useState(false);
  const dc = useRef<HTMLCanvasElement | null>(null);
  const cityShow = useRef<
    { ci: number; box: [number, number, number, number] }[] | null
  >(null);
  const cityKey = useRef("");

  const key = `${cycle}|${ctx.tier}`;
  useEffect(() => {
    if (!run?.tpl || !p || !cycle) return;
    let live = true;
    (async () => {
      const { canDraw, drawHighs } = await import("@/features/models/frames");
      if (!canDraw()) return setFailed(true);
      const days = dayWindows(cycle, 7);
      if (days.length < 3) return setFailed(true);
      // Half-degree files: a quarter of the download, and plenty for a country-wide picture.
      const tpl = run.tpl!.replace("0p25", "0p50");
      setNote("Finding each day's high");
      const outs = await drawHighs({
        days: days.map((d) => ({
          steps: d.hours.map((h) => ({
            url: fill(tpl, cycle.slice(0, 8), cycle.slice(8), h),
            recipe: p,
          })),
        })),
        recipe: { levels: HIGH_STEPS.map(([a]) => a), full: true },
        colors: HIGH_STEPS.map((_, i) => tvc(colors, `tv:highs:${i}`)),
        box: FIELD_BOX,
        width: ctx.tier === "low" ? 1100 : 1800,
        points: CITIES.map((c): [number, number] => [c.lat, c.lon]),
      });
      if (!live) return;
      if (outs.length < 3) return setFailed(true);
      const bmps = await Promise.all(outs.map((o) => createImageBitmap(o.png)));
      if (!live) return;
      setSeq({
        bmps,
        dates: days.slice(0, outs.length).map((d) => d.date),
        high: outs.map((o) => o.high ?? []),
        box: FIELD_BOX,
      });
    })().catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
    // One load per model run.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, !!run?.tpl, !!p]);

  const n = seq?.bmps.length ?? 1;
  const dayLen = (WEEK_HIGHS_CLIP - INTRO - OUTRO) / n;
  // Where the clip is: which day, and how far through the blend from the day before.
  const at = (sec: number) => {
    const t = sec % WEEK_HIGHS_CLIP;
    const d = Math.min(n - 1e-6, Math.max(0, (t - INTRO) / dayLen));
    const i = Math.floor(d);
    const k = ease(Math.min(1, (d - i) / 0.45));
    return { t, i, k, intro: Math.min(1, t / INTRO) };
  };

  useClipLoop((sec) => {
    const c = dc.current;
    if (!c || !seq || !inside.current) return;
    const { i, k, intro } = at(sec);
    const g = c.getContext("2d")!;
    g.clearRect(0, 0, c.width, c.height);
    const from = i > 0 ? seq.bmps[i - 1] : null;
    g.globalAlpha = ease(intro) * (from ? 1 : k);
    if (from) g.drawImage(from, 0, 0, c.width, c.height);
    else g.drawImage(seq.bmps[i], 0, 0, c.width, c.height);
    if (from) {
      g.globalAlpha = ease(intro) * k;
      g.drawImage(seq.bmps[i], 0, 0, c.width, c.height);
    }
    g.globalAlpha = 1;
    // The highs show only inside the country.
    g.globalCompositeOperation = "destination-in";
    g.drawImage(inside.current, 0, 0);
    g.globalCompositeOperation = "source-over";
  }, !!seq);

  useMapScene(
    (kit) => {
      // The dimming outside the country is made once the outlines are in; the first frame has it.
      if (!seq || !area || !mask) return;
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
      const [w, s, e, nn] = seq.box;
      kit.src("wh-data", {
        type: "canvas",
        canvas: c,
        animate: true,
        coordinates: [
          [w, nn],
          [e, nn],
          [e, s],
          [w, s],
        ],
      });
      kit.layer({
        id: "wh-data",
        type: "raster",
        source: "wh-data",
        paint: {
          "raster-opacity": 0.92,
          "raster-fade-duration": 0,
          "raster-resampling": "linear",
        },
      });
      // Everything outside the country goes dark; the states are drawn as fine lines.
      if (mask) {
        kit.src("wh-mask", {
          type: "image",
          url: mask.url,
          coordinates: mask.coordinates,
        });
        kit.layer({
          id: "wh-mask",
          type: "raster",
          source: "wh-mask",
          paint: {
            "raster-opacity": 1,
            "raster-fade-duration": 0,
            "raster-resampling": "linear",
          },
        });
      }
      kit.src("wh-states", { type: "geojson", data: area.states });
      kit.layer({
        id: "wh-states",
        type: "line",
        source: "wh-states",
        layout: { "line-join": "round" },
        paint: {
          "line-color": alpha(tvc(colors, "tv:vid:county"), 0.55),
          "line-width": ["interpolate", ["linear"], ["zoom"], 3, 0.7, 6, 1.4],
        },
      });
      const cam = kit.fit(
        BOUNDS,
        ctx.portrait
          ? { top: 0.2, bottom: 0.3, left: 0.03, right: 0.03 }
          : { top: 0.2, bottom: 0.14, left: 0.06, right: 0.06 },
      );
      kit.shot(cam, { ...cam, zoom: cam.zoom + 0.12 });
      ctx.done();
      return () => {
        dc.current = null;
        inside.current = null;
      };
    },
    [area, seq, mask],
  );

  const week = useMemo(() => {
    if (!seq) return null;
    let hot = { v: -Infinity, c: "", d: 0 };
    let cold = { v: Infinity, c: "", d: 0 };
    seq.high.forEach((row, d) =>
      row.forEach((v, ci) => {
        if (v == null) return;
        if (v > hot.v) hot = { v, c: CITIES[ci].n, d };
        if (v < cold.v) cold = { v, c: CITIES[ci].n, d };
      }),
    );
    return Number.isFinite(hot.v) ? { hot, cold } : null;
  }, [seq]);

  useEffect(() => {
    if (!seq) return;
    const last = seq.dates.length - 1;
    ctx.title({
      kick: "Week ahead",
      title: "The Week's|Highs",
      sub: `${weekday(seq.dates[0])} to ${weekday(seq.dates[last])}, ${dayLabel(seq.dates[0])} to ${dayLabel(seq.dates[last])} · GFS model`,
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seq]);
  useEffect(() => {
    if (noRun || noArea || failed) ctx.done();
    // ctx.done is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noRun, noArea, failed]);

  const draw = (h: HudCtx) => {
    if (!seq) return;
    const { g, w, u } = h;
    const { i, k, intro } = at(h.sec);
    const tNow = h.sec % WEEK_HIGHS_CLIP;
    const accent = tvc(colors, "tv:vid:edge");
    const panel = tvc(colors, "tv:vid:panel");
    const total = tvc(colors, "tv:vid:total");
    const hi = (v: number) =>
      highColor(
        v,
        HIGH_STEPS.map((_, q) => tvc(colors, `tv:highs:${q}`)),
      );
    // The weekday plate and the rail of days.
    const plateW = 360 * u;
    const plateX = h.portrait ? w - plateW - 32 * u : w - plateW - 40 * u;
    const plateY = h.portrait ? h.h * 0.205 : 40 * u;
    g.save();
    g.globalAlpha = ease(intro);
    rr(g, plateX, plateY, plateW, 196 * u, 22 * u);
    g.fillStyle = alpha(panel, 0.9);
    g.fill();
    g.lineWidth = 2 * u;
    g.strokeStyle = alpha(accent, 0.9);
    g.stroke();
    g.textBaseline = "alphabetic";
    g.textAlign = "left";
    g.font = `700 ${15 * u}px ${h.font.mono}`;
    g.letterSpacing = `${3 * u}px`;
    g.fillStyle = alpha(accent, 0.95);
    g.fillText(
      `DAY ${i + 1} OF ${seq.dates.length}`,
      plateX + 24 * u,
      plateY + 40 * u,
    );
    g.letterSpacing = "0px";
    g.font = `800 ${62 * u}px ${h.font.display}`;
    g.fillStyle = h.ink;
    g.fillText(weekday(seq.dates[i]), plateX + 24 * u, plateY + 106 * u);
    g.font = `700 ${22 * u}px ${h.font.mono}`;
    g.letterSpacing = `${2 * u}px`;
    g.fillStyle = alpha(h.ink, 0.72);
    g.fillText(dayLabel(seq.dates[i]), plateX + 24 * u, plateY + 140 * u);
    g.letterSpacing = "0px";
    // Seven pills; the day on screen is lit and the days before it are filled in.
    const gap = 8 * u;
    const pw =
      (plateW - 48 * u - gap * (seq.dates.length - 1)) / seq.dates.length;
    seq.dates.forEach((_, d) => {
      const x = plateX + 24 * u + d * (pw + gap);
      const on = d === i;
      rr(g, x, plateY + 160 * u, pw, 12 * u, 6 * u);
      g.fillStyle = on
        ? accent
        : d < i
          ? alpha(accent, 0.5)
          : alpha(h.ink, 0.16);
      if (on) {
        g.shadowColor = accent;
        g.shadowBlur = 14 * u;
      }
      g.fill();
      g.shadowBlur = 0;
    });
    g.restore();
    // Each big city's own high, counting from the day before to this one.
    const m = ctx.map as unknown as {
      project: (l: [number, number]) => { x: number; y: number };
    } | null;
    if (!m) return;
    const sizeKey = `${Math.round(w)}x${Math.round(h.h)}`;
    if (!cityShow.current || cityKey.current !== sizeKey) {
      cityKey.current = sizeKey;
      cityShow.current = pickCallouts(
        h,
        CITIES,
        (l) => m.project(l),
        (c) => `${c.n.toUpperCase()} · 100°`,
        [
          [0, 0, w * (h.portrait ? 0.8 : 0.7), h.h * (h.portrait ? 0.2 : 0.22)],
          [plateX, plateY, w, plateY + 210 * u],
          h.portrait ? [0, h.h * 0.7, w, h.h] : [w * 0.5, h.h * 0.72, w, h.h],
          h.portrait
            ? [w * 0.04, h.h * 0.7 - 150 * u, w * 0.96, h.h * 0.7]
            : [w * 0.3, plateY + 210 * u, w, plateY + 360 * u],
        ],
        11,
      );
    }
    for (const { ci, box } of cityShow.current) {
      const c = CITIES[ci];
      const a = i > 0 ? seq.high[i - 1][ci] : null;
      const b = seq.high[i][ci];
      const v = b == null ? null : a == null ? b : a + (b - a) * k;
      if (v == null) continue;
      const col = hi(v);
      const s = m.project([c.lon, c.lat]);
      const pop = ease(Math.min(1, Math.max(0, (tNow - 0.5) / 0.8)));
      g.save();
      g.globalAlpha = pop;
      g.beginPath();
      g.arc(s.x, s.y, 6 * u, 0, Math.PI * 2);
      g.fillStyle = "#fff";
      g.shadowColor = col;
      g.shadowBlur = 12 * u;
      g.fill();
      g.shadowBlur = 0;
      const [x0, y0, x1, y1] = box;
      g.strokeStyle = alpha(col, 0.85);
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
      g.strokeStyle = alpha(col, 0.95);
      g.stroke();
      g.font = `700 ${15 * u}px ${h.font.mono}`;
      g.letterSpacing = `${1.6 * u}px`;
      g.fillStyle = alpha(h.ink, 0.78);
      g.fillText(c.n.toUpperCase(), x0 + 12 * u, y0 + 26 * u);
      g.letterSpacing = "0px";
      g.font = `800 ${40 * u}px ${h.font.display}`;
      g.fillStyle = col;
      g.fillText(`${Math.round(v)}°`, x0 + 12 * u, y1 - 14 * u);
      g.restore();
    }
    // The last seconds: the warmest and the coldest high of the week.
    const fin = ease(
      Math.min(1, Math.max(0, tNow - (WEEK_HIGHS_CLIP - OUTRO) - 0.2) / 0.9),
    );
    if (fin > 0 && week) {
      g.save();
      g.globalAlpha = fin;
      const lines: [string, string, string][] = [
        [
          "WARMEST HIGH",
          `${week.hot.c.toUpperCase()}  ${Math.round(week.hot.v)}°`,
          weekday(seq.dates[week.hot.d]).slice(0, 3),
        ],
        [
          "COLDEST HIGH",
          `${week.cold.c.toUpperCase()}  ${Math.round(week.cold.v)}°`,
          weekday(seq.dates[week.cold.d]).slice(0, 3),
        ],
      ];
      lines.forEach(([tag, text, day], q) => {
        g.font = `800 ${32 * u}px ${h.font.display}`;
        const bw = g.measureText(text).width + 270 * u;
        const bx = h.portrait ? (w - bw) / 2 : w - 40 * u - bw;
        const by =
          (h.portrait ? h.h * 0.7 - 168 * u : plateY + 230 * u) + q * 74 * u;
        const col = q === 0 ? hi(week.hot.v) : hi(week.cold.v);
        rr(g, Math.max(10 * u, bx), by, bw, 62 * u, 31 * u);
        g.fillStyle = alpha(panel, 0.93);
        g.fill();
        g.lineWidth = 2.5 * u;
        g.strokeStyle = q === 0 ? total : col;
        g.stroke();
        g.textBaseline = "middle";
        g.textAlign = "left";
        g.font = `700 ${14 * u}px ${h.font.mono}`;
        g.letterSpacing = `${2 * u}px`;
        g.fillStyle = alpha(h.ink, 0.7);
        g.fillText(tag, Math.max(10 * u, bx) + 24 * u, by + 32 * u);
        g.letterSpacing = "0px";
        g.font = `800 ${32 * u}px ${h.font.display}`;
        g.fillStyle = col;
        g.fillText(text, Math.max(10 * u, bx) + 190 * u, by + 33 * u);
        g.font = `700 ${16 * u}px ${h.font.mono}`;
        g.fillStyle = alpha(h.ink, 0.75);
        g.fillText(day, Math.max(10 * u, bx) + bw - 62 * u, by + 33 * u);
      });
      g.restore();
    }
  };

  if (noRun || noArea || failed)
    return (
      <p className={sc.note}>
        {noRun
          ? "This model run isn't answering right now"
          : noArea
            ? "The map outlines aren't answering right now"
            : "The forecast files aren't answering right now"}
      </p>
    );
  if (!seq)
    return <p className={sc.note}>{run ? note : "Getting the model run"}</p>;
  const items = HIGH_STEPS.map(([a], q) => ({
    at: a,
    label: `${a}°`,
    color: tvc(colors, `tv:highs:${q}`),
  }))
    .filter((x) => LEGEND_AT.includes(x.at))
    .map(({ label, color }) => ({ label, color }));
  return (
    <>
      <Hud draw={draw} />
      <LegendCard
        title="Forecast high, °F"
        items={items}
        foot={`GFS ${cycle.slice(8)}Z run · each day is the highest of its three-hourly forecasts`}
      />
    </>
  );
}
