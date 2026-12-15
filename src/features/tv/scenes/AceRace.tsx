"use client";

import { useEffect } from "react";
import { at, DAYS } from "@/lib/tropical/aceRace";
import type { AceRace } from "@/lib/tropical/aceLive";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useScene } from "../core";
import { Empty, useDone } from "./PlaceKit";
import { Hud, alpha, ease, rr, type HudCtx } from "./video/clip";

/**
 * Hurricane Season ACE Race (Jay's Social Corner, list W4): this Atlantic season's accumulated
 * cyclone energy racing the three biggest seasons since 2004 and the average, day by day from
 * June 1, with each storm's name popping in the day it begins to add energy. Rows trade places
 * smoothly (a soft rank, so any frame is the same on a phone and on the render server). Drawn on
 * one canvas.
 */
export const ACE_RACE_CLIP = 14;
const INTRO = 1;
const RUN = 10;
const MONTHS = ["Jun", "Jul", "Aug", "Sep", "Oct", "Nov"];
const MONTH_AT = [0, 30, 61, 92, 122, 153];

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const seg = (sec: number, a: number, b: number) => clamp((sec - a) / (b - a));
/** June 1 plus `d` days, as "Aug 14". */
export function dateOf(d: number) {
  const t = new Date(Date.UTC(2001, 5, 1 + Math.round(d)));
  return t.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

type Row = { key: string; label: string; sub: string; v: number; c: string };

export default function AceRaceScene() {
  const ctx = useScene();
  const colors = useColors();
  const { data, failed } = useFeed<AceRace>("/api/tv/ace", 3 * 3_600_000);
  useDone(!!data || failed);
  useEffect(() => {
    if (!data) return;
    ctx.title({
      kick: "Atlantic hurricane season",
      title: `${data.now.year}|ACE Race`,
      sub: `Accumulated cyclone energy against the biggest seasons since ${data.since}`,
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);
  if (!data)
    return failed ? (
      <Empty
        title="The season race is unavailable"
        text="NHC's best tracks did not answer just now."
      />
    ) : null;

  const cNow = tvc(colors, "tv:ace:now");
  const cPast = tvc(colors, "tv:ace:past");
  const cAvg = tvc(colors, "tv:ace:avg");
  const edge = tvc(colors, "tv:vid:edge");
  const panel = tvc(colors, "tv:vid:panel");
  const ground = tvc(colors, "tv:vid:dim");
  const top = Math.max(
    ...data.rivals.map((r) => r.total),
    data.now.total,
    ...data.average,
  );
  const axis = Math.ceil((top * 1.06) / 10) * 10;

  const draw = (h: HudCtx) => {
    const { g, w: W, h: H, u, sec } = h;
    g.fillStyle = alpha(ground, 1);
    g.fillRect(0, 0, W, H);
    const k = ease(seg(sec, INTRO, INTRO + RUN));
    const day = k * (DAYS - 1);
    const intro = ease(seg(sec, 0, INTRO));
    const curves: {
      key: string;
      label: string;
      sub: string;
      daily: number[];
      c: string;
    }[] = [
      {
        key: "now",
        label: `${data.now.year}`,
        sub: "this season",
        daily: data.now.daily,
        c: cNow,
      },
      ...data.rivals.map((r, i) => ({
        key: `r${i}`,
        label: `${r.year}`,
        sub: `${r.total} in all`,
        daily: r.daily,
        c: cPast,
      })),
      {
        key: "avg",
        label: "Average",
        sub: `${data.since} on`,
        daily: data.average,
        c: cAvg,
      },
    ];
    const valueAt = (i: number, d: number) =>
      at(curves[i].daily, Math.min(Math.max(0, d), DAYS - 1));
    const rows: Row[] = curves.map((c, i) => ({
      key: c.key,
      label: c.label,
      sub: c.sub,
      v: valueAt(i, day),
      c: c.c,
    }));
    // Where each row sits: its rank, averaged over a few days either side, so rows glide past
    // each other instead of jumping (and a tie keeps the order they started in).
    const slot = (i: number) => {
      let sum = 0;
      for (let o = -3; o <= 3; o++) {
        const d = day + o;
        const v = valueAt(i, d);
        sum += curves.reduce((rank, _, j) => {
          if (j === i) return rank;
          const w = valueAt(j, d);
          return rank + (w > v || (w === v && j < i) ? 1 : 0);
        }, 0);
      }
      return sum / 7;
    };
    const tall = h.portrait;
    const left = (tall ? 28 : 60) * u;
    const right = W - (tall ? 28 : 90) * u;
    const t0 = H * (tall ? 0.24 : 0.29);
    const t1 = H * (tall ? 0.8 : 0.82);
    const rowH = (t1 - t0) / rows.length;
    const barH = rowH * 0.62;
    const labW = (tall ? 150 : 210) * u;
    const x0 = left + labW;
    const span = right - x0 - (tall ? 70 : 110) * u;

    g.save();
    g.globalAlpha = intro;
    // Gridlines every 50 ACE.
    g.textBaseline = "alphabetic";
    g.textAlign = "center";
    g.font = `700 ${16 * u}px ${h.font.mono}`;
    for (let v = 0; v <= axis; v += 50) {
      const x = x0 + (v / axis) * span;
      g.strokeStyle = alpha(h.ink, 0.1);
      g.lineWidth = 1.5 * u;
      g.beginPath();
      g.moveTo(x, t0 - 6 * u);
      g.lineTo(x, t1);
      g.stroke();
      g.fillStyle = alpha(h.ink, 0.55);
      g.fillText(String(v), x, t0 - 14 * u);
    }
    rows
      .map((r, i) => ({ r, i, s: slot(i) }))
      .sort((a, b) => (a.r.key === "now" ? 1 : 0) - (b.r.key === "now" ? 1 : 0))
      .forEach(({ r, s }) => {
        const y = t0 + s * rowH + (rowH - barH) / 2;
        const w = Math.max(6 * u, (r.v / axis) * span);
        const isNow = r.key === "now";
        const dash = r.key === "avg";
        g.save();
        rr(g, x0, y, w, barH, barH / 2);
        if (dash) {
          g.fillStyle = alpha(r.c, 0.28);
          g.fill();
          g.lineWidth = 3 * u;
          g.setLineDash([10 * u, 8 * u]);
          g.strokeStyle = r.c;
          g.stroke();
        } else {
          const grad = g.createLinearGradient(x0, 0, x0 + w, 0);
          grad.addColorStop(0, alpha(r.c, isNow ? 0.55 : 0.4));
          grad.addColorStop(1, alpha(r.c, isNow ? 1 : 0.85));
          g.fillStyle = grad;
          if (isNow) {
            g.shadowColor = r.c;
            g.shadowBlur = 26 * u;
          }
          g.fill();
        }
        g.restore();
        // Label on the left, number at the bar's tip.
        g.textAlign = "right";
        g.fillStyle = isNow ? "#fff" : alpha(h.ink, 0.92);
        g.font = `800 ${(isNow ? 46 : 38) * u}px ${h.font.display}`;
        g.fillText(r.label, x0 - 16 * u, y + barH * 0.52);
        g.font = `700 ${14 * u}px ${h.font.mono}`;
        g.fillStyle = alpha(h.ink, 0.6);
        g.fillText(r.sub.toUpperCase(), x0 - 16 * u, y + barH * 0.52 + 20 * u);
        g.textAlign = "left";
        g.font = `800 ${(isNow ? 44 : 34) * u}px ${h.font.display}`;
        g.fillStyle = isNow ? edge : "#fff";
        g.fillText(r.v.toFixed(1), x0 + w + 14 * u, y + barH * 0.66);
      });

    // Storm names pop in at the tip of this season's bar the day each begins to add energy.
    const nowRow = rows[0];
    const nowS = slot(0);
    const tipX = x0 + (nowRow.v / axis) * span;
    data.now.storms.forEach((s, n) => {
      const age = (day - s.day) / 4;
      if (age < 0 || age > 1) return;
      const a =
        ease(Math.min(1, age * 4)) * (1 - ease(clamp((age - 0.6) / 0.4)));
      const y = t0 + nowS * rowH - 4 * u - age * 26 * u;
      g.save();
      g.globalAlpha = a;
      const label = `${s.name}`;
      g.font = `800 ${28 * u}px ${h.font.display}`;
      const tw = g.measureText(label).width + 34 * u;
      const px = Math.min(right - tw, Math.max(x0, tipX - tw / 2));
      rr(g, px, y - 40 * u, tw, 46 * u, 23 * u);
      g.fillStyle = alpha(panel, 0.95);
      g.fill();
      g.lineWidth = 2.5 * u;
      g.strokeStyle = cNow;
      g.stroke();
      g.fillStyle = "#fff";
      g.textAlign = "center";
      g.fillText(label, px + tw / 2, y - 6 * u);
      g.restore();
      void n;
    });
    g.restore();

    // The calendar: months along the bottom with the day the race is on.
    const cy = t1 + (tall ? 70 : 62) * u;
    const cx0 = left;
    const cx1 = right;
    g.save();
    g.globalAlpha = intro;
    g.strokeStyle = alpha(h.ink, 0.25);
    g.lineWidth = 3 * u;
    g.beginPath();
    g.moveTo(cx0, cy);
    g.lineTo(cx1, cy);
    g.stroke();
    g.strokeStyle = cNow;
    g.beginPath();
    g.moveTo(cx0, cy);
    g.lineTo(cx0 + (cx1 - cx0) * (day / (DAYS - 1)), cy);
    g.stroke();
    g.textAlign = "center";
    g.font = `700 ${15 * u}px ${h.font.mono}`;
    MONTHS.forEach((m, i) => {
      const x = cx0 + (cx1 - cx0) * (MONTH_AT[i] / (DAYS - 1));
      g.fillStyle = alpha(h.ink, 0.6);
      g.fillText(m.toUpperCase(), x, cy + 28 * u);
      g.fillStyle = alpha(h.ink, 0.4);
      g.fillRect(x - 1 * u, cy - 6 * u, 2 * u, 12 * u);
    });
    g.beginPath();
    g.arc(cx0 + (cx1 - cx0) * (day / (DAYS - 1)), cy, 9 * u, 0, Math.PI * 2);
    g.fillStyle = "#fff";
    g.shadowColor = cNow;
    g.shadowBlur = 18 * u;
    g.fill();
    g.shadowBlur = 0;
    g.textAlign = "right";
    g.font = `800 ${(tall ? 54 : 62) * u}px ${h.font.display}`;
    g.fillStyle = "#fff";
    g.fillText(dateOf(day), right, t0 - 58 * u);
    g.restore();

    // The end: where this season finished among the seasons since the archive begins.
    const fin = ease(seg(sec, INTRO + RUN + 0.3, INTRO + RUN + 1.3));
    if (fin > 0) {
      const bw = Math.min(W - 2 * left, 860 * u);
      const bh = 112 * u;
      const bx = (W - bw) / 2;
      const by = H - bh - (tall ? 70 : 34) * u + (1 - fin) * 30 * u;
      g.save();
      g.globalAlpha = fin;
      rr(g, bx, by, bw, bh, 26 * u);
      g.fillStyle = alpha(panel, 0.96);
      g.fill();
      g.lineWidth = 3 * u;
      g.strokeStyle = edge;
      g.stroke();
      g.textAlign = "center";
      g.fillStyle = "#fff";
      g.font = `800 ${40 * u}px ${h.font.display}`;
      const quiet = data.rank > data.seasons / 2;
      g.fillText(
        `${data.now.year}: ${data.now.total.toFixed(1)} ACE · ${ordinal(data.rank)} of ${data.seasons} seasons`,
        W / 2,
        by + 52 * u,
      );
      g.font = `700 ${17 * u}px ${h.font.mono}`;
      g.letterSpacing = `${2 * u}px`;
      g.fillStyle = alpha(h.ink, 0.72);
      g.fillText(
        `${quiet ? "BELOW" : "ABOVE"} THE ${data.since} TO ${data.since + data.seasons - 2} AVERAGE OF ${at(data.average, DAYS - 1).toFixed(0)}`,
        W / 2,
        by + 88 * u,
      );
      g.letterSpacing = "0px";
      g.restore();
    }
  };
  return <Hud draw={draw} />;
}

function ordinal(n: number) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
}
