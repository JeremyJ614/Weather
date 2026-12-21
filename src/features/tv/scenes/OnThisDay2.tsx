"use client";

import { useRef } from "react";
import { pick } from "@/lib/colors/registry";
import type { OtdClip } from "@/lib/history/clip";
import { tierOf, windMph } from "@/lib/tropical/style";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useMapScene, useScene } from "../core";
import { Hud, alpha, rr, useClipLoop, type HudCtx } from "./video/clip";
import { glass, motes, pop, riseText, smooth, sweep } from "./video/wow";

/**
 * On This Day II (owner W12G, 2026-12-21: a better second design). The real map instead of a
 * drawn one: the date lands, the years roll back from today to the event's year in a film flash,
 * the camera dives from the whole country onto the event in 3D while its tornado tracks (or the
 * hurricane's path, or the reports) burn on in their strength colors, then NOAA's facts rise as
 * glass tiles and the years-on-this-date chart closes with the event's year lit.
 */
export const OTD2_LEN = 19;
const ROLL0 = 1.2;
const ROLL1 = 3.6;
const FLY0 = 3.4;
const FLY1 = 6.2;
const DRAW0 = 5.4;
const DRAW1 = 11.5;
const FACTS = 9.6;
const CHART = 14.4;
const KIND: Record<OtdClip["kind"], string> = {
  tornado: "TORNADO OUTBREAK",
  hurricane: "HURRICANE LANDFALL",
  wind: "DAMAGING WIND",
  hail: "LARGE HAIL",
};
const clamp = (v: number) => Math.max(0, Math.min(1, v));
type Cam = {
  center: [number, number];
  zoom: number;
  pitch: number;
  bearing: number;
};

