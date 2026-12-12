"use client";

import { useEffect, useMemo, useState } from "react";
import { pick } from "@/lib/colors/pick";
import { GAUGE_LEVELS } from "@/lib/rivers/style";
import type { Gauge, Hydro } from "@/lib/rivers/data";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useScene } from "../core";
import { Empty, useDone, usePlace } from "./PlaceKit";
import {
  Hud,
  alpha,
  lift,
  rr,
  stamp,
  dayTicks,
  type HudCtx,
} from "./video/clip";
import { into, plate, span, stage, stageBox, tag, type Box } from "./video/kit";
import { ease } from "./video/clip";
import {
  catRank,
  crestOrder,
  buildWave,
  sampleAt,
  waveDomain,
  worstOf,
  type Wave,
} from "./video/river";
import { mix } from "./video/skyart";

/**
 * River Crest Wave (Jay's Social Corner, upgrade list Z2 16): the river gauges near a place as a
 * ridge plot of waves, each a gauge's stage as a share of its own flood stage (the last three
 * days observed, then the official forecast), stacked with the earliest crest on top so the crest
 * reads as one wave rolling down the page. A bright edge sweeps through time; every wave lights up
 * and marks its crest as the edge passes it, and the part above flood stage is colored by how bad
 * it gets. The numbers are the River & Flood Gauges page's own.
 */
export const RIVER_CREST_CLIP = 16;
const SWEEP_AT = 0.9;
const SWEEP_LEN = 9.2;

type Near = Gauge & { miles: number };
type Hyd = { observed: Hydro; forecast: Hydro; units: string };

const r1 = (v: number) => (Math.round(v * 10) / 10).toString();
const VERDICT: Record<string, string> = {
  normal: "NO FLOODING EXPECTED",
  action: "ACTION STAGE",
  minor: "MINOR FLOODING",
  moderate: "MODERATE FLOODING",
  major: "MAJOR FLOODING",
};

/** Up to six hydrographs at once (hooks cannot loop). */
function useHydros(ids: (string | undefined)[]) {
  const u = (i: number) => (ids[i] ? `/api/rivers/gauge?id=${ids[i]}` : null);
  return [
    useFeed<Hyd>(u(0), 900_000),
    useFeed<Hyd>(u(1), 900_000),
    useFeed<Hyd>(u(2), 900_000),
    useFeed<Hyd>(u(3), 900_000),
    useFeed<Hyd>(u(4), 900_000),
    useFeed<Hyd>(u(5), 900_000),
  ];
}

function layout(h: HudCtx): { chart: Box; card: Box } {
  const s = stageBox(h);
  const gap = 28 * h.u;
  if (h.portrait) {
    const ch = s.h * 0.6;
    return {
      chart: { x: s.x, y: s.y, w: s.w, h: ch },
      card: { x: s.x, y: s.y + ch + gap, w: s.w, h: s.h - ch - gap },
    };
  }
  const cw = s.w * 0.62;
  return {
    chart: { x: s.x, y: s.y, w: cw, h: s.h },
    card: { x: s.x + cw + 44 * h.u, y: s.y, w: s.w - cw - 44 * h.u, h: s.h },
  };
}

