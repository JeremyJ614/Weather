"use client";

import { useEffect, useMemo } from "react";
import data from "@/lib/climo/stripes.json";
import {
  baseline,
  extremes,
  gridCities,
  nearestCity,
  spread,
  STEPS,
  stripeIndex,
  type StripeCity,
  type StripeData,
} from "@/lib/climo/stripes";
import { tvc } from "@/lib/tv/colors";
import { useColors, useScene } from "../core";
import { useDone, usePlace } from "./PlaceKit";
import { Hud, alpha, ease, lift, rr, type HudCtx } from "./video/clip";

/**
 * Warming Stripes Story (Jay's Social Corner, list W4): one city's years fill in left to right as
 * colored stripes (blue cooler, red warmer than its own 1971 to 2000 average), the coolest and
 * warmest years are marked, then the picture pulls back into a national grid where every row is
 * a city. Data only, no commentary. Drawn on one canvas.
 */
export const STRIPES_CLIP = 16;
const D = data as StripeData;
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const seg = (sec: number, a: number, b: number) => clamp((sec - a) / (b - a));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

type Rect = { x: number; y: number; w: number; h: number };

export default function WarmingStripes() {
  const ctx = useScene();
  const colors = useColors();
  const pl = usePlace();
  const { city, rows } = useMemo(() => {
    const c = nearestCity(D.cities, pl.lat, pl.lon).city;
    return { city: c, rows: gridCities(D.cities, c, 24) };
  }, [pl.lat, pl.lon]);
  useDone(true);
  useEffect(() => {
    ctx.title({
      kick: "Warming stripes",
      title: `${city.name}|Warming Stripes`,
      sub: `Annual average temperature, ${D.first} to ${D.last}. Blue is cooler than its 1971 to 2000 average, red is warmer.`,
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [city]);

  const ramp = Array.from({ length: STEPS }, (_, i) =>
    tvc(colors, `tv:stripes:${i}`),
  );
  const edge = tvc(colors, "tv:vid:edge");
  const panel = tvc(colors, "tv:vid:panel");
  const ground = tvc(colors, "tv:vid:dim");
  const ex = extremes(city, D.first)!;
  const years = D.last - D.first + 1;

  const stripeColor = (c: StripeCity, i: number, s: number, b: number) => {
    const t = c.t[i];
    return t == null ? "#2a2f3a" : ramp[stripeIndex(t - b, s)];
  };
  const mine = {
    base: baseline(city, D.first) ?? 55,
    scale: spread(city, D.first),
  };

  const draw = (h: HudCtx) => {
    const { g, w: W, h: H, u, sec } = h;
    const tall = h.portrait;
    g.fillStyle = alpha(ground, 1);
    g.fillRect(0, 0, W, H);

    const left = (tall ? 28 : 70) * u;
    const right = W - (tall ? 28 : 70) * u;
    const top = H * (tall ? 0.24 : 0.3);
    // The big band, and the grid's cell for the same city.
    const gridTop = top;
    const gridBottom = H - (tall ? 90 : 70) * u;
    const bh0 = H * (tall ? 0.36 : 0.3);
    const big: Rect = {
      x: left,
      y: top + Math.max(0, (gridBottom - top - (bh0 + 170 * u)) / 2) + 20 * u,
      w: right - left,
      h: bh0,
    };
    const cols = tall ? 1 : 2;
    const perCol = Math.ceil(rows.length / cols);
    const colW = (right - left) / cols;
    const labW = (tall ? 140 : 160) * u;
    const rowH = (gridBottom - gridTop) / perCol;
    const cell = (i: number): Rect => {
      const c = Math.floor(i / perCol);
      const r = i % perCol;
      return {
        x: left + c * colW + labW,
        y: gridTop + r * rowH + rowH * 0.12,
        w: colW - labW - (cols > 1 && c === 0 ? 24 * u : 0),
        h: rowH * 0.76,
      };
    };
    const mineIdx = rows.findIndex((r) => r.id === city.id);
    const zoom = ease(seg(sec, 9.8, 11.4));
    const rect: Rect = {
      x: lerp(big.x, cell(mineIdx).x, zoom),
      y: lerp(big.y, cell(mineIdx).y, zoom),
      w: lerp(big.w, cell(mineIdx).w, zoom),
      h: lerp(big.h, cell(mineIdx).h, zoom),
    };

    const draws = (
      c: StripeCity,
      r: Rect,
      upto: number,
      s: number,
      b: number,
    ) => {
      const bw = r.w / years;
      const n = Math.min(years, Math.floor(upto));
      for (let i = 0; i < n; i++) {
        g.fillStyle = stripeColor(c, i, s, b);
        g.fillRect(r.x + i * bw, r.y, bw + 0.8, r.h);
      }
    };

    // The featured city: stripes fill in over six seconds.
    const fill = ease(seg(sec, 1, 8)) * years;
    g.save();
    if (zoom === 0) {
      g.shadowColor = alpha("#000", 0.6);
      g.shadowBlur = 30 * u;
    }
    draws(city, rect, fill, mine.scale, mine.base);
    g.restore();
    if (zoom > 0) {
      g.lineWidth = 3 * u * zoom;
      g.strokeStyle = edge;
      g.strokeRect(rect.x, rect.y, rect.w, rect.h);
    }

    // The pen and the year it is on.
    const penOn =
      (1 - ease(seg(sec, 8, 8.6))) * ease(seg(sec, 0.6, 1.2)) * (1 - zoom);
    if (penOn > 0) {
      const px = rect.x + (fill / years) * rect.w;
      g.save();
      g.globalAlpha = penOn;
      g.fillStyle = "#fff";
      g.fillRect(px - 1.5 * u, rect.y - 14 * u, 3 * u, rect.h + 28 * u);
      const yr = D.first + Math.min(years - 1, Math.floor(fill));
      g.textAlign = "center";
      g.font = `800 ${52 * u}px ${h.font.display}`;
      g.fillStyle = "#fff";
      g.fillText(
        String(yr),
        Math.min(rect.x + rect.w - 50 * u, Math.max(rect.x + 50 * u, px)),
        rect.y - 26 * u,
      );
      g.restore();
    }

    // Decade labels along the foot.
    const dec = ease(seg(sec, 1, 2)) * (1 - zoom);
    if (dec > 0) {
      g.save();
      g.globalAlpha = dec;
      g.textAlign = "center";
      g.font = `700 ${18 * u}px ${h.font.mono}`;
      for (let y = Math.ceil(D.first / 20) * 20; y <= D.last; y += 20) {
        const x = rect.x + ((y - D.first + 0.5) / years) * rect.w;
        g.fillStyle = alpha(h.ink, 0.5);
        g.fillRect(x - 1 * u, rect.y + rect.h, 2 * u, 10 * u);
        g.fillStyle = alpha(h.ink, 0.78);
        g.fillText(String(y), x, rect.y + rect.h + 36 * u);
      }
      g.restore();
    }

    // The coolest and warmest year, marked once the stripes are in.
    const mk = ease(seg(sec, 8.2, 9.2)) * (1 - zoom);
    if (mk > 0) {
      g.save();
      g.globalAlpha = mk;
      const marks = [
        { tag: "COOLEST", e: ex.cool, c: ramp[2] },
        { tag: "WARMEST", e: ex.warm, c: ramp[13] },
      ];
      marks.forEach((m, q) => {
        const x = rect.x + ((m.e.year - D.first + 0.5) / years) * rect.w;
        g.strokeStyle = "#fff";
        g.lineWidth = 3 * u;
        g.beginPath();
        g.moveTo(x, rect.y);
        g.lineTo(x, rect.y + rect.h + 56 * u + q * 0);
        g.stroke();
        const bw = 250 * u;
        const bh = 86 * u;
        const bx = Math.min(right - bw, Math.max(left, x - bw / 2));
        const by = rect.y + rect.h + 70 * u;
        rr(g, bx, by, bw, bh, 18 * u);
        g.fillStyle = alpha(panel, 0.96);
        g.fill();
        g.lineWidth = 3 * u;
        g.strokeStyle = m.c;
        g.stroke();
        g.textAlign = "left";
        g.font = `700 ${15 * u}px ${h.font.mono}`;
        g.letterSpacing = `${2 * u}px`;
        g.fillStyle = alpha(h.ink, 0.75);
        g.fillText(`${m.tag} YEAR`, bx + 20 * u, by + 30 * u);
        g.letterSpacing = "0px";
        g.font = `800 ${40 * u}px ${h.font.display}`;
        g.fillStyle = "#fff";
        g.fillText(String(m.e.year), bx + 20 * u, by + 72 * u);
        g.textAlign = "right";
        g.fillStyle = lift(m.c, 0.62);
        g.fillText(`${m.e.f.toFixed(1)}°F`, bx + bw - 20 * u, by + 72 * u);
      });
      g.restore();
    }

    // Pulling back: every other city's stripes fill their rows, and the label of each.
    if (zoom > 0) {
      rows.forEach((c, i) => {
        const cr = cell(i);
        const isMine = i === mineIdx;
        const a = ease(seg(sec, 10.1 + i * 0.045, 10.9 + i * 0.045));
        g.save();
        g.globalAlpha = Math.max(a, isMine ? zoom : 0);
        if (!isMine) {
          const reveal =
            ease(seg(sec, 10.2 + i * 0.05, 11.7 + i * 0.05)) * years;
          draws(c, cr, reveal, spread(c, D.first), baseline(c, D.first) ?? 55);
        }
        g.textAlign = "right";
        g.textBaseline = "middle";
        let fs = Math.min(30, (rowH / u) * 0.5) * u;
        g.font = `${isMine ? 800 : 700} ${fs}px ${h.font.display}`;
        while (g.measureText(c.name).width > labW - 18 * u && fs > 9 * u) {
          fs -= u;
          g.font = `${isMine ? 800 : 700} ${fs}px ${h.font.display}`;
        }
        g.fillStyle = isMine ? edge : alpha(h.ink, 0.92);
        g.fillText(c.name, cr.x - 12 * u, cr.y + cr.h / 2);
        g.restore();
      });
      g.textBaseline = "alphabetic";
      // The key: what the colors mean, and where the numbers come from.
      const ky = H - (tall ? 52 : 36) * u;
      const kw = Math.min(W - 2 * left, 620 * u);
      const kx = (W - kw) / 2;
      const kin = ease(seg(sec, 11.6, 12.6));
      g.save();
      g.globalAlpha = kin;
      ramp.forEach((c, i) => {
        g.fillStyle = c;
        g.fillRect(
          kx + (i / STEPS) * kw,
          ky - 16 * u,
          kw / STEPS + 0.5,
          16 * u,
        );
      });
      g.font = `700 ${15 * u}px ${h.font.mono}`;
      g.letterSpacing = `${1.5 * u}px`;
      g.fillStyle = alpha(h.ink, 0.8);
      g.textAlign = "left";
      g.fillText("COOLER THAN ITS 1971 TO 2000 AVERAGE", kx, ky + 22 * u);
      g.textAlign = "right";
      g.fillText("WARMER", kx + kw, ky + 22 * u);
      g.letterSpacing = "0px";
      g.restore();
    }
  };
  return <Hud draw={draw} />;
}
