"use client";

import { useEffect, useMemo } from "react";
import data from "@/lib/climo/stripes.json";
import {
  baseline,
  decadeMeans,
  extremes,
  findCity,
  gridCities,
  nearestCity,
  runningMean,
  spread,
  STEPS,
  stripeIndex,
  type StripeCity,
  type StripeData,
} from "@/lib/climo/stripes";
import { asPace, stripeBeats } from "@/lib/tv/beats";
import { tvc } from "@/lib/tv/colors";
import { useColors, useScene } from "../core";
import { useDone, usePlace } from "./PlaceKit";
import { Hud, alpha, rr, type HudCtx } from "./video/clip";
import { into, stage, tag, type Box } from "./video/kit";
import {
  flash,
  glass,
  mix,
  pop,
  riseText,
  smooth,
  sparks,
  sweep,
} from "./video/wow";

/**
 * Warming Stripes Story (Jay's Social Corner, redesigned 2026-12-15 at the owner's ask): one
 * city's years sweep in left to right behind a glowing scan line (blue cooler, red warmer than
 * its own 1971 to 2000 average) with the year and its temperature riding the edge and the
 * yearly line drawn over the stripes, the coolest and warmest years lift out, the stripes fold
 * into decade bars, then the picture pulls back to a grid where every row is a city. Data
 * only, no commentary. Options: the city (or the place picked), the temperature line, the
 * grid, pace.
 */
const D = data as StripeData;
const YEARS = D.last - D.first + 1;
const fmt = (v: number) =>
  `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)}°`;
const lerpBox = (a: Box, b: Box, k: number): Box => ({
  x: mix(a.x, b.x, k),
  y: mix(a.y, b.y, k),
  w: mix(a.w, b.w, k),
  h: mix(a.h, b.h, k),
});

