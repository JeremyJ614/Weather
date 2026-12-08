"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { pick } from "@/lib/colors/pick";
import { AURORA_RAMP, kpBand, kpNeeded, viewLineLat } from "@/lib/aurora/style";
import { areaName, areaZone } from "@/lib/map/areas";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useMapScene, useScene } from "../core";
import { LegendCard } from "./kit";
import {
  Hud,
  addDays,
  alpha,
  ease,
  haloText,
  localDate,
  rr,
  stamp,
  useClipLoop,
  zonedMidnight,
  type HudCtx,
} from "./video/clip";
import { addSpotlight, useArea } from "./video/area";
import { pickCallouts, type Place, type Rect } from "./video/callouts";
import { AURORA_SECTOR, field, hex, merc, ovationSampler } from "./video/field";
import sc from "./Scenes.module.css";

/**
 * Video 5, aurora tonight (Jay's Social Corner; pick N10): NOAA's oval forecast washing in from the
 * north, the pink view line drawing across the map, the planetary Kp counting up beside the next
 * day and a half of three-hour Kp bars with tonight's peak marked, and big northern cities each
 * showing the Kp it takes to see the lights from there (lit green when tonight's peak reaches
 * it). The oval, the lines and Kp are NOAA SWPC's; the "Kp needed" per latitude is Aurora Center's
 * own table, and the colors are the ones the owner set for Aurora Center.
 */
export const AURORA_CLIP = 14.5;
/** Seconds on the clip when each part arrives. */
const T = {
  oval: [0.6, 3.4],
  line: [2.6, 5.6],
  panel: [3.0, 3.8],
  count: [3.2, 4.6],
  bars: [4.0, 5.8],
  peak: [6.0, 6.8],
  pills: 7.0,
  step: 0.45,
  verdict: 10.6,
} as const;
const span = (t: number, [a, b]: readonly [number, number]) =>
  Math.min(1, Math.max(0, (t - a) / (b - a)));
const H3 = 3 * 3_600_000;

type Ovation = {
  w: number;
  h: number;
  grid: number[];
  forecast: string;
  edge: [number, number][];
  view: [number, number][];
};
type Slot = {
  at: string;
  kp: number;
  kind: "observed" | "estimated" | "predicted";
};
type Now = {
  ovation: Ovation | null;
  kp: {
    now: { at: string; kp: number; minute: number | null } | null;
    bars: Slot[];
  } | null;
};

/** Big northern cities for the whole-continent view (name, latitude, longitude). */
const NORTH: Place[] = (
  [
    ["Seattle", 47.61, -122.33],
    ["Portland", 45.52, -122.68],
    ["Spokane", 47.66, -117.43],
    ["Boise", 43.62, -116.2],
    ["Helena", 46.59, -112.04],
    ["Billings", 45.78, -108.5],
    ["Bismarck", 46.81, -100.78],
    ["Fargo", 46.88, -96.79],
    ["Sioux Falls", 43.55, -96.73],
    ["Minneapolis", 44.98, -93.27],
    ["Duluth", 46.79, -92.1],
    ["Green Bay", 44.51, -88.01],
    ["Milwaukee", 43.04, -87.91],
    ["Chicago", 41.88, -87.63],
    ["Marquette", 46.54, -87.4],
    ["Detroit", 42.33, -83.05],
    ["Cleveland", 41.5, -81.69],
    ["Buffalo", 42.89, -78.88],
    ["Albany", 42.65, -73.76],
    ["Burlington", 44.48, -73.21],
    ["Boston", 42.36, -71.06],
    ["Portland, ME", 43.66, -70.26],
    ["Denver", 39.74, -104.99],
    ["Salt Lake City", 40.76, -111.89],
    ["Des Moines", 41.59, -93.62],
    ["Vancouver", 49.28, -123.12],
    ["Calgary", 51.05, -114.07],
    ["Edmonton", 53.55, -113.49],
    ["Saskatoon", 52.13, -106.67],
    ["Regina", 50.45, -104.62],
    ["Winnipeg", 49.9, -97.14],
    ["Thunder Bay", 48.38, -89.25],
    ["Toronto", 43.65, -79.38],
    ["Ottawa", 45.42, -75.7],
    ["Montreal", 45.5, -73.57],
  ] as const
).map(([n, lat, lon]) => ({ n, lat, lon }));