export default function OnThisDay2() {
  const ctx = useScene();
  const colors = useColors();
  const { data } = useFeed<OtdClip>("/api/history/day", 3_600_000);
  const gold = tvc(colors, "tv:gold");
  const ef = (m: number) =>
    tvc(colors, `tv:vs:ef${Math.min(4, Math.max(0, m))}`);
  const rep = {
    torn: tvc(colors, "tv:vr:tornado"),
    wind: tvc(colors, "tv:vr:wind"),
    hail: tvc(colors, "tv:vr:hail"),
  };
  const trop = (kt: number) => {
    const t = tierOf(kt);
    return pick(colors, `trop:${t.key}`, t.color);
  };
  const cams = useRef<{ wide: Cam; deep: Cam } | null>(null);
  const tNow = useRef(0);

  useMapScene(
    (kit) => {
      if (!data) return;
      const xs: number[] = [];
      const ys: number[] = [];
      const add = (p: [number, number]) => {
        xs.push(p[0]);
        ys.push(p[1]);
      };
      if (data.storm) data.storm.pts.forEach((p) => add([p[0], p[1]]));
      else if (data.tracks.length)
        data.tracks.forEach((t) => {
          add(t.a);
          if (t.b) add(t.b);
        });
      else data.reports.forEach((r) => add(r.p));
      if (!xs.length) add([-95, 37]);
      let b: [number, number, number, number] = [
        Math.min(...xs),
        Math.min(...ys),
        Math.max(...xs),
        Math.max(...ys),
      ];
      const cx = (b[0] + b[2]) / 2;
      const cy = (b[1] + b[3]) / 2;
      const hw = Math.max(3, (b[2] - b[0]) / 2 + 0.8);
      const hh = Math.max(2, (b[3] - b[1]) / 2 + 0.6);
      b = [cx - hw, cy - hh, cx + hw, cy + hh];
      const side = ctx.portrait
        ? { top: 0.2, bottom: 0.4 }
        : { top: 0.16, bottom: 0.14, left: 0.04, right: 0.4 };
      const wide = kit.fit([-124.8, 24.4, -66.9, 49.4], side);
      const deep = kit.fit(b, side);
      cams.current = {
        wide: { ...wide, pitch: 0, bearing: 0 },
        deep: {
          ...deep,
          zoom: Math.min(deep.zoom, 7.2),
          pitch: ctx.tier === "low" ? 20 : 50,
          bearing: -12,
        },
      };
      kit.shot(cams.current.wide as never);
      ctx.done();
      return () => {
        cams.current = null;
      };
    },
    [data],
  );

  useClipLoop((sec) => {
    const t = Math.min(OTD2_LEN, sec);
    tNow.current = t;
    const m = ctx.map as unknown as { jumpTo: (o: object) => void } | null;
    const C = cams.current;
    if (!m || !C || ctx.editing) return;
    if (ctx.calm) return m.jumpTo(C.deep);
    const k = smooth(clamp((t - FLY0) / (FLY1 - FLY0)));
    const arc = Math.sin(Math.PI * k) * 0.5;
    m.jumpTo({
      center: [
        C.wide.center[0] + (C.deep.center[0] - C.wide.center[0]) * k,
        C.wide.center[1] + (C.deep.center[1] - C.wide.center[1]) * k,
      ],
      zoom:
        C.wide.zoom +
        (C.deep.zoom - C.wide.zoom) * k -
        arc +
        0.012 * Math.max(0, t - FLY1),
      pitch: C.deep.pitch * k,
      bearing: C.deep.bearing * k + Math.max(0, t - FLY1) * 0.9,
    });
  }, !!data);

  const draw = (h0: HudCtx) => {
    if (!data) return;
    const h: HudCtx = { ...h0, u: h0.u * (h0.portrait ? 1.4 : 1.1) };
    const { g, w, u } = h;
    const H = h.h;
    const P = h.portrait;
    const t = tNow.current;
    const m = ctx.map as unknown as {
      project: (l: [number, number]) => { x: number; y: number };
    } | null;
    const label = (
      txt: string,
      x: number,
      y: number,
      c: string,
      size = 13,
      align: CanvasTextAlign = "left",
    ) => {
      g.font = `700 ${size * u}px ${h.font.mono}`;
      g.letterSpacing = `${size * 0.2 * u}px`;
      g.textAlign = align;
      g.fillStyle = c;
      g.fillText(txt, x, y);
      g.letterSpacing = "0px";
    };

    // The roll back through time: a sepia veil and film grain that lift as the camera dives.
    const veil = 1 - smooth(clamp((t - FLY0) / 1.4));
    if (veil > 0) {
      g.fillStyle = `rgba(18,12,4,${0.78 * veil})`;
      g.fillRect(0, 0, w, H);
      motes(h, "#f3d9a4", { n: 70, a: 0.35 * veil, seed: Math.floor(t * 12) });
      const now = data.through + 1;
      const k = smooth(clamp((t - ROLL0) / (ROLL1 - ROLL0)));
      const yr = Math.round(now - (now - data.year) * k);
      g.save();
      g.globalAlpha = veil;
      label("ON THIS DAY", w / 2, H * 0.3, gold, P ? 18 : 20, "center");
      riseText(
        h,
        data.date.toUpperCase(),
        w / 2,
        H * 0.3 + 64 * u,
        clamp(t / 0.9),
        {
          size: P ? 56 : 72,
          color: "#ffffff",
          align: "center",
        },
      );
      g.textAlign = "center";
      g.font = `900 ${(P ? 150 : 200) * u}px ${h.font.display}`;
      g.fillStyle = alpha(gold, 0.95);
      g.shadowColor = gold;
      g.shadowBlur = 40 * u * (k >= 1 ? 1 : 0.5);
      g.fillText(String(yr), w / 2, H * 0.3 + (P ? 230 : 260) * u);
      g.shadowBlur = 0;
      // A flash when it lands.
      const fl = clamp(1 - Math.abs(t - ROLL1) / 0.25);
      if (fl > 0) {
        g.fillStyle = `rgba(255,240,210,${0.35 * fl})`;
        g.fillRect(0, 0, w, H);
      }
      g.restore();
    }

    // The event burns on.
    if (m && t > DRAW0 - 0.4) {
      const k = clamp((t - DRAW0) / (DRAW1 - DRAW0));
      g.save();
      g.lineCap = "round";
      if (data.storm) {
        const pts = data.storm.pts;
        const upto = Math.max(1, Math.floor(k * (pts.length - 1)));
        for (let i = 1; i <= upto; i++) {
          const a = m.project([pts[i - 1][0], pts[i - 1][1]]);
          const b = m.project([pts[i][0], pts[i][1]]);
          const c = trop(pts[i][2]);
          g.strokeStyle = c;
          g.shadowColor = c;
          g.shadowBlur = 16 * u;
          g.lineWidth = 6 * u;
          g.beginPath();
          g.moveTo(a.x, a.y);
          g.lineTo(b.x, b.y);
          g.stroke();
        }
        const hp = pts[upto];
        const p = m.project([hp[0], hp[1]]);
        const spin = t * 5;
        g.shadowBlur = 0;
        g.strokeStyle = "#ffffff";
        g.lineWidth = 3 * u;
        for (let a = 0; a < 2; a++) {
          g.beginPath();
          g.arc(p.x, p.y, 18 * u, spin + a * Math.PI, spin + a * Math.PI + 1.6);
          g.stroke();
        }
        label(
          `${windMph(hp[2])} MPH`,
          p.x,
          p.y - 30 * u,
          "#ffffff",
          13,
          "center",
        );
      } else if (data.tracks.length) {
        const n = data.tracks.length;
        data.tracks.forEach((tr, i) => {
          const at = (i + 0.5) / n;
          const e = clamp((k - at * 0.85) / 0.15);
          if (e <= 0) return;
          const a = m.project(tr.a);
          const c = ef(tr.mag);
          if (tr.b) {
            const b = m.project(tr.b);
            const x = a.x + (b.x - a.x) * e;
            const y = a.y + (b.y - a.y) * e;
            g.strokeStyle = c;
            g.shadowColor = c;
            g.shadowBlur = 14 * u;
            g.lineWidth = (3 + tr.mag * 1.3) * u;
            g.beginPath();
            g.moveTo(a.x, a.y);
            g.lineTo(x, y);
            g.stroke();
            if (e < 1) {
              g.beginPath();
              g.arc(x, y, (5 + tr.mag) * u, 0, Math.PI * 2);
              g.fillStyle = "#ffffff";
              g.fill();
            }
          } else {
            g.beginPath();
            g.arc(a.x, a.y, (4 + tr.mag) * u * pop(e), 0, Math.PI * 2);
            g.fillStyle = c;
            g.shadowColor = c;
            g.shadowBlur = 12 * u;
            g.fill();
          }
        });
      } else {
        const n = data.reports.length;
        data.reports.forEach((r, i) => {
          const e = clamp((k - ((i + 0.5) / n) * 0.85) / 0.15);
          if (e <= 0) return;
          const p = m.project(r.p);
          g.beginPath();
          g.arc(p.x, p.y, 5 * u * pop(e), 0, Math.PI * 2);
          g.fillStyle = rep[r.k];
          g.shadowColor = rep[r.k];
          g.shadowBlur = 10 * u;
          g.fill();
        });
      }
      g.restore();
    }

    // The title card and the facts.
    const colW = P ? w - 48 * u : Math.min(520 * u, w * 0.36);
    const cx = P ? 24 * u : w - colW - 40 * u;
    const top = P ? H * 0.58 : 60 * u;
    const e1 = clamp((t - (FLY1 - 0.4)) / 0.7);
    if (e1 > 0) {
      g.save();
      g.globalAlpha = e1;
      g.translate((1 - pop(e1)) * 50 * u, 0);
      const ch = P ? 230 * u : 280 * u;
      glass(h, cx, top, colW, ch, { edge: gold, r: 24, a: 0.9, glow: 16 });
      label(
        `ON THIS DAY · ${data.date.toUpperCase()}, ${data.year}`,
        cx + 26 * u,
        top + 38 * u,
        gold,
        12,
      );
      label(
        KIND[data.kind],
        cx + 26 * u,
        top + 62 * u,
        alpha("#ffffff", 0.65),
        11,
      );
      g.font = `800 ${(P ? 38 : 44) * u}px ${h.font.display}`;
      const words = (data.storm?.name ?? data.title).toUpperCase().split(" ");
      const ls: string[] = [];
      let ln = "";
      for (const wd of words) {
        const tt = ln ? `${ln} ${wd}` : wd;
        if (g.measureText(tt).width > colW - 52 * u && ln) {
          ls.push(ln);
          ln = wd;
        } else ln = tt;
      }
      if (ln) ls.push(ln);
      ls.slice(0, 2).forEach((l, q) =>
        riseText(
          h,
          l,
          cx + 26 * u,
          top + (P ? 108 : 114) * u + q * 46 * u,
          clamp((t - FLY1 - q * 0.15) / 0.8),
          {
            size: P ? 38 : 44,
            color: "#ffffff",
          },
        ),
      );
      const ty = top + (P ? 108 : 114) * u + Math.min(2, ls.length) * 46 * u;
      g.font = `500 ${(P ? 17 : 18) * u}px ${h.font.body}`;
      g.fillStyle = alpha("#ffffff", 0.86);
      g.textAlign = "left";
      const lw: string[] = [];
      ln = "";
      for (const wd of data.line.split(" ")) {
        const tt = ln ? `${ln} ${wd}` : wd;
        if (g.measureText(tt).width > colW - 52 * u && ln) {
          lw.push(ln);
          ln = wd;
        } else ln = tt;
      }
      if (ln) lw.push(ln);
      const maxL = Math.max(1, Math.floor((top + ch - ty - 10 * u) / (26 * u)));
      lw.slice(0, maxL).forEach((l, q) => {
        g.globalAlpha = e1 * clamp((t - FLY1 - 0.6 - q * 0.2) / 0.5);
        g.fillText(
          q === maxL - 1 && lw.length > maxL ? `${l}…` : l,
          cx + 26 * u,
          ty + q * 26 * u,
        );
      });
      g.globalAlpha = e1;
      sweep(h, cx, top, colW, ch, (t - FLY1 - 0.3) / 1.4, {
        color: gold,
        a: 0.18,
        r: 24,
      });
      g.restore();

      // NOAA's facts, as tiles.
      const stats = data.stats.slice(0, 4);
      const tg = 12 * u;
      const tw = (colW - tg) / 2;
      const th = (P ? 96 : 104) * u;
      const sy = top + ch + 16 * u;
      stats.forEach((s, q) => {
        const e = clamp((t - FACTS - q * 0.22) / 0.6);
        if (e <= 0) return;
        const x = cx + (q % 2) * (tw + tg);
        const y = sy + Math.floor(q / 2) * (th + tg);
        if (P && y + th > H - 40 * u) return;
        g.save();
        g.globalAlpha = e;
        g.translate(0, (1 - pop(e)) * 20 * u);
        const c = /strong/i.test(s.k)
          ? ef(Number(s.v.replace(/\D/g, "")) || 0)
          : /kill|death/i.test(s.k)
            ? rep.torn
            : gold;
        glass(h, x, y, tw, th, { edge: c, r: 18, a: 0.9 });
        g.textAlign = "left";
        g.font = `800 ${(P ? 40 : 46) * u}px ${h.font.display}`;
        g.fillStyle = "#ffffff";
        g.shadowColor = c;
        g.shadowBlur = 14 * u;
        g.fillText(s.v, x + 20 * u, y + th * 0.58);
        g.shadowBlur = 0;
        label(s.k.toUpperCase(), x + 20 * u, y + th - 18 * u, c, 11);
        g.restore();
      });
    }

    // The years on this date, with the event's year lit.
    const bars = data.series.bars;
    const ce = clamp((t - CHART) / 0.8);
    if (bars?.length && ce > 0 && !P) {
      const bx = 40 * u;
      const bw = w - colW - 120 * u;
      const bh = 150 * u;
      const by = H - bh - 40 * u;
      g.save();
      g.globalAlpha = ce;
      glass(h, bx, by, bw, bh, { edge: alpha("#ffffff", 0.4), r: 20, a: 0.86 });
      label(
        data.series.label,
        bx + 22 * u,
        by + 30 * u,
        alpha("#ffffff", 0.7),
        11,
      );
      const max = Math.max(1, ...bars.map((b) => b.n));
      const step = (bw - 44 * u) / bars.length;
      bars.forEach((b, i) => {
        const hit = b.year === data.year;
        const v =
          (b.n / max) *
          (bh - 70 * u) *
          smooth(clamp((t - CHART - (i / bars.length) * 0.8) / 0.5));
        const x = bx + 22 * u + i * step;
        rr(
          g,
          x,
          by + bh - 22 * u - v,
          Math.max(1, step - 2 * u),
          Math.max(v, 1.5 * u),
          Math.min(3 * u, step / 2),
        );
        g.fillStyle = hit ? gold : alpha("#ffffff", 0.32);
        if (hit) {
          g.shadowColor = gold;
          g.shadowBlur = 18 * u;
        }
        g.fill();
        g.shadowBlur = 0;
        if (hit)
          label(
            String(b.year),
            x + step / 2,
            by + bh - 28 * u - v - 8 * u,
            gold,
            12,
            "center",
          );
      });
      label(
        String(bars[0].year),
        bx + 22 * u,
        by + bh - 6 * u,
        alpha("#ffffff", 0.5),
        10,
      );
      label(
        String(bars.at(-1)!.year),
        bx + bw - 22 * u,
        by + bh - 6 * u,
        alpha("#ffffff", 0.5),
        10,
        "right",
      );
      g.restore();
    }

    // Sign off.
    const se = clamp((t - (OTD2_LEN - 2.4)) / 0.6);
    if (se > 0)
      label(
        "WEATHER.SSWX.SPACE · NOAA STORM EVENTS",
        w / 2,
        P ? 56 * u : 40 * u,
        alpha(gold, se),
        13,
        "center",
      );
  };

  if (!data) return null;
  return <Hud draw={draw} />;
}