export default function WarmingStripes() {
  const ctx = useScene();
  const colors = useColors();
  const pl = usePlace();
  const typed = String(ctx.opt.city ?? "").trim();
  const withLine = ctx.opt.line !== "off";
  const withGrid = ctx.opt.grid !== "off";
  const B = useMemo(
    () => stripeBeats(asPace(ctx.opt.speed), withGrid),
    [ctx.opt.speed, withGrid],
  );
  const { city, rows } = useMemo(() => {
    const c =
      findCity(D.cities, typed) ?? nearestCity(D.cities, pl.lat, pl.lon).city;
    return { city: c, rows: gridCities(D.cities, c, 24) };
  }, [typed, pl.lat, pl.lon]);
  useDone(true);
  useEffect(() => {
    ctx.title({
      kick: "Warming stripes",
      title: `${city.name}|Warming Stripes`,
      sub: `Every year from ${D.first} to ${D.last} as one stripe. Blue is cooler than its 1971 to 2000 average, red is warmer.`,
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [city]);

  const ramp = Array.from({ length: STEPS }, (_, i) =>
    tvc(colors, `tv:stripes:${i}`),
  );
  const edge = tvc(colors, "tv:vid:edge");
  const base = baseline(city, D.first) ?? 55;
  const scale = spread(city, D.first);
  const ex = extremes(city, D.first);
  const decades = decadeMeans(city, D.first, base);
  const smooth10 = runningMean(city.t, 10);
  const valid = city.t.filter((x): x is number => x != null);
  const tMin = Math.min(...valid);
  const tMax = Math.max(...valid);
  const scales = new Map(
    rows.map((c) => [
      c.id,
      { b: baseline(c, D.first) ?? 55, s: spread(c, D.first) },
    ]),
  );
  const colorOf = (c: StripeCity, i: number) => {
    const t = c.t[i];
    const k = scales.get(c.id) ?? { b: base, s: scale };
    return t == null ? "#2a2f3a" : ramp[stripeIndex(t - k.b, k.s)];
  };
  const last = decades[decades.length - 1];
  const most = Math.max(0.5, ...decades.map((d) => Math.abs(d.anomaly)));

  const draw = (h: HudCtx) => {
    const { g, w: W, h: H, u, sec } = h;
    const tall = h.portrait;
    stage(h, edge);
    const m = (tall ? 36 : 70) * u;
    const band: Box = tall
      ? { x: m, y: H * 0.34, w: W - 2 * m, h: H * 0.3 }
      : { x: m, y: H * 0.3, w: W - 2 * m, h: H * 0.3 };
    const bw = band.w / YEARS;
    const xOf = (i: number) => band.x + i * bw;
    const fillK = smooth((sec - B.fill) / (B.fillEnd - B.fill));
    const idx = fillK * YEARS;
    const dk = into(sec, B.decades, 0.9);
    const zoom = withGrid ? into(sec, B.grid, 1.2) : 0;
    const marksK =
      into(sec, B.marks, 0.5) * (1 - into(sec, B.decades - 0.3, 0.4));

    // The grid the big band settles into.
    const gTop = H * (tall ? 0.21 : 0.24);
    const gBot = H - (tall ? 110 : 80) * u;
    const cols = tall ? 1 : 2;
    const per = Math.ceil(rows.length / cols);
    const colW = (W - 2 * m) / cols;
    const labW = (tall ? 220 : 200) * u;
    const rowH = (gBot - gTop) / per;
    const cell = (i: number): Box => {
      const c = Math.floor(i / per);
      const r = i % per;
      return {
        x: m + c * colW + labW,
        y: gTop + r * rowH + rowH * 0.1,
        w: colW - labW - (cols > 1 && c === 0 ? 30 * u : 0),
        h: rowH * 0.8,
      };
    };
    const mine = rows.findIndex((r) => r.id === city.id);
    const R = lerpBox(band, cell(mine), zoom);
    const rbw = R.w / YEARS;

    // The featured city's stripes: each one grows out of the middle as the scan line passes.
    const stripesA = 1 - 0.82 * dk * (1 - zoom);
    g.save();
    g.globalAlpha = stripesA;
    if (zoom < 1) {
      g.shadowColor = "rgba(0,0,0,0.6)";
      g.shadowBlur = 40 * u * (1 - zoom);
      g.fillStyle = "rgba(0,0,0,0.01)";
      g.fillRect(R.x, R.y, R.w, R.h);
      g.shadowBlur = 0;
    }
    for (let i = 0; i < YEARS; i++) {
      const grown = Math.min(1, Math.max(0, (idx - i) / 5));
      if (grown <= 0) break;
      const lift =
        ex &&
        marksK > 0 &&
        (D.first + i === ex.cool.year || D.first + i === ex.warm.year)
          ? marksK * 0.14
          : 0;
      const hh = R.h * (0.2 + 0.8 * pop(grown)) * (1 + lift);
      g.fillStyle = colorOf(city, i);
      g.fillRect(R.x + i * rbw, R.y + (R.h - hh) / 2, rbw + 0.8, hh);
    }
    g.restore();

    // The scan line riding the fill edge, with the year and its temperature.
    if (fillK > 0 && fillK < 1 && zoom === 0) {
      const sx = xOf(idx);
      g.save();
      g.globalCompositeOperation = "lighter";
      const beam = g.createLinearGradient(sx - 60 * u, 0, sx + 10 * u, 0);
      beam.addColorStop(0, "rgba(255,255,255,0)");
      beam.addColorStop(1, "rgba(255,255,255,0.55)");
      g.fillStyle = beam;
      g.fillRect(sx - 60 * u, band.y - 20 * u, 70 * u, band.h + 40 * u);
      g.fillStyle = "#fff";
      g.fillRect(sx - 1.5 * u, band.y - 30 * u, 3 * u, band.h + 60 * u);
      g.restore();
      const i = Math.min(YEARS - 1, Math.floor(idx));
      const t = city.t[i];
      const yr = D.first + i;
      const right = sx > band.x + band.w * 0.62;
      g.save();
      g.textAlign = right ? "right" : "left";
      g.textBaseline = "alphabetic";
      g.font = `800 ${(tall ? 110 : 96) * u}px ${h.font.display}`;
      g.fillStyle = "#fff";
      g.shadowColor = "rgba(0,0,0,0.7)";
      g.shadowBlur = 24 * u;
      const tx = sx + (right ? -24 : 24) * u;
      g.fillText(String(yr), tx, band.y - 54 * u);
      g.restore();
      if (t != null)
        tag(h, `${t.toFixed(1)}°F  ${fmt(t - base)}`, tx, band.y - 22 * u, {
          size: 18,
          align: right ? "right" : "left",
          color: colorOf(city, i),
        });
    }

    // The yearly temperatures as a line over the stripes, and the ten year average glowing.
    if (withLine && zoom < 1) {
      const lk = (1 - dk) * (1 - zoom);
      const yOf = (t: number) =>
        band.y +
        band.h * 0.88 -
        ((t - tMin) / Math.max(0.1, tMax - tMin)) * band.h * 0.76;
      const n = Math.min(YEARS - 1, idx);
      const path = (vals: (number | null)[]) => {
        g.beginPath();
        let on = false;
        for (let i = 0; i <= n; i++) {
          const v = vals[i];
          if (v == null) {
            on = false;
            continue;
          }
          const x = xOf(i + 0.5);
          if (!on) g.moveTo(x, yOf(v));
          else g.lineTo(x, yOf(v));
          on = true;
        }
      };
      g.save();
      g.globalAlpha = lk;
      g.lineJoin = "round";
      path(city.t);
      g.lineWidth = 2 * u;
      g.strokeStyle = "rgba(255,255,255,0.45)";
      g.stroke();
      path(smooth10);
      g.lineWidth = 6 * u;
      g.strokeStyle = "#fff";
      g.shadowColor = "#fff";
      g.shadowBlur = 16 * u;
      g.stroke();
      g.restore();
      if (fillK >= 1 && lk > 0.5)
        tag(
          h,
          "WHITE LINE: TEN YEAR AVERAGE",
          band.x + band.w,
          band.y - 18 * u,
          {
            size: 13,
            align: "right",
            color: alpha(h.ink, 0.75 * lk),
          },
        );
    }
    if (zoom === 0)
      sweep(h, band.x, band.y, band.w, band.h, (sec - B.fillEnd) / 1, {
        r: 0,
        a: 0.35,
      });

    // The color key under the band.
    const keyK = into(sec, B.fill + 0.4, 0.6) * (1 - zoom) * (1 - dk);
    if (keyK > 0) {
      const ky = band.y + band.h + (tall ? 40 : 34) * u;
      const kw = Math.min(band.w, 760 * u);
      const kx = band.x + (band.w - kw) / 2;
      g.save();
      g.globalAlpha = keyK;
      ramp.forEach((c, i) => {
        g.fillStyle = c;
        g.fillRect(kx + (i * kw) / STEPS, ky, kw / STEPS + 0.5, 14 * u);
      });
      tag(h, "COOLER", kx, ky + 40 * u, { size: 13 });
      tag(h, "WARMER", kx + kw, ky + 40 * u, { size: 13, align: "right" });
      tag(
        h,
        `1971 TO 2000 AVERAGE ${base.toFixed(1)}°F`,
        kx + kw / 2,
        ky + 40 * u,
        {
          size: 13,
          align: "center",
          color: alpha(h.ink, 0.85),
        },
      );
      g.restore();
    }

    // The coolest and warmest years lift out with their numbers.
    if (ex && marksK > 0) {
      const cards = [
        { k: "COOLEST YEAR", y: ex.cool.year, f: ex.cool.f, at: B.marks },
        { k: "WARMEST YEAR", y: ex.warm.year, f: ex.warm.f, at: B.marks + 0.7 },
      ];
      const cw = tall ? (band.w - 30 * u) / 2 : 360 * u;
      cards.forEach((c, j) => {
        const k = Math.min(1, Math.max(0, (sec - c.at) / 0.5)) * marksK;
        if (k <= 0) return;
        const i = c.y - D.first;
        const sx = xOf(i + 0.5);
        const cx = tall
          ? band.x + j * (cw + 30 * u)
          : Math.min(band.x + band.w - cw, Math.max(band.x, sx - cw / 2));
        const cy = band.y + band.h + (tall ? 130 : 90) * u;
        const ch = (tall ? 200 : 150) * u;
        const col = colorOf(city, i);
        g.save();
        g.globalAlpha = k;
        g.strokeStyle = col;
        g.lineWidth = 3 * u;
        g.shadowColor = col;
        g.shadowBlur = 14 * u;
        g.beginPath();
        g.moveTo(sx, band.y + band.h * 1.07);
        g.lineTo(sx, cy - 10 * u);
        g.lineTo(cx + cw / 2, cy);
        g.stroke();
        g.shadowBlur = 0;
        g.strokeStyle = "#fff";
        g.strokeRect(
          xOf(i) - 2 * u,
          band.y - band.h * 0.07,
          bw + 4 * u,
          band.h * 1.14,
        );
        g.translate(0, (1 - pop(k)) * 30 * u);
        glass(h, cx, cy, cw, ch, { edge: col, a: 0.9, glow: 24, r: 20 });
        g.fillStyle = col;
        g.beginPath();
        g.arc(cx + 36 * u, cy + 37 * u, 8 * u, 0, Math.PI * 2);
        g.fill();
        tag(h, c.k, cx + 54 * u, cy + 42 * u, {
          size: 15,
          color: alpha("#ffffff", 0.88),
        });
        g.font = `800 ${(tall ? 96 : 70) * u}px ${h.font.display}`;
        g.fillStyle = "#fff";
        g.textBaseline = "alphabetic";
        g.fillText(String(c.y), cx + 26 * u, cy + ch - 46 * u);
        tag(
          h,
          `${c.f.toFixed(1)}°F, ${fmt(c.f - base)} AGAINST THE AVERAGE`,
          cx + 28 * u,
          cy + ch - 20 * u,
          {
            size: 12,
            color: alpha(h.ink, 0.8),
          },
        );
        g.restore();
        sparks(h, sx, band.y + band.h / 2, sec - c.at, {
          seed: 40 + j,
          color: col,
          n: 24,
          reach: 120,
        });
      });
    }
    if (ex)
      flash(
        h,
        B.marks + 0.75,
        colorOf(city, ex.warm.year - D.first),
        0.5,
        0.22,
      );

    // Decade by decade: the stripes fold into one bar per decade, above or below the average.
    const barK = dk * (1 - zoom);
    if (barK > 0) {
      const mid = band.y + band.h / 2;
      g.save();
      g.globalAlpha = barK;
      g.fillStyle = alpha(h.ink, 0.5);
      g.fillRect(band.x, mid - 1 * u, band.w, 2 * u);
      decades.forEach((d, j) => {
        const k = smooth((sec - B.decades - j * 0.12) / 0.6);
        if (k <= 0) return;
        const i0 = Math.max(0, d.start - D.first);
        const i1 = Math.min(YEARS, d.start + 10 - D.first);
        const x = xOf(i0) + 3 * u;
        const w = xOf(i1) - xOf(i0) - 6 * u;
        const hh = Math.max(
          4 * u,
          (Math.abs(d.anomaly) / most) * band.h * 0.4 * k,
        );
        const up = d.anomaly >= 0;
        const col = ramp[stripeIndex(d.anomaly, scale)];
        g.fillStyle = col;
        g.shadowColor = col;
        g.shadowBlur = 16 * u;
        rr(g, x, up ? mid - hh : mid, w, hh, 6 * u);
        g.fill();
        g.shadowBlur = 0;
        tag(
          h,
          fmt(d.anomaly),
          x + w / 2,
          up ? mid - hh - 12 * u : mid + hh + 24 * u,
          {
            size: tall ? 11 : 13,
            align: "center",
            color: alpha(h.ink, 0.9 * k),
          },
        );
        tag(
          h,
          `${String(d.start).slice(2)}S`,
          x + w / 2,
          up ? mid + 26 * u : mid - 14 * u,
          {
            size: tall ? 11 : 12,
            align: "center",
            color: alpha(h.ink, 0.55 * k),
          },
        );
      });
      tag(
        h,
        "EACH DECADE AGAINST THE 1971 TO 2000 AVERAGE",
        band.x,
        band.y - 18 * u,
        {
          size: 14,
          color: edge,
        },
      );
      g.restore();
      if (last) {
        const hk = into(sec, B.decades + 1.6, 0.8) * (1 - zoom);
        if (hk > 0) {
          const cy = band.y + band.h + (tall ? 150 : 120) * u;
          riseText(
            h,
            `The ${last.start}s so far: ${fmt(last.anomaly)}`,
            W / 2,
            cy,
            hk,
            {
              size: tall ? 64 : 54,
              color: "#fff",
              align: "center",
              glow: ramp[stripeIndex(last.anomaly, scale)],
            },
          );
          g.save();
          g.globalAlpha = hk;
          tag(
            h,
            `${last.years} YEARS AVERAGED, ${last.start} TO ${last.start + last.years - 1}`,
            W / 2,
            cy + 40 * u,
            {
              size: 14,
              align: "center",
            },
          );
          g.restore();
        }
      }
    }

    // The pull back: every row a city, each on its own scale.
    if (zoom > 0) {
      g.save();
      rows.forEach((c, r) => {
        const b = cell(r);
        const me = c.id === city.id;
        const at = B.grid + 0.7 + (r % per) * 0.07 + Math.floor(r / per) * 0.2;
        const k = me ? 1 : smooth((sec - at) / 0.7);
        if (k <= 0) return;
        if (!me) {
          const n = Math.ceil(YEARS * k);
          const w = b.w / YEARS;
          for (let i = 0; i < n; i++) {
            g.fillStyle = colorOf(c, i);
            g.fillRect(b.x + i * w, b.y, w + 0.6, b.h);
          }
        }
        g.globalAlpha = Math.min(1, k * 1.4) * (me ? zoom : 1);
        g.font = `${me ? 800 : 700} ${Math.min(30, (rowH / u) * 0.5) * u}px ${h.font.display}`;
        g.fillStyle = me ? "#fff" : alpha(h.ink, 0.82);
        g.textAlign = "right";
        g.textBaseline = "middle";
        g.fillText(`${c.name}, ${c.st}`, b.x - 16 * u, b.y + b.h / 2);
        g.globalAlpha = 1;
      });
      const b = cell(mine);
      g.lineWidth = 3 * u;
      g.strokeStyle = alpha("#fff", zoom);
      g.shadowColor = edge;
      g.shadowBlur = 18 * u;
      g.strokeRect(b.x - 3 * u, b.y - 3 * u, b.w + 6 * u, b.h + 6 * u);
      g.restore();
      tag(
        h,
        `NOAA ANNUAL AVERAGES ${D.first} TO ${D.last}. EACH ROW IS COLORED ON ITS OWN CITY'S SCALE`,
        W / 2,
        H - (tall ? 70 : 40) * u,
        {
          size: 12,
          align: "center",
          color: alpha(h.ink, 0.6 * into(sec, B.grid + 1.6, 0.6)),
        },
      );
    } else {
      tag(
        h,
        `NOAA ANNUAL AVERAGES, ${D.first} TO ${D.last}`,
        W / 2,
        H - (tall ? 70 : 40) * u,
        {
          size: 12,
          align: "center",
          color: alpha(h.ink, 0.5 * into(sec, B.fill, 0.6)),
        },
      );
    }
  };
  return <Hud draw={draw} />;
}