/** 4.33, 5, 6.67: Kp is in thirds, so two places. */
const kpText = (k: number) => String(+k.toFixed(2));
/** "9 PM" as "9p", "12 AM" as "12a": the bars' hour labels. */
const hourTag = (time: string) =>
  time.replace(/:\d\d/, "").replace(" AM", "a").replace(" PM", "p");

type Project = (l: [number, number]) => { x: number; y: number };

/**
 * How the picture is laid out: a tall one (a story, a 4:5 post) puts the Kp panel under the title
 * as a strip with the legend and tonight's tag at the foot; a wide one (a link card, 16:9) stacks the
 * panel at the top right; a square one keeps the map on the left and the panel, then the legend, in a
 * column on the right.
 */
type Layout = "tall" | "square" | "wide";
const layoutOf = (w: number, h: number): Layout =>
  w / h < 0.9 ? "tall" : w / h < 1.3 ? "square" : "wide";

/** Where the Kp panel sits. */
function panelRect(h: HudCtx): Rect {
  const { u, w } = h;
  const lay = layoutOf(h.w, h.h);
  if (lay === "tall") {
    const pw = Math.min(w - 64 * u, 760 * u);
    const x = (w - pw) / 2;
    const y = h.h * 0.205;
    return [x, y, x + pw, y + 232 * u];
  }
  if (lay === "square") {
    const y = h.h * 0.27;
    return [w - 510 * u, y, w - 40 * u, y + 318 * u];
  }
  return [w - 510 * u, 40 * u, w - 40 * u, 40 * u + 318 * u];
}

/** "10 PM to 1 AM EST": the three hours of Kp slot `p`, from tonight's start if it began earlier. */
const peakWhen = (p: { ms: number }, start: number, tz: string) => {
  const from = stamp(Math.max(p.ms, start), tz);
  const to = stamp(p.ms + H3, tz);
  return `${from.time} to ${to.time} ${to.zone}`;
};

/** The first point of a line that is on the picture's left part, where its name is written. */
function nameSpot(
  pts: { x: number; y: number }[],
  w: number,
  h: number,
  tall: boolean,
) {
  // Left part of the picture, and below the title.
  const at = pts.findIndex(
    (s) => s.x > w * (tall ? 0.3 : 0.28) && s.y > h * 0.26 && s.y < h * 0.9,
  );
  return at >= 0 && pts[at].x < w * 0.8 ? pts[at] : null;
}

