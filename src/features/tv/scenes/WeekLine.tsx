"use client";

import { useEffect, useMemo } from "react";
import type { WeatherBundle } from "@/lib/weather/types";
import { HIGH_STEPS, highColor } from "@/lib/map/highs";
import { tvc } from "@/lib/tv/colors";
import {
  dayExtremes,
  monotone,
  tempAxis,
  type Pt,
} from "@/lib/weather/weekLine";
import { useColors, useFeed, useScene } from "../core";
import { Empty, useDone, usePlace } from "./PlaceKit";
import { Hud, alpha, ease, rr, stamp, type HudCtx } from "./video/clip";

/**
 * One city's week as a glowing line (Jay's Social Corner, upgrade list A6): the hourly forecast
 * drawn left to right as a smooth curve colored by the temperature itself (cold blue to hot
 * red), with a bright pen at its tip and a readout of the hour it is on. Nights are shaded,
 * every day's high and low pops out as the line passes it, and the last seconds name the week's
 * warmest and coldest hour. Everything is drawn on one canvas, so it plays the same on a phone
 * and on the render server.
 */
export const WEEK_LINE_CLIP = 16;
const INTRO = 0.9;
const DRAW = 11.6;
const HOUR = 3_600_000;
const STEPS = 6;

type Line = {
  pts: Pt[];
  tz: string;
  t0: number;
  t1: number;
  axis: { lo: number; hi: number; step: number };
  curve: { x: number[]; y: number[] };
  days: ReturnType<typeof dayExtremes>;
  spans: { date: string; a: number; b: number; day: string; md: string }[];
  nights: { a: number; b: number }[];
  hot: Pt;
  cold: Pt;
};

function build(pts: Pt[], tz: string): Line {
  const t0 = pts[0].ms;
  const t1 = pts[pts.length - 1].ms;
  const fs = pts.map((p) => p.f);
  const axis = tempAxis(Math.min(...fs), Math.max(...fs));
  const curve = monotone(
    pts.map((p) => p.ms),
    fs,
    STEPS,
  );
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: tz });
  const spans: Line["spans"] = [];
  pts.forEach((p) => {
    const d = date.format(p.ms);
    const s = spans[spans.length - 1];
    if (s && s.date === d) s.b = p.ms;
    else {
      const st = stamp(p.ms, tz);
      spans.push({ date: d, a: p.ms, b: p.ms, day: st.day, md: st.date });
    }
  });
  const nights: Line["nights"] = [];
  pts.forEach((p) => {
    if (p.day) return;
    const last = nights[nights.length - 1];
    if (last && p.ms - last.b <= HOUR * 1.5) last.b = p.ms;
    else nights.push({ a: p.ms, b: p.ms });
  });
  return {
    pts,
    tz,
    t0,
    t1,
    axis,
    curve,
    days: dayExtremes(pts, tz),
    spans,
    nights,
    hot: pts.reduce((a, p) => (p.f > a.f ? p : a)),
    cold: pts.reduce((a, p) => (p.f < a.f ? p : a)),
  };
}