export default function RiverCrest() {
  const ctx = useScene();
  const colors = useColors();
  const pl = usePlace();
  const near = useFeed<{ gauges: Near[] }>(
    `/api/rivers/near?lat=${pl.lat}&lon=${pl.lon}`,
    600_000,
  );
  const zone = useFeed<{ place?: { timeZone?: string } }>(
    `/api/weather?lat=${pl.lat}&lon=${pl.lon}&hours=24`,
    1_800_000,
  );
  const tz =
    zone.data?.place?.timeZone ??
    (typeof Intl !== "undefined"
      ? Intl.DateTimeFormat().resolvedOptions().timeZone
      : "UTC");
  const cand = useMemo(
    () =>
      (near.data?.gauges ?? [])
        .filter((g) => g.flood != null && g.stage != null)
        .slice(0, 6),
    [near.data],
  );
  const hy = useHydros(cand.map((g) => g.id));
  const settled =
    !!near.data && cand.every((_, i) => hy[i].data != null || hy[i].failed);
  useDone(settled || near.failed);
  const [nowT] = useState(() => new Date().getTime());
  const d0 = hy[0].data;
  const d1 = hy[1].data;
  const d2 = hy[2].data;
  const d3 = hy[3].data;
  const d4 = hy[4].data;
  const d5 = hy[5].data;
  const waves = useMemo(() => {
    const ds = [d0, d1, d2, d3, d4, d5];
    const out: Wave[] = [];
    cand.forEach((g, i) => {
      const d = ds[i];
      const w = d ? buildWave(g, d, nowT) : null;
      if (w) out.push(w);
    });
    return crestOrder(out);
  }, [cand, d0, d1, d2, d3, d4, d5, nowT]);
  const [t0, t1] = useMemo(() => waveDomain(waves, nowT), [waves, nowT]);
  const N = 240;
  // Every wave sampled across the picture's span once, so a frame only walks the numbers.
  const grid = useMemo(
    () =>
      waves.map((w) =>
        Array.from({ length: N + 1 }, (_, k) =>
          sampleAt(w.seq, t0 + ((t1 - t0) * k) / N),
        ),
      ),
    [waves, t0, t1],
  );
  const verdict = useMemo(() => worstOf(waves), [waves]);
  const top = useMemo(() => {
    let b: Wave | null = null;
    for (const w of waves)
      if (!b || w.crest.v / w.flood > b.crest.v / b.flood) b = w;
    return b;
  }, [waves]);

  useEffect(() => {
    if (!waves.length) return;
    ctx.title({
      kick: "River gauges",
      title: "Crest|Wave",
      sub: `${pl.label} · ${waves.length} river gauge${waves.length === 1 ? "" : "s"}`,
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waves, pl.label]);

  if (!waves.length || !top)
    return settled || near.failed ? (
      <Empty
        title="No river crest to show"
        text={
          near.failed
            ? "The river gauge service is not answering for this place right now. River gauges cover U.S. places."
            : "No National Weather Service river gauge with a flood stage and a forecast is within 75 miles of this place."
        }
      />
    ) : null;

  const panel = tvc(colors, "tv:vid:panel");
  const water = tvc(colors, "tv:vc:water");
  const cc = (cat: string) =>
    pick(
      colors,
      `gauge:${cat}`,
      GAUGE_LEVELS.find((l) => l.key === cat)?.color ?? "#22c55e",
    );
  const waveColor = (w: Wave) => (w.cat === "normal" ? water : cc(w.cat));
  const vmax = Math.max(1, ...waves.map((w) => w.crest.v / w.flood));
  const accent = catRank(verdict.cat) ? cc(verdict.cat) : water;
  const n = waves.length;

  const draw = (h: HudCtx) => {
    const { g, u, sec } = h;
    const L = layout(h);
    const B = L.chart;
    const intro = into(sec, 0, 0.7);
    stage(h, water, "#04101a");

    // ----- the chart panel
    g.save();
    g.globalAlpha = intro;
    rr(g, B.x, B.y, B.w, B.h, 26 * u);
    const bg = g.createLinearGradient(0, B.y, 0, B.y + B.h);
    bg.addColorStop(0, "#071c2e");
    bg.addColorStop(1, "#040b14");
    g.fillStyle = bg;
    g.fill();
    g.save();
    g.clip();
    const pad = 22 * u;
    const lg = (h.portrait ? 188 : 216) * u;
    const x0 = B.x + pad + lg;
    const x1 = B.x + B.w - pad;
    const y0 = B.y + 84 * u;
    const y1 = B.y + B.h - 58 * u;
    const X = (t: number) => x0 + ((t - t0) / (t1 - t0)) * (x1 - x0);
    const rowStep = (y1 - y0) / (n + 0.15);
    const hs = Math.min(rowStep * 1.1, (rowStep * 1.6) / vmax);
    const base = (i: number) => y0 + (1.1 + i) * rowStep;

    const p = span(sec, SWEEP_AT, SWEEP_LEN);
    const tp = t0 + (t1 - t0) * ease(p);
    const nowX = X(nowT);

    // The forecast side, and day lines with their weekday.
    g.fillStyle = alpha(water, 0.06);
    g.fillRect(nowX, y0 - 40 * u, x1 - nowX, y1 - y0 + 40 * u);
    const ticks = dayTicks(t0, t1, tz);
    const dayW = ((x1 - x0) * 86_400_000) / (t1 - t0);
    g.lineWidth = 1 * u;
    for (const tk of ticks) {
      const tx = x0 + tk.p * (x1 - x0);
      g.strokeStyle = alpha("#ffffff", 0.07);
      g.beginPath();
      g.moveTo(tx, y0 - 40 * u);
      g.lineTo(tx, y1);
      g.stroke();
      if (tx + dayW / 2 < x1)
        tag(h, tk.label, tx + dayW / 2, y1 + 30 * u, {
          size: 13,
          align: "center",
          a: 0.55,
        });
    }
    tag(h, "LAST 3 DAYS", x0, B.y + 38 * u, { size: 13, a: 0.5 });
    tag(h, "FORECAST", x1, B.y + 38 * u, { size: 13, align: "right", a: 0.5 });

    // Which crests get a marker (any that reach action stage, and the top one), and where their
    // labels go so that none lands on another.
    const marked = (i: number) =>
      catRank(waves[i].cat) >= 1 || waves[i] === top;
    type Lab = {
      x: number;
      al: CanvasTextAlign;
      vy: number;
      two: boolean;
      val: string;
      tt: string;
    };
    const labs = new Map<number, Lab>();
    {
      const placed: Box[] = [];
      // The "no forecast" notes are in place first; crest labels go around them.
      waves.forEach((w, i) => {
        if (w.seq[w.seq.length - 1].t < nowT + 2 * 3_600_000)
          placed.push({
            x: nowX + 8 * u,
            y: base(i) - 22 * u,
            w: 130 * u,
            h: 20 * u,
          });
      });
      const order = waves
        .map((_, i) => i)
        .filter(marked)
        .sort(
          (a, b) =>
            catRank(waves[b].cat) - catRank(waves[a].cat) ||
            waves[b].crest.v / waves[b].flood -
              waves[a].crest.v / waves[a].flood,
        );
      for (const i of order) {
        const w = waves[i];
        if (w.crest.t < t0 || w.crest.t > t1) continue;
        const cx = X(w.crest.t);
        const cy = base(i) - (w.crest.v / w.flood) * hs;
        const st = stamp(w.crest.t, tz);
        const val = `${r1(w.crest.v)} ${w.units.toUpperCase()}`;
        const tt = `${w.past ? "CRESTED " : catRank(w.cat) >= 1 ? "CREST " : "HIGH "}${st.day} ${st.time}`;
        g.save();
        g.font = `800 ${(h.portrait ? 25 : 23) * u}px ${h.font.display}`;
        const wv = g.measureText(val).width;
        g.font = `700 ${13 * u}px ${h.font.mono}`;
        g.letterSpacing = `${1.6 * u}px`;
        const wt = g.measureText(tt).width;
        g.restore();
        let done = false;
        for (const two of [true, false]) {
          for (const al of ["center", "right", "left"] as CanvasTextAlign[]) {
            const bw = two ? Math.max(wv, wt) : wv;
            const lx =
              al === "center" ? cx : al === "right" ? cx + 6 * u : cx - 6 * u;
            const bx =
              al === "center" ? lx - bw / 2 : al === "right" ? lx - bw : lx;
            const vy = cy - (two ? 24 : 12) * u;
            const box = {
              x: bx - 4 * u,
              y: vy - 26 * u,
              w: bw + 8 * u,
              h: (two ? 46 : 32) * u,
            };
            const hit = placed.some(
              (q) =>
                box.x < q.x + q.w &&
                box.x + box.w > q.x &&
                box.y < q.y + q.h &&
                box.y + box.h > q.y,
            );
            if (
              hit ||
              box.x < x0 - 12 * u ||
              box.x + box.w > x1 + 12 * u ||
              box.y < B.y + 50 * u
            )
              continue;
            placed.push(box);
            labs.set(i, { x: lx, al, vy, two, val, tt });
            done = true;
            break;
          }
          if (done) break;
        }
      }
    }

    // The waves, the earliest crest at the back.
    waves.forEach((w, i) => {
      const by = base(i);
      const ra = into(sec, 0.3 + i * 0.1, 0.6);
      const col = waveColor(w);
      const floodY = by - hs;
      const pts: [number, number][] = [];
      const vals = grid[i];
      const reach = p >= 1 ? N : Math.floor(ease(p) * N);
      for (let k = 0; k <= reach; k++) {
        const v = vals[k];
        if (v != null)
          pts.push([X(t0 + ((t1 - t0) * k) / N), by - (v / w.flood) * hs * ra]);
      }
      const vt = sampleAt(w.seq, Math.min(tp, t1));
      if (vt != null && p < 1) pts.push([X(tp), by - (vt / w.flood) * hs * ra]);

      g.save();
      // The label block at the left.
      g.globalAlpha = intro * ra;
      g.textAlign = "left";
      g.textBaseline = "alphabetic";
      g.font = `800 ${(h.portrait ? 22 : 24) * u}px ${h.font.display}`;
      g.fillStyle = h.ink;
      g.fillText(w.river, B.x + pad, by - 50 * u, lg - 14 * u);
      g.font = `500 ${15 * u}px ${h.font.body}`;
      g.fillStyle = alpha(h.ink, 0.7);
      g.fillText(w.name, B.x + pad, by - 28 * u, lg - 14 * u);
      const prev = sampleAt(w.seq, nowT - 86_400_000);
      const dv = prev == null ? 0 : w.now - prev;
      const trend =
        Math.abs(dv) < 0.1 ? "STEADY" : dv > 0 ? "RISING" : "FALLING";
      tag(
        h,
        `${r1(w.now)} ${w.units.toUpperCase()} · ${trend}`,
        B.x + pad,
        by - 6 * u,
        { size: 12, color: lift(col, 0.55) },
      );
      g.restore();

      // The flood stage line.
      g.save();
      g.globalAlpha = intro * ra * 0.5;
      g.setLineDash([8 * u, 8 * u]);
      g.lineWidth = 1.4 * u;
      g.strokeStyle = cc("minor");
      g.beginPath();
      g.moveTo(x0, floodY);
      g.lineTo(x1, floodY);
      g.stroke();
      g.restore();
      if (i === 0)
        tag(h, "FLOOD STAGE", x1, floodY - 8 * u, {
          size: 12,
          align: "right",
          color: alpha(cc("minor"), 0.8),
        });
      // The baseline.
      g.fillStyle = alpha("#ffffff", 0.08 * ra);
      g.fillRect(x0, by, x1 - x0, 1.2 * u);

      if (pts.length > 1) {
        const area = () => {
          g.beginPath();
          g.moveTo(pts[0][0], by);
          for (const [px, py] of pts) g.lineTo(px, py);
          g.lineTo(pts[pts.length - 1][0], by);
          g.closePath();
        };
        const fillTop = by - hs * Math.max(1.05, w.crest.v / w.flood);
        const fg = g.createLinearGradient(0, fillTop, 0, by);
        fg.addColorStop(0, alpha(col, 0.88));
        fg.addColorStop(1, alpha(mix(col, "#02060c", 0.75), 0.55));
        // Observed part solid; forecast part fainter.
        for (const side of [0, 1]) {
          g.save();
          g.beginPath();
          if (side === 0)
            g.rect(x0 - 2, y0 - 120 * u, nowX - x0 + 2, y1 - y0 + 200 * u);
          else g.rect(nowX, y0 - 120 * u, x1 - nowX + 2, y1 - y0 + 200 * u);
          g.clip();
          g.globalAlpha = (side === 0 ? 1 : 0.62) * intro;
          g.fillStyle = fg;
          area();
          g.fill();
          if (w.crest.v >= w.flood) {
            // Above flood stage, in the color of how bad it gets.
            g.save();
            g.beginPath();
            g.rect(x0 - 2, by - 400 * u, x1 - x0 + 4, floodY - (by - 400 * u));
            g.clip();
            g.fillStyle = alpha(
              cc(catRank(w.cat) >= 2 ? w.cat : "minor"),
              0.92,
            );
            area();
            g.fill();
            g.restore();
          }
          // The line itself, dashed for the forecast, with a bright bit sliding along it.
          g.lineJoin = "round";
          g.lineWidth = 3 * u;
          const sh =
            p >= 1
              ? ((sec - (SWEEP_AT + SWEEP_LEN)) * 0.3 + i * 0.12) % 1.4
              : -1;
          const lgd = g.createLinearGradient(x0, 0, x1, 0);
          const lc = lift(col, 0.55);
          if (sh >= 0) {
            const c = (v: number) => Math.min(1, Math.max(0, v));
            lgd.addColorStop(0, lc);
            lgd.addColorStop(c(sh - 0.2 - 0.12), lc);
            lgd.addColorStop(c(sh - 0.2), "#ffffff");
            lgd.addColorStop(c(sh - 0.2 + 0.12), lc);
            lgd.addColorStop(1, lc);
          } else {
            lgd.addColorStop(0, lc);
            lgd.addColorStop(1, lc);
          }
          g.strokeStyle = lgd;
          g.shadowColor = col;
          g.shadowBlur = 10 * u;
          if (side === 1) g.setLineDash([10 * u, 7 * u]);
          g.beginPath();
          pts.forEach(([px, py], k) =>
            k ? g.lineTo(px, py) : g.moveTo(px, py),
          );
          g.stroke();
          g.restore();
        }
      }

      // The crest marker, popping as the bright edge passes it.
      const pop = Math.min(
        1,
        Math.max(0, (tp - w.crest.t) / ((t1 - t0) * 0.05)),
      );
      if (pop > 0 && marked(i) && w.crest.t >= t0 && w.crest.t <= t1) {
        const cx = X(w.crest.t);
        const cy = by - (w.crest.v / w.flood) * hs;
        const ep = ease(pop);
        const hot = catRank(w.cat) >= 1;
        g.save();
        g.globalAlpha = intro * ep;
        const pulse = (sec * 0.9 + i * 0.27) % 1;
        if (hot) {
          g.strokeStyle = alpha(waveColor(w), 0.7 * (1 - pulse));
          g.lineWidth = 2.4 * u;
          g.beginPath();
          g.arc(cx, cy, (8 + 26 * pulse) * u, 0, Math.PI * 2);
          g.stroke();
        }
        g.fillStyle = "#ffffff";
        g.shadowColor = waveColor(w);
        g.shadowBlur = 18 * u;
        g.beginPath();
        g.arc(cx, cy, 6.5 * u * ep, 0, Math.PI * 2);
        g.fill();
        g.shadowBlur = 0;
        const lab = labs.get(i);
        if (lab) {
          g.textAlign = lab.al;
          g.textBaseline = "alphabetic";
          g.lineJoin = "round";
          g.font = `800 ${(h.portrait ? 25 : 23) * u}px ${h.font.display}`;
          g.lineWidth = 6 * u;
          g.strokeStyle = "rgba(2,6,12,0.92)";
          g.strokeText(lab.val, lab.x, lab.vy);
          g.fillStyle = hot ? lift(waveColor(w), 0.7) : alpha(h.ink, 0.9);
          g.fillText(lab.val, lab.x, lab.vy);
          if (lab.two) {
            g.font = `700 ${13 * u}px ${h.font.mono}`;
            g.letterSpacing = `${1.6 * u}px`;
            g.strokeText(lab.tt, lab.x, lab.vy + 16 * u);
            g.fillStyle = alpha(h.ink, 0.9);
            g.fillText(lab.tt, lab.x, lab.vy + 16 * u);
            g.letterSpacing = "0px";
          }
        }
        g.restore();
      }
      // A gauge with no forecast ends at now.
      if (w.seq[w.seq.length - 1].t < nowT + 2 * 3_600_000) {
        g.save();
        g.globalAlpha = intro * ra * 0.7;
        g.font = `700 ${11 * u}px ${h.font.mono}`;
        g.letterSpacing = `${1.6 * u}px`;
        g.textAlign = "left";
        g.textBaseline = "alphabetic";
        g.lineJoin = "round";
        g.lineWidth = 6 * u;
        g.strokeStyle = "#071c2e";
        g.strokeText("NO FORECAST", nowX + 12 * u, by - 8 * u);
        g.fillStyle = alpha(h.ink, 0.6);
        g.fillText("NO FORECAST", nowX + 12 * u, by - 8 * u);
        g.restore();
      }
      g.restore();
    });

    // Now.
    g.save();
    g.globalAlpha = intro;
    g.setLineDash([6 * u, 6 * u]);
    g.lineWidth = 1.6 * u;
    g.strokeStyle = alpha("#ffffff", 0.55);
    g.beginPath();
    g.moveTo(nowX, y0 - 44 * u);
    g.lineTo(nowX, y1 + 6 * u);
    g.stroke();
    g.restore();
    tag(h, "NOW", nowX, y0 - 52 * u, { size: 14, align: "center", a: 0.95 });

    // The bright edge sweeping through time.
    if (p > 0 && p < 1) {
      const px = X(tp);
      const eg = g.createLinearGradient(px - 90 * u, 0, px, 0);
      eg.addColorStop(0, alpha(water, 0));
      eg.addColorStop(1, alpha(water, 0.22));
      g.fillStyle = eg;
      g.fillRect(px - 90 * u, y0 - 40 * u, 90 * u, y1 - y0 + 40 * u);
      g.strokeStyle = alpha("#ffffff", 0.75);
      g.lineWidth = 2 * u;
      g.beginPath();
      g.moveTo(px, y0 - 40 * u);
      g.lineTo(px, y1);
      g.stroke();
    }
    g.restore();
    // The panel's rim.
    rr(g, B.x, B.y, B.w, B.h, 26 * u);
    g.lineWidth = 2.2 * u;
    g.strokeStyle = alpha(accent, 0.7);
    g.shadowColor = accent;
    g.shadowBlur = 18 * u;
    g.stroke();
    g.restore();

    // ----- the card
    const c = L.card;
    const a0 = into(sec, 1.0, 0.7);
    g.save();
    g.globalAlpha = a0;
    g.translate(0, (1 - a0) * 14 * u);
    g.textBaseline = "alphabetic";
    g.textAlign = "left";
    g.font = `800 ${(h.portrait ? 54 : 44) * u}px ${h.font.display}`;
    g.fillStyle = accent;
    g.shadowColor = accent;
    g.shadowBlur = 20 * u;
    g.fillText(
      VERDICT[verdict.cat] ?? "",
      c.x,
      c.y + (h.portrait ? 48 : 40) * u,
      c.w,
    );
    g.shadowBlur = 0;
    g.font = `500 ${(h.portrait ? 26 : 22) * u}px ${h.font.body}`;
    g.fillStyle = alpha(h.ink, 0.86);
    g.fillText(
      verdict.flooding
        ? `${verdict.flooding} of ${n} gauge${n === 1 ? "" : "s"} reach flood stage`
        : `All ${n} gauge${n === 1 ? "" : "s"} stay below flood stage`,
      c.x,
      c.y + (h.portrait ? 90 : 76) * u,
      c.w,
    );
    g.restore();

    // The highest crest.
    {
      const a = into(sec, 4.2, 0.7);
      const hy0 = c.y + (h.portrait ? 128 : 112) * u;
      const hh = (h.portrait ? 170 : 150) * u;
      g.save();
      g.globalAlpha = a;
      plate(h, c.x, hy0, c.w, hh, { panel, edge: accent, a: 0.9, glow: true });
      tag(
        h,
        verdict.cat === "normal" ? "CLOSEST TO FLOOD" : "HIGHEST CREST",
        c.x + 24 * u,
        hy0 + 34 * u,
        { size: 14, a: 0.7 },
      );
      const val = top.crest.v * into(sec, 4.3, 1.4);
      g.textAlign = "left";
      g.font = `800 ${(h.portrait ? 78 : 66) * u}px ${h.font.display}`;
      g.fillStyle = h.ink;
      const vs = r1(val);
      g.fillText(vs, c.x + 24 * u, hy0 + hh - 34 * u);
      const vw = g.measureText(vs).width;
      g.font = `700 ${22 * u}px ${h.font.mono}`;
      g.fillStyle = alpha(h.ink, 0.7);
      g.fillText(
        top.units.toUpperCase(),
        c.x + 24 * u + vw + 10 * u,
        hy0 + hh - 36 * u,
      );
      const st = stamp(top.crest.t, tz);
      const diff = top.crest.v - top.flood;
      g.textAlign = "right";
      g.font = `600 ${(h.portrait ? 24 : 20) * u}px ${h.font.body}`;
      g.fillStyle = alpha(h.ink, 0.92);
      g.fillText(`${top.river}`, c.x + c.w - 24 * u, hy0 + 58 * u, c.w * 0.5);
      g.font = `500 ${(h.portrait ? 21 : 18) * u}px ${h.font.body}`;
      g.fillStyle = alpha(h.ink, 0.75);
      g.fillText(
        `${top.past ? "crested" : "crest"} ${st.day} ${st.time}`,
        c.x + c.w - 24 * u,
        hy0 + 88 * u,
        c.w * 0.5,
      );
      g.fillStyle = lift(waveColor(top), 0.6);
      g.fillText(
        `${r1(Math.abs(diff))} ${top.units} ${diff >= 0 ? "above" : "below"} flood stage`,
        c.x + c.w - 24 * u,
        hy0 + 118 * u,
        c.w * 0.5,
      );
      g.restore();
    }

    // When each crest arrives.
    {
      const y = c.y + (h.portrait ? 128 + 170 + 50 : 112 + 150 + 46) * u;
      const room = c.y + c.h - y;
      const rowH = Math.min((h.portrait ? 44 : 40) * u, room / n);
      tag(
        h,
        verdict.cat === "normal" ? "HIGHEST READINGS" : "CREST ARRIVALS",
        c.x,
        y - 14 * u,
        { size: 13, a: 0.55 },
      );
      if (rowH > 24 * u)
        waves.forEach((w, i) => {
          const ra = into(sec, 5.2 + i * 0.4, 0.7);
          const ry = y + rowH * (i + 0.7);
          const col = waveColor(w);
          g.save();
          g.globalAlpha = ra;
          g.translate((1 - ra) * 16 * u, 0);
          g.fillStyle = col;
          g.shadowColor = col;
          g.shadowBlur = 10 * u;
          g.beginPath();
          g.arc(c.x + 8 * u, ry - 8 * u, 6 * u, 0, Math.PI * 2);
          g.fill();
          g.shadowBlur = 0;
          const st = stamp(w.crest.t, tz);
          tag(h, `${st.day} ${st.time}`.toUpperCase(), c.x + 28 * u, ry, {
            size: 14,
            color: h.ink,
          });
          g.textAlign = "left";
          g.font = `500 ${(h.portrait ? 23 : 20) * u}px ${h.font.body}`;
          g.fillStyle = alpha(h.ink, 0.85);
          g.fillText(w.river, c.x + 190 * u, ry, c.w - 190 * u - 120 * u);
          g.textAlign = "right";
          g.font = `800 ${(h.portrait ? 26 : 22) * u}px ${h.font.display}`;
          g.fillStyle = h.ink;
          g.fillText(
            `${r1(w.crest.v)} ${w.units.toUpperCase()}`,
            c.x + c.w,
            ry,
          );
          g.restore();
        });
    }
  };

  return <Hud draw={draw} />;
}