export default function AuroraTonight() {
  const ctx = useScene();
  const colors = useColors();
  const choice = String(ctx.opt.area ?? "all");
  const raw = [choice === "all" ? "" : choice, ctx.opt.more ?? ""]
    .map(String)
    .filter(Boolean)
    .join(",");
  const { data: area, failed: noArea } = useArea(raw);
  const { data: a, failed: noData } = useFeed<Now>("/api/aurora/now", 600_000);
  const [t0] = useState(() => Date.now());
  const tz = areaZone(area?.codes ?? []);
  const dc = useRef<HTMLCanvasElement | null>(null);
  const pills = useRef<{ ci: number; box: Rect }[] | null>(null);
  const pillKey = useRef("");

  const ramp = AURORA_RAMP.map((r) => ({
    ...r,
    color: pick(colors, `aurora:${r.key}`, r.color),
  }));
  const rampKey = ramp.map((r) => r.color).join();
  const viewColor = pick(colors, "aurora:view", "#f472b6");
  const edgeColor = pick(colors, "aurora:edge", "#4ade80");

  // Tonight: from now if it is already dark (6 PM to 6 AM there), else from 6 PM to 6 AM.
  const night = useMemo(() => {
    const k = a?.kp;
    if (!k || !k.bars.length) return null;
    const date = localDate(t0, tz);
    const hr =
      Number(
        new Intl.DateTimeFormat("en-US", {
          timeZone: tz,
          hour: "numeric",
          hourCycle: "h23",
        }).format(t0),
      ) % 24;
    const mid = zonedMidnight(date, tz);
    const next = zonedMidnight(addDays(date, 1), tz);
    if (mid == null || next == null) return null;
    const start = hr >= 18 || hr < 6 ? t0 : mid + 18 * 3_600_000;
    const end = (hr < 6 ? mid : next) + 6 * 3_600_000;
    const all = k.bars
      .map((s) => ({ ...s, ms: Date.parse(s.at) }))
      .filter((s) => Number.isFinite(s.ms))
      .sort((x, y) => x.ms - y.ms);
    // One slot of lead-in before tonight, then 12 slots (a day and a half) in all.
    const first = Math.max(
      0,
      all.findIndex((s) => s.ms + H3 > start - H3),
    );
    const slots = all.slice(first, first + 12).map((s) => ({
      ...s,
      inWin: s.ms < end && s.ms + H3 > start,
    }));
    let peak: (typeof slots)[number] | null = null;
    for (const s of slots) if (s.inWin && (!peak || s.kp > peak.kp)) peak = s;
    return { start, end, slots, peak };
  }, [a, t0, tz]);

  const cur =
    a?.kp?.now?.kp ??
    [...(a?.kp?.bars ?? [])].reverse().find((s) => s.kind !== "predicted")
      ?.kp ??
    null;
  const peak = night?.peak ?? null;

  // Tonight's peak as a line across the map (Aurora Center's Kp table), drawn when it is 3° or more off the oval's own view line.
  const peakLine = useMemo(() => {
    const v = a?.ovation?.view;
    if (!peak || !v?.length) return null;
    const lat = viewLineLat(peak.kp);
    const now = v.reduce((n, p) => n + p[1], 0) / v.length;
    if (Math.abs(lat - now) < 3) return null;
    return {
      kp: peak.kp,
      lat,
      pts: Array.from(
        { length: 51 },
        (_, i) => [-150 + i * 2, lat] as [number, number],
      ),
    };
  }, [a, peak]);

  // The cities, nearest the view line first; each with the Kp it takes to see the lights from there.
  const cities = useMemo(() => {
    const list = raw ? (area?.cities ?? []) : NORTH;
    const ref = peak ? viewLineLat(peak.kp) : 50;
    return list
      .map((c) => ({ ...c, need: kpNeeded(c.lat) }))
      .filter((c): c is Place & { need: number } => c.need != null)
      .sort((x, y) => Math.abs(x.lat - ref) - Math.abs(y.lat - ref));
  }, [raw, area, peak]);

  // The oval, painted once and shown by the clip a little at a time.
  const oval = useMemo(() => {
    const o = a?.ovation;
    if (!o) return null;
    return field(
      AURORA_SECTOR,
      o.w * 4,
      420,
      ovationSampler(o),
      ramp.map((r) => ({ at: r.at, rgb: hex(r.color) })),
      (v) => (v < 2 ? 0 : Math.round(Math.min(225, v * 9))),
    );
    // The ramp colors are read with the data.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a, rampKey]);

  useClipLoop((sec) => {
    const c = dc.current;
    const o = a?.ovation;
    if (!c || !o || !oval) return;
    const t = sec % AURORA_CLIP;
    const g = c.getContext("2d")!;
    g.clearRect(0, 0, c.width, c.height);
    g.imageSmoothingQuality = "high";
    // A slow shimmer on the light.
    g.globalAlpha = 0.9 + 0.1 * Math.sin(t * 2.4);
    g.drawImage(oval.canvas, 0, 0, c.width, c.height);
    g.globalAlpha = 1;
    const q = ease(span(t, T.oval));
    if (q < 1) {
      // The light comes in from the north: a soft front that sweeps south past the oval's edge.
      const south = o.edge.length
        ? Math.max(30, Math.min(...o.edge.map((p) => p[1])) - 5)
        : 50;
      const reach =
        ((merc(85) - merc(south)) / (merc(85) - merc(30))) * c.height;
      const fade = 0.15 * c.height;
      const front = q * (reach + fade);
      const gr = g.createLinearGradient(0, front - fade, 0, front);
      gr.addColorStop(0, "rgba(0,0,0,1)");
      gr.addColorStop(1, "rgba(0,0,0,0)");
      g.globalCompositeOperation = "destination-in";
      g.fillStyle = gr;
      g.fillRect(0, 0, c.width, c.height);
      g.globalCompositeOperation = "source-over";
    }
  }, !!oval);

  useMapScene(
    (kit) => {
      if (!a || (raw && !area)) return;
      if (oval) {
        const c = document.createElement("canvas");
        c.width = oval.canvas.width * 2;
        c.height = oval.canvas.height * 2;
        dc.current = c;
        kit.src("au-oval", {
          type: "canvas",
          canvas: c,
          animate: true,
          coordinates: oval.coordinates,
        });
        kit.layer({
          id: "au-oval",
          type: "raster",
          source: "au-oval",
          paint: {
            "raster-opacity": 0.92,
            "raster-fade-duration": 0,
            "raster-resampling": "linear",
          },
        });
      }
      // The area is outlined, not dimmed: the lights are north of it.
      if (area) addSpotlight(kit, area, null, colors, { counties: false });
      pills.current = null;
      // The picture: the whole continent, or the chosen area with room to the north for the oval,
      // and room to the south for the peak line. Tall pictures put the Kp strip under the title and
      // the legend and tonight's tag at the foot: the map gets what is left.
      const cv = kit.m.getCanvas();
      const W = cv.clientWidth || 1;
      const H = cv.clientHeight || 1;
      const u = Math.min(W, H) / 1080;
      const lay = layoutOf(W, H);
      const peakLat = peak ? viewLineLat(peak.kp) : 0;
      const low = (b: number) => Math.min(b, (peak ? peakLat : 90) - 2.5);
      // The oval's own view line, so a state's frame reaches up to it.
      const vl = a.ovation?.view ?? [];
      const viewLat = vl.length
        ? vl.reduce((n, q) => n + q[1], 0) / vl.length
        : 0;
      const ab = area?.bounds;
      const bounds: [number, number, number, number] = ab
        ? [
            ab[0] - 2,
            low(ab[1] - 0.5),
            ab[2] + 2,
            Math.min(80, Math.max(ab[3] + 9, peakLat + 1.5, viewLat + 3)),
          ]
        : lay === "wide"
          ? [-132, low(38), -62, 68]
          : [-128, low(38), -66, 66];
      const cam = kit.fit(
        bounds,
        lay === "tall"
          ? {
              top: (H * 0.205 + 246 * u) / H,
              bottom: Math.max(0.2, (450 * u) / H),
              left: 0.04,
              right: 0.04,
            }
          : lay === "square"
            ? { top: 0.2, bottom: 0.12, left: 0.05, right: 0.46 }
            : { top: 0.2, bottom: 0.12, left: 0.05, right: 0.05 },
      );
      kit.shot(cam, { ...cam, zoom: cam.zoom + 0.12 });
      ctx.done();
      return () => {
        dc.current = null;
      };
    },
    [a, area, oval, peak, raw],
  );

  useEffect(() => {
    if (!a || (raw && !area)) return;
    const name = raw
      ? areaName(area?.codes ?? []).replace(/^the /, "The ")
      : "";
    ctx.title({
      kick: "Aurora forecast",
      title: raw ? `${name}|Aurora Tonight` : "Northern Lights|Tonight",
      sub: peak
        ? `Peak Kp ${kpText(peak.kp)}, ${kpBand(peak.kp).label.toLowerCase()} · ${peakWhen(peak, night?.start ?? peak.ms, tz)} · visible to about ${Math.round(viewLineLat(peak.kp))}°N`
        : a.ovation
          ? "NOAA OVATION aurora oval forecast"
          : "NOAA planetary Kp forecast",
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a, area, peak, night, tz, raw]);
  useEffect(() => {
    if (noData || noArea) ctx.done();
    // ctx.done is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noData, noArea]);

  const draw = (h: HudCtx) => {
    if (!a) return;
    const { g, w, u } = h;
    const t = h.sec % AURORA_CLIP;
    const lay = layoutOf(w, h.h);
    const tall = lay === "tall";
    const m = ctx.map as unknown as { project: Project } | null;
    const panel = tvc(colors, "tv:vid:panel");
    const o = a.ovation;

    // The oval's edge and the view line, drawn across the map from west to east.
    if (m && o) {
      const r = ease(span(t, T.line));
      const line = r;
      const trace = (
        pts: [number, number][],
        color: string,
        wd: number,
        r = line,
        dash = false,
      ) => {
        const p = pts.map((x) => m.project(x));
        const n = r * (p.length - 1);
        if (n <= 0) return p;
        g.save();
        g.lineJoin = "round";
        g.lineCap = "round";
        if (dash) g.setLineDash([16 * u, 11 * u]);
        g.beginPath();
        p.forEach((s, i) => {
          if (i > n) return;
          if (i) g.lineTo(s.x, s.y);
          else g.moveTo(s.x, s.y);
        });
        const i = Math.floor(n);
        if (i < p.length - 1) {
          const k = n - i;
          g.lineTo(
            p[i].x + (p[i + 1].x - p[i].x) * k,
            p[i].y + (p[i + 1].y - p[i].y) * k,
          );
        }
        g.shadowColor = color;
        g.shadowBlur = 14 * u;
        g.strokeStyle = alpha(color, 0.9);
        g.lineWidth = wd * u;
        g.stroke();
        g.restore();
        return p;
      };
      const ep = trace(o.edge, edgeColor, 2.4);
      const vp = trace(o.view, viewColor, 5);
      // The names of the lines, on the stretch that is on the picture.
      const vs = nameSpot(vp, w, h.h, tall);
      const vy = vs ? vs.y - 16 * u : 0;
      if (r > 0.45 && vs)
        haloText(h, "VIEW LINE NOW", vs.x, vy, {
          size: 26,
          color: viewColor,
        });
      // Tonight's peak: where the line gets to then, when that is well away from where it is now.
      if (peakLine) {
        const pr = ease(span(t, [T.peak[0], T.peak[0] + 1.6]));
        const pc = pick(
          colors,
          `kp:${kpBand(peakLine.kp).key}`,
          kpBand(peakLine.kp).color,
        );
        const pp = trace(peakLine.pts, pc, 4, pr, true);
        const ps = nameSpot(pp, w, h.h, tall);
        if (pr > 0.5 && ps)
          haloText(
            h,
            `PEAK Kp ${kpText(peakLine.kp)} · ABOUT ${Math.round(peakLine.lat)}°N`,
            ps.x,
            // Below its line, and clear of the other name where the two lines cross.
            ps.y +
              34 * u +
              (Math.abs(ps.y + 34 * u - vy) < 40 * u ? 44 * u : 0),
            { size: 22, color: pc },
          );
      }
      const es = nameSpot(ep, w, h.h, tall);
      if (r > 0.45 && es)
        haloText(h, "OVAL EDGE", es.x, es.y - 14 * u, {
          size: 22,
          color: edgeColor,
        });
    }

    // The Kp panel.
    const [px, py, px1, py1] = panelRect(h);
    const k = a.kp;
    const slots = night?.slots ?? [];
    const band = kpBand(cur ?? 0);
    const bandColor = pick(colors, `kp:${band.key}`, band.color);
    const pa = ease(span(t, T.panel));
    if (k && pa > 0) {
      const pw = px1 - px;
      g.save();
      g.globalAlpha = pa;
      g.translate(0, (1 - pa) * 16 * u);
      rr(g, px, py, pw, py1 - py, 20 * u);
      g.fillStyle = alpha(panel, 0.9);
      g.fill();
      g.lineWidth = 1.6 * u;
      g.strokeStyle = alpha(bandColor, 0.85);
      g.stroke();
      g.textBaseline = "alphabetic";
      g.textAlign = "left";
      g.font = `700 ${14 * u}px ${h.font.mono}`;
      g.letterSpacing = `${1.6 * u}px`;
      g.fillStyle = alpha(h.ink, 0.65);
      g.fillText("KP INDEX NOW", px + 22 * u, py + 36 * u);
      // On a tall picture the panel is a strip (number left, bars right); on a wide one it stacks.
      const strip = tall;
      g.letterSpacing = "0px";
      if (cur != null) {
        const c = ease(span(t, T.count));
        g.font = `800 ${(strip ? 88 : 92) * u}px ${h.font.display}`;
        g.fillStyle = bandColor;
        const num = c < 1 ? (cur * c).toFixed(1) : kpText(cur);
        g.fillText(num, px + 22 * u, py + (strip ? 120 : 122) * u);
        const nw = g.measureText(num).width;
        // The NOAA storm scale step, as a chip beside the number.
        const chip = `${band.g} · ${band.label.toUpperCase()}`;
        g.font = `800 ${22 * u}px ${h.font.display}`;
        const cw = g.measureText(chip).width + 28 * u;
        const cx = strip
          ? px + 22 * u
          : Math.min(px + 22 * u + nw + 22 * u, px1 - 22 * u - cw);
        const cy = strip ? py + 142 * u : py + 70 * u;
        rr(g, cx, cy, cw, 40 * u, 20 * u);
        g.strokeStyle = alpha(bandColor, 0.9);
        g.lineWidth = 2 * u;
        g.stroke();
        g.fillStyle = bandColor;
        g.textBaseline = "middle";
        g.fillText(chip, cx + 14 * u, cy + 21 * u);
        g.textBaseline = "alphabetic";
      }
      // The three-hour bars: measured solid, forecast outlined, tonight's slots bright.
      if (slots.length) {
        const cx0 = px + (strip ? 292 : 22) * u;
        const cw = px1 - 22 * u - cx0;
        const bw = cw / slots.length;
        const base = py + (strip ? 156 : 252) * u;
        const maxH = (strip ? 100 : 96) * u;
        // The G1 storm line, Kp 5.
        const gy = base - (5 / 9) * maxH;
        g.save();
        g.setLineDash([5 * u, 5 * u]);
        g.strokeStyle = alpha(h.ink, 0.28);
        g.lineWidth = 1.2 * u;
        g.beginPath();
        g.moveTo(cx0, gy);
        g.lineTo(cx0 + cw, gy);
        g.stroke();
        g.restore();
        g.font = `700 ${11 * u}px ${h.font.mono}`;
        g.textAlign = "right";
        g.fillStyle = alpha(h.ink, 0.5);
        g.fillText("G1 · KP 5", cx0 + cw, gy - 5 * u);
        let peakX = 0;
        let peakY = 0;
        slots.forEach((s, i) => {
          const x = cx0 + i * bw + bw * 0.12;
          const grow = ease(
            span(t, [T.bars[0] + i * 0.12, T.bars[0] + i * 0.12 + 0.6]),
          );
          const bh = Math.max(3 * u, (Math.min(9, s.kp) / 9) * maxH) * grow;
          const col = pick(
            colors,
            `kp:${kpBand(s.kp).key}`,
            kpBand(s.kp).color,
          );
          const fresh = s.kind !== "predicted";
          rr(g, x, base - bh, bw * 0.76, bh, 5 * u);
          g.fillStyle = alpha(col, (s.inWin ? 0.92 : 0.42) * (fresh ? 1 : 0.6));
          g.fill();
          if (!fresh) {
            g.lineWidth = 1.6 * u;
            g.strokeStyle = alpha(col, s.inWin ? 1 : 0.6);
            g.stroke();
          }
          g.font = `700 ${12 * u}px ${h.font.mono}`;
          g.textAlign = "center";
          g.fillStyle = alpha(h.ink, s.inWin ? 0.8 : 0.45);
          g.fillText(
            hourTag(stamp(s.ms, tz).time),
            x + bw * 0.38,
            base + 20 * u,
          );
          if (s === peak) {
            peakX = x + bw * 0.38;
            peakY = base - bh;
          }
        });
        // A bracket under tonight's slots.
        const iw = slots
          .map((s, i) => (s.inWin ? i : -1))
          .filter((i) => i >= 0);
        if (iw.length) {
          const bx0 = cx0 + iw[0] * bw + bw * 0.12;
          const bx1 = cx0 + (iw[iw.length - 1] + 1) * bw - bw * 0.12;
          g.strokeStyle = alpha(h.ink, 0.5);
          g.lineWidth = 1.5 * u;
          g.beginPath();
          g.moveTo(bx0, base + 32 * u);
          g.lineTo(bx1, base + 32 * u);
          g.stroke();
          g.font = `700 ${12 * u}px ${h.font.mono}`;
          g.letterSpacing = `${1.6 * u}px`;
          g.fillStyle = alpha(h.ink, 0.7);
          g.fillText("TONIGHT", (bx0 + bx1) / 2, base + 50 * u);
          g.letterSpacing = "0px";
        }
        // The peak: a tag that drops onto the tallest bar of tonight.
        const pk = ease(span(t, T.peak));
        if (peak && pk > 0 && peakX) {
          const txt = `PEAK ${kpText(peak.kp)}`;
          g.font = `800 ${20 * u}px ${h.font.display}`;
          const tw = g.measureText(txt).width + 22 * u;
          const tx = Math.min(
            Math.max(peakX - tw / 2, px + 8 * u),
            px1 - 8 * u - tw,
          );
          const ty =
            Math.max(py + (strip ? 10 : 140) * u, peakY - 38 * u) -
            (1 - pk) * 14 * u;
          g.globalAlpha = pa * pk;
          rr(g, tx, ty, tw, 30 * u, 15 * u);
          g.fillStyle = alpha(panel, 0.95);
          g.fill();
          const pc = pick(
            colors,
            `kp:${kpBand(peak.kp).key}`,
            kpBand(peak.kp).color,
          );
          g.strokeStyle = pc;
          g.lineWidth = 2 * u;
          g.stroke();
          g.fillStyle = pc;
          g.textAlign = "center";
          g.textBaseline = "middle";
          g.fillText(txt, tx + tw / 2, ty + 16 * u);
        }
      }
      g.restore();
    }

    // Each city and the Kp it takes to see the lights from there.
    if (m && cities.length) {
      const sizeKey = `${Math.round(w)}x${Math.round(h.h)}|${cities.length}|${peak?.kp ?? ""}`;
      if (!pills.current || pillKey.current !== sizeKey) {
        pillKey.current = sizeKey;
        const vs =
          o &&
          nameSpot(
            o.view.map((x) => m.project(x)),
            w,
            h.h,
            tall,
          );
        const name: Rect[] = vs
          ? [[vs.x - 8 * u, vs.y - 52 * u, vs.x + 190 * u, vs.y + 10 * u]]
          : [];
        pills.current = pickCallouts(
          h,
          cities,
          (l) => m.project(l),
          undefined,
          [
            // The title, the panel, the legend (and tonight's tag), and the line's name.
            [0, 0, tall ? w : w * (lay === "square" ? 0.7 : 0.62), h.h * 0.2],
            [px - 6 * u, py - 6 * u, px1 + 6 * u, py1 + 6 * u],
            tall
              ? [0, h.h - 450 * u, w, h.h]
              : [w - 570 * u, h.h - 420 * u, w, h.h],
            ...(lay === "wide"
              ? ([[0, h.h - 150 * u, w * 0.7, h.h]] as Rect[])
              : []),
            ...name,
          ],
          7,
        );
      }
      pills.current.forEach(({ ci, box }, n) => {
        const pa2 = ease(
          span(t, [T.pills + n * T.step, T.pills + n * T.step + 0.5]),
        );
        if (pa2 <= 0) return;
        const c = cities[ci];
        const lit = !!peak && peak.kp >= c.need;
        const col = lit ? edgeColor : alpha(h.ink, 0.55);
        const s = m.project([c.lon, c.lat]);
        g.save();
        g.globalAlpha = pa2;
        g.beginPath();
        g.arc(s.x, s.y, 6 * u, 0, Math.PI * 2);
        g.fillStyle = "#fff";
        g.shadowColor = col;
        g.shadowBlur = lit ? 14 * u : 6 * u;
        g.fill();
        g.shadowBlur = 0;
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
        g.fillStyle = alpha(panel, 0.9);
        g.fill();
        g.lineWidth = lit ? 2.4 * u : 1.5 * u;
        g.strokeStyle = alpha(col, 0.95);
        g.stroke();
        g.textAlign = "left";
        g.textBaseline = "alphabetic";
        g.font = `700 ${15 * u}px ${h.font.mono}`;
        g.letterSpacing = `${1.6 * u}px`;
        g.fillStyle = alpha(h.ink, 0.78);
        g.fillText(c.n.toUpperCase(), x0 + 12 * u, y0 + 26 * u);
        g.letterSpacing = "0px";
        g.font = `800 ${40 * u}px ${h.font.display}`;
        g.fillStyle = col;
        g.fillText(`Kp ${c.need}`, x0 + 12 * u, y1 - 14 * u);
        g.restore();
      });
    }

    // The last picture: what tonight holds.
    const fin = ease(span(t, [T.verdict, T.verdict + 0.8]));
    if (peak && fin > 0 && lay !== "square") {
      const pb = kpBand(peak.kp);
      const col = pick(colors, `kp:${pb.key}`, pb.color);
      const text = `PEAK Kp ${kpText(peak.kp)}  ·  ${peakWhen(peak, night?.start ?? peak.ms, tz)}  ·  SEEN TO ABOUT ${Math.round(viewLineLat(peak.kp))}°N`;
      const maxW = (tall ? w * 0.92 : w * 0.66) - 44 * u;
      let size = 32;
      g.save();
      g.font = `800 ${size * u}px ${h.font.display}`;
      while (g.measureText(text).width > maxW && size > 18) {
        size -= 2;
        g.font = `800 ${size * u}px ${h.font.display}`;
      }
      const bw = g.measureText(text).width + 44 * u;
      const bx = tall ? (w - bw) / 2 : 40 * u;
      const by = tall ? h.h - 436 * u : h.h - 120 * u;
      g.globalAlpha = fin;
      rr(g, bx, by, bw, 62 * u, 31 * u);
      g.fillStyle = alpha(panel, 0.93);
      g.fill();
      g.lineWidth = 2.5 * u;
      g.strokeStyle = col;
      g.stroke();
      g.textBaseline = "middle";
      g.textAlign = "left";
      g.fillStyle = col;
      g.fillText(text, bx + 22 * u, by + 33 * u);
      g.restore();
    }
  };

  if (noData || noArea)
    return (
      <p className={sc.note}>
        {noArea
          ? "The map boundaries aren't answering right now"
          : "NOAA's space weather feed isn't answering right now"}
      </p>
    );
  if (!a || (raw && !area))
    return (
      <p className={sc.note}>
        {a ? "Getting the area" : "Reading NOAA's aurora forecast"}
      </p>
    );

  const o = a.ovation;
  const when = o ? stamp(Date.parse(o.forecast), tz) : null;
  return (
    <>
      <Hud draw={draw} />
      <LegendCard
        title="Aurora chance (NOAA OVATION)"
        items={ramp.map((r) => ({ label: r.label, color: r.color }))}
        foot={
          o && when
            ? `NOAA SWPC · oval forecast for ${when.time} ${when.zone} · pink line: view line now, 6° south of the oval's edge${peak ? " · green city: tonight's peak Kp reaches it" : ""}`
            : "NOAA planetary Kp forecast · the oval map isn't available right now"
        }
      />
    </>
  );
}