export default function WeekLine() {
  const ctx = useScene();
  const colors = useColors();
  const pl = usePlace();
  // The whole forecast week of hours (the site's own pages ask for 48).
  const { data, failed } = useFeed<WeatherBundle>(
    `/api/weather?lat=${pl.lat}&lon=${pl.lon}&hours=168`,
    600_000,
  );
  const line = useMemo(() => {
    const h = data?.hourly;
    if (!h) return null;
    const pts: Pt[] = h
      .map((x) => ({ ms: Date.parse(x.start), f: x.temp, day: x.isDay }))
      .filter((p) => Number.isFinite(p.ms) && Number.isFinite(p.f))
      .sort((a, b) => a.ms - b.ms)
      .slice(0, 168);
    return pts.length >= 36 ? build(pts, data!.place.timeZone) : null;
  }, [data]);
  useDone(!!line || failed || (!!data && !line));

  useEffect(() => {
    if (!line) return;
    const a = line.spans[0];
    const z = line.spans[line.spans.length - 1];
    ctx.title({
      kick: "Temperature line",
      title: "The Week|Ahead",
      sub: `${pl.label} · hourly forecast, ${a.md} to ${z.md}`,
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [line, pl.label]);

  if (!line)
    return failed || data ? (
      <Empty
        title="The week ahead is unavailable"
        text="The forecast could not be read for this place just now."
      />
    ) : null;

  const ramp = HIGH_STEPS.map((_, i) => tvc(colors, `tv:highs:${i}`));
  const col = (f: number) => highColor(f, ramp);

  const draw = (h: HudCtx) => {
    const { g, w: W, h: H, u, sec } = h;
    const L = line;
    const accent = tvc(colors, "tv:vid:edge");
    const panel = tvc(colors, "tv:vid:panel");
    const total = tvc(colors, "tv:vid:total");
    const left = (h.portrait ? 110 : 130) * u;
    const right = W - (h.portrait ? 44 : 90) * u;
    const top = H * (h.portrait ? 0.3 : 0.33);
    const bottom = H * (h.portrait ? 0.79 : 0.78);
    const gTop = top + 58 * u;
    const gBot = bottom - 58 * u;
    const xAt = (ms: number) =>
      left + ((ms - L.t0) / (L.t1 - L.t0 || 1)) * (right - left);
    const yAt = (f: number) =>
      gBot - ((f - L.axis.lo) / (L.axis.hi - L.axis.lo)) * (gBot - gTop);
    const intro = ease(Math.min(1, Math.max(0, sec / INTRO)));
    const k = Math.min(1, Math.max(0, (sec - INTRO) / DRAW));
    const p = 0.7 * k + 0.3 * ease(k);
    const N = L.curve.x.length;
    const headF = p * (N - 1);
    const hi = Math.min(N - 2, Math.floor(headF));
    const fr = headF - hi;
    const headMs = L.curve.x[hi] + (L.curve.x[hi + 1] - L.curve.x[hi]) * fr;
    const headT = L.curve.y[hi] + (L.curve.y[hi + 1] - L.curve.y[hi]) * fr;
    const hx = xAt(headMs);
    const hy = yAt(headT);
    const hc = col(headT);

    // The scene has the whole picture to itself: the basemap under it is covered.
    const ground = tvc(colors, "tv:vid:dim");
    const base = g.createLinearGradient(0, 0, 0, H);
    base.addColorStop(0, alpha(ground, 1));
    base.addColorStop(1, "#02040a");
    g.fillStyle = base;
    g.fillRect(0, 0, W, H);
    g.save();
    g.globalAlpha = intro;
    // A soft glow of the temperature's own color behind the plot.
    const bg = g.createRadialGradient(hx, hy, 0, hx, hy, Math.max(W, H) * 0.55);
    bg.addColorStop(0, alpha(hc, 0.2));
    bg.addColorStop(1, alpha(hc, 0));
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);

    // Nights are shaded, so the daily rhythm reads at a glance.
    g.fillStyle = "rgba(2,5,14,0.42)";
    for (const n of L.nights) {
      const a = Math.max(left, xAt(n.a - HOUR / 2));
      const b = Math.min(right, xAt(n.b + HOUR / 2));
      if (b > a) g.fillRect(a, top, b - a, bottom - top);
    }
    // Gridlines and the temperature scale.
    g.textBaseline = "middle";
    g.textAlign = "right";
    g.font = `700 ${19 * u}px ${h.font.mono}`;
    for (let f = L.axis.lo; f <= L.axis.hi; f += L.axis.step) {
      const y = yAt(f);
      g.strokeStyle = alpha(h.ink, f === 32 ? 0.42 : 0.1);
      g.lineWidth = (f === 32 ? 2 : 1.5) * u;
      g.setLineDash(f === 32 ? [10 * u, 8 * u] : []);
      g.beginPath();
      g.moveTo(left, y);
      g.lineTo(right, y);
      g.stroke();
      g.setLineDash([]);
      g.fillStyle = alpha(h.ink, 0.68);
      g.fillText(`${f}°`, left - 16 * u, y);
    }
    // Day dividers and labels.
    g.textAlign = "center";
    L.spans.forEach((s, i) => {
      if (i > 0) {
        const x = xAt(s.a - HOUR / 2);
        g.strokeStyle = alpha(h.ink, 0.2);
        g.lineWidth = 1.5 * u;
        g.beginPath();
        g.moveTo(x, top);
        g.lineTo(x, bottom);
        g.stroke();
      }
      const a = Math.max(left, xAt(s.a - HOUR / 2));
      const b = Math.min(right, xAt(s.b + HOUR / 2));
      if (b - a < 56 * u) return;
      g.textBaseline = "alphabetic";
      g.font = `800 ${30 * u}px ${h.font.display}`;
      g.fillStyle = h.ink;
      g.fillText(s.day, (a + b) / 2, bottom + 38 * u);
      g.font = `700 ${15 * u}px ${h.font.mono}`;
      g.fillStyle = alpha(h.ink, 0.6);
      g.fillText(s.md, (a + b) / 2, bottom + 62 * u);
    });
    g.restore();

    // The temperature ramp, laid out on the axis (the line and its fill both wear it).
    const ramped = (a: number) => {
      const gr = g.createLinearGradient(0, gBot, 0, gTop);
      const at = (f: number) =>
        Math.min(1, Math.max(0, (f - L.axis.lo) / (L.axis.hi - L.axis.lo)));
      gr.addColorStop(0, alpha(col(L.axis.lo), a));
      HIGH_STEPS.forEach(([f], q) => {
        if (f > L.axis.lo && f < L.axis.hi)
          gr.addColorStop(at(f), alpha(ramp[q], a));
      });
      gr.addColorStop(1, alpha(col(L.axis.hi), a));
      return gr;
    };
    const trace = () => {
      g.beginPath();
      for (let i = 0; i <= hi; i++) {
        const x = xAt(L.curve.x[i]);
        const y = yAt(L.curve.y[i]);
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.lineTo(hx, hy);
    };
    g.save();
    g.beginPath();
    g.rect(
      left - 4 * u,
      top - 90 * u,
      right - left + 40 * u,
      bottom - top + 100 * u,
    );
    g.clip();
    // The area under the line fades into the floor of the plot.
    trace();
    g.lineTo(hx, gBot + 40 * u);
    g.lineTo(xAt(L.curve.x[0]), gBot + 40 * u);
    g.closePath();
    g.fillStyle = ramped(0.3);
    g.fill();
    g.globalCompositeOperation = "destination-out";
    const fade = g.createLinearGradient(0, gTop, 0, gBot + 40 * u);
    fade.addColorStop(0, "rgba(0,0,0,0)");
    fade.addColorStop(1, "rgba(0,0,0,0.75)");
    trace();
    g.lineTo(hx, gBot + 40 * u);
    g.lineTo(xAt(L.curve.x[0]), gBot + 40 * u);
    g.closePath();
    g.fillStyle = fade;
    g.fill();
    g.globalCompositeOperation = "source-over";
    // The line: a wide soft halo, a mid glow and a crisp core.
    g.lineJoin = "round";
    g.lineCap = "round";
    (
      [
        [26, 0.16, 0],
        [13, 0.34, 0],
        [5.5, 1, 18],
      ] as const
    ).forEach(([lw, a, blur]) => {
      trace();
      g.lineWidth = lw * u;
      g.strokeStyle = ramped(a);
      g.shadowColor = blur ? hc : "transparent";
      g.shadowBlur = blur * u;
      g.stroke();
    });
    g.shadowBlur = 0;
    g.restore();

    // Each day's high and low pop out as the pen passes them.
    g.textBaseline = "middle";
    for (const d of L.days) {
      for (const [pt, up] of [
        [d.hi, true],
        [d.lo, false],
      ] as const) {
        const born = (headMs - pt.ms) / (2.5 * HOUR);
        if (born <= 0) continue;
        const a = ease(Math.min(1, born));
        const x = xAt(pt.ms);
        const y = yAt(pt.f);
        const c = col(pt.f);
        g.save();
        g.globalAlpha = a;
        g.beginPath();
        g.arc(x, y, (7 + 5 * (1 - a)) * u, 0, Math.PI * 2);
        g.fillStyle = "#fff";
        g.shadowColor = c;
        g.shadowBlur = 16 * u;
        g.fill();
        g.shadowBlur = 0;
        const bw = 78 * u;
        const bh = 40 * u;
        const by =
          y + (up ? -(bh + 18 * u) : 18 * u) + (up ? 1 : -1) * 8 * (1 - a) * u;
        const bx = Math.min(right - bw / 2, Math.max(left + bw / 2, x));
        rr(g, bx - bw / 2, by, bw, bh, 20 * u);
        g.fillStyle = alpha(panel, 0.92);
        g.fill();
        g.lineWidth = 2 * u;
        g.strokeStyle = alpha(c, 0.95);
        g.stroke();
        g.textAlign = "center";
        g.font = `800 ${26 * u}px ${h.font.display}`;
        g.fillStyle = c;
        g.fillText(`${Math.round(pt.f)}°`, bx, by + bh / 2 + 1 * u);
        g.restore();
      }
    }

    // The pen: a guide to the floor, a glowing tip, and the readout of the hour it is on.
    const pen =
      ease(Math.min(1, Math.max(0, sec / (INTRO + 0.3)))) *
      (k < 1 ? 1 : Math.max(0, 1 - (sec - INTRO - DRAW) / 0.6));
    if (pen > 0) {
      g.save();
      g.globalAlpha = pen;
      g.strokeStyle = alpha(hc, 0.55);
      g.lineWidth = 2 * u;
      g.setLineDash([6 * u, 7 * u]);
      g.beginPath();
      g.moveTo(hx, top - 8 * u);
      g.lineTo(hx, bottom);
      g.stroke();
      g.setLineDash([]);
      const pulse = 0.5 + 0.5 * Math.sin(sec * 6);
      g.beginPath();
      g.arc(hx, hy, (17 + 6 * pulse) * u, 0, Math.PI * 2);
      g.fillStyle = alpha(hc, 0.22);
      g.fill();
      g.beginPath();
      g.arc(hx, hy, 9 * u, 0, Math.PI * 2);
      g.fillStyle = "#fff";
      g.shadowColor = hc;
      g.shadowBlur = 24 * u;
      g.fill();
      g.shadowBlur = 0;
      const st = stamp(headMs, L.tz);
      const bw = 264 * u;
      const bh = 84 * u;
      const bx = Math.min(right - bw / 2, Math.max(left + bw / 2, hx));
      const by = top - bh - 22 * u;
      rr(g, bx - bw / 2, by, bw, bh, 18 * u);
      g.fillStyle = alpha(panel, 0.94);
      g.fill();
      g.lineWidth = 2.5 * u;
      g.strokeStyle = alpha(hc, 0.95);
      g.stroke();
      g.textBaseline = "alphabetic";
      g.textAlign = "left";
      g.font = `800 ${58 * u}px ${h.font.display}`;
      g.fillStyle = hc;
      g.fillText(`${Math.round(headT)}°`, bx - bw / 2 + 20 * u, by + 62 * u);
      g.font = `700 ${19 * u}px ${h.font.mono}`;
      g.letterSpacing = `${1.5 * u}px`;
      g.fillStyle = alpha(h.ink, 0.9);
      g.fillText(st.day, bx + 14 * u, by + 36 * u);
      g.fillStyle = alpha(h.ink, 0.66);
      g.fillText(st.time.toUpperCase(), bx + 14 * u, by + 62 * u);
      g.letterSpacing = "0px";
      g.restore();
    }

    // The last seconds: the week's warmest and coldest hour.
    const fin = ease(
      Math.min(1, Math.max(0, (sec - INTRO - DRAW - 0.1) / 0.8)),
    );
    if (fin > 0) {
      const rows: [string, Pt, string][] = [
        ["WARMEST", L.hot, total],
        ["COLDEST", L.cold, accent],
      ];
      g.save();
      g.globalAlpha = fin;
      const pw = 330 * u;
      const ph = 78 * u;
      const gap = 22 * u;
      const total2 = rows.length * pw + (rows.length - 1) * gap;
      const x0 = Math.max(16 * u, (W - total2) / 2);
      const y0 = bottom + 96 * u + (1 - fin) * 18 * u;
      rows.forEach(([tag, pt, edge], q) => {
        const x = x0 + q * (pw + gap);
        const c = col(pt.f);
        rr(g, x, y0, pw, ph, ph / 2);
        g.fillStyle = alpha(panel, 0.94);
        g.fill();
        g.lineWidth = 2.5 * u;
        g.strokeStyle = edge;
        g.stroke();
        const st = stamp(pt.ms, L.tz);
        g.textBaseline = "alphabetic";
        g.textAlign = "left";
        g.font = `700 ${15 * u}px ${h.font.mono}`;
        g.letterSpacing = `${2 * u}px`;
        g.fillStyle = alpha(h.ink, 0.72);
        g.fillText(tag, x + 30 * u, y0 + 32 * u);
        g.fillText(
          `${st.day} ${st.time.toUpperCase()}`,
          x + 30 * u,
          y0 + 58 * u,
        );
        g.letterSpacing = "0px";
        g.textAlign = "right";
        g.font = `800 ${52 * u}px ${h.font.display}`;
        g.fillStyle = c;
        g.fillText(`${Math.round(pt.f)}°`, x + pw - 30 * u, y0 + 56 * u);
      });
      g.restore();
    }
  };

  return <Hud draw={draw} />;
}
