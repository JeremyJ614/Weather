"use client";

import { useEffect, useMemo } from "react";
import { tvc } from "@/lib/tv/colors";
import { STATE_NAMES } from "@/lib/geo/stateNames";
import { useColors, useScene } from "../core";
import { Empty, useDone } from "./PlaceKit";
import { Hud, alpha, rr, type HudCtx } from "./video/clip";
import {
  countUp,
  span,
  stage,
  stageBox,
  useLand,
  inFrame,
  type Box,
  type Frame,
} from "./video/kit";
import {
  MONTHS,
  bucketOf,
  labelOf,
  seasonClock,
  seasonYear,
  sourceKick,
  useSeason,
  type Trk,
} from "./video/season";
import { drawTracks, planTracks } from "./video/tracks";
import { glass, riseText, smooth, sparks, sweep } from "./video/wow";

/**
 * Season Wrapped II (W12E, owner 2026-12-21: a second design, slower and cooler with the
 * information, with a speed option). A cinematic cut: the year rises out of the dark, the
 * season sweeps onto the map with a running count and a month ring, then the camera flies into
 * each story (the busiest day, the strongest tornado, the busiest state, the longest track) with
 * a chapter card and its own chart (strengths, the top states, the months), and a finale mosaic
 * lays every number out together.
 */
const INTRO = 3.2;
const SWEEP = 5;
const CH = 3.8;
const FINALE = 5.2;

type Chapter = {
  key: string;
  value: string;
  n?: number;
  label: string;
  sub: string;
  color: string;
  /** Tracks this chapter is about (the camera flies to them). */
  hot?: (t: Trk) => boolean;
  mark?: Trk;
  viz?: "ef" | "states" | "months";
};

export const wrapped2Length = (chapters: number) =>
  INTRO + SWEEP + chapters * CH + FINALE;

export default function SeasonWrapped2() {
  const ctx = useScene();
  const colors = useColors();
  const sp = Math.max(0.5, Number(ctx.opt.speed ?? 1) || 1);
  const year = useMemo(
    () => seasonYear(String(ctx.opt.year ?? "auto")),
    [ctx.opt.year],
  );
  const { land, failed: noLand } = useLand();
  const { season, failed } = useSeason(year);
  const clock = useMemo(() => (season ? seasonClock(season) : null), [season]);
  useDone((!!land && !!season) || failed || noLand);
  const plan = useMemo(
    () =>
      season && land && clock
        ? planTracks(season, land, clock, INTRO, SWEEP)
        : null,
    [season, land, clock],
  );

  useEffect(() => {
    if (!season) return;
    ctx.title({
      kick: sourceKick(season, "Season wrapped"),
      title: `${year} Tornado|Season Wrapped`,
      sub: `${season.total.toLocaleString("en-US")} tornadoes, the year's stories`,
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [season, year]);

  const accent = tvc(colors, "tv:vid:edge");
  const total = tvc(colors, "tv:vid:total");
  const bc = (b: number) => tvc(colors, `tv:vs:ef${b}`);

  const chapters = useMemo<Chapter[]>(() => {
    if (!season) return [];
    const nice = (day: number) => {
      const t = labelOf(year, day);
      return t.charAt(0) + t.slice(1).toLowerCase();
    };
    const lead = season.states[0];
    const st = season.strongest;
    const lo = season.longest;
    const peakM = season.monthly.indexOf(Math.max(...season.monthly));
    const out: Chapter[] = [
      {
        key: "total",
        value: season.total.toLocaleString("en-US"),
        n: season.total,
        label: "TORNADOES",
        sub: `${season.strong} were EF3 or stronger`,
        color: accent,
        viz: "ef",
      },
      {
        key: "busiest",
        value: String(season.busiest.n),
        n: season.busiest.n,
        label: `BUSIEST DAY · ${labelOf(year, season.busiest.day)}`,
        sub: "tornadoes touched down in a single day",
        color: total,
        hot: (t) => t.day === season.busiest.day,
      },
    ];
    if (st)
      out.push({
        key: "strongest",
        value: `EF${st.lvl}`,
        label: "STRONGEST TORNADO",
        sub: `${STATE_NAMES[st.st] ?? st.st}, ${nice(st.day)} · ${st.miles.toFixed(1)} miles${st.deaths ? ` · ${st.deaths} lives lost` : ""}`,
        color: bc(bucketOf(st.lvl)),
        hot: (t) => t === st,
        mark: st,
      });
    if (lead)
      out.push({
        key: "state",
        value: String(lead.total),
        n: lead.total,
        label: `${(STATE_NAMES[lead.st] ?? lead.st).toUpperCase()} ${season.src === "spc" ? "LED" : "LEADS"} THE NATION`,
        sub: `${Math.round((lead.total / season.total) * 100)} percent of the year's tornadoes`,
        color: accent,
        hot: (t) => t.st === lead.st,
        viz: "states",
      });
    if (lo)
      out.push({
        key: "longest",
        value: String(Math.round(lo.miles)),
        n: Math.round(lo.miles),
        label: "MILES · LONGEST TRACK",
        sub: `${STATE_NAMES[lo.st] ?? lo.st}, ${nice(lo.day)} · EF${lo.lvl}`,
        color: bc(2),
        hot: (t) => t === lo,
        mark: lo,
      });
    if (season.deaths > 0)
      out.push({
        key: "toll",
        value: String(season.deaths),
        n: season.deaths,
        label: "LIVES LOST",
        sub: `${season.hurt.toLocaleString("en-US")} people hurt`,
        color: bc(3),
        hot: (t) => t.deaths > 0,
        mark: season.deadliest ?? undefined,
      });
    out.push({
      key: "months",
      value: MONTHS[peakM],
      label: "THE PEAK MONTH",
      sub: `${season.monthly[peakM]} tornadoes, the busiest stretch of the year`,
      color: total,
      viz: "months",
    });
    return out;
    // Colors read through bc/accent/total change with `colors`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [season, year, colors]);

  if (!land || !season || !clock || !plan)
    return failed || noLand ? (
      <Empty
        title="Tornado history is unavailable"
        text="The tornado record could not be read just now."
      />
    ) : null;
  if (season.total === 0)
    return (
      <Empty title="A quiet season" text="No tornadoes are on record for it." />
    );

  const BASE = wrapped2Length(chapters.length);
  const [lx0, ly0, lx1, ly1] = land.box;
  // Where each chapter's camera goes: the box around its tracks (at least a fifth of the land).
  const focus = chapters.map((c) => {
    if (!c.hot) return null;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const t of season.tracks)
      if (c.hot(t)) {
        x0 = Math.min(x0, t.x);
        y0 = Math.min(y0, t.y);
        x1 = Math.max(x1, t.x);
        y1 = Math.max(y1, t.y);
      }
    if (!Number.isFinite(x0)) return null;
    const minW = (lx1 - lx0) * 0.22;
    const minH = (ly1 - ly0) * 0.22;
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const w = Math.max(minW, (x1 - x0) * 1.3);
    const h = Math.max(minH, (y1 - y0) * 1.3);
    return [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2] as [
      number,
      number,
      number,
      number,
    ];
  });

  const layout = (h: HudCtx) => {
    const s = stageBox(h);
    const { u } = h;
    if (h.portrait) {
      const mh = s.h * 0.5;
      return {
        map: { x: s.x, y: s.y, w: s.w, h: mh } as Box,
        card: {
          x: s.x,
          y: s.y + mh + 30 * u,
          w: s.w,
          h: s.h - mh - 30 * u,
        } as Box,
      };
    }
    const mw = s.w * 0.6;
    return {
      map: { x: s.x, y: s.y, w: mw, h: s.h } as Box,
      card: {
        x: s.x + mw + 40 * u,
        y: s.y,
        w: s.w - mw - 40 * u,
        h: s.h,
      } as Box,
    };
  };
  const fit = (box: Box, a: [number, number, number, number]): Frame => {
    const aw = a[2] - a[0];
    const ah = a[3] - a[1];
    const k = Math.min(box.w / aw, box.h / ah);
    return {
      k,
      x: box.x + (box.w - aw * k) / 2 - a[0] * k,
      y: box.y + (box.h - ah * k) / 2 - a[1] * k,
    };
  };

  const draw = (h0: HudCtx) => {
    const t = Math.min(BASE, (h0.sec / sp) % (BASE + 1.5));
    const h: HudCtx = { ...h0, sec: t };
    const { g, u } = h;
    const L = layout(h);
    const chI = Math.floor((t - INTRO - SWEEP) / CH);
    const inCh = chI >= 0 && chI < chapters.length;
    const c = inCh ? chapters[chI] : null;
    const ct = inCh ? t - INTRO - SWEEP - chI * CH : 0;
    const finale = t >= INTRO + SWEEP + chapters.length * CH;
    stage(h, c ? c.color : accent);

    // The camera: the whole land, flying to a chapter's box and back between chapters.
    const whole = fit(L.map, land.box);
    let fr = whole;
    if (inCh && focus[chI]) {
      const z = fit(L.map, focus[chI]!);
      const k = smooth(ct / 1.1) * (1 - smooth((ct - CH + 0.9) / 0.9));
      const kk = whole.k * Math.pow(z.k / whole.k, k);
      const cx0 = (L.map.x + L.map.w / 2 - whole.x) / whole.k;
      const cy0 = (L.map.y + L.map.h / 2 - whole.y) / whole.k;
      const cx1 = (focus[chI]![0] + focus[chI]![2]) / 2;
      const cy1 = (focus[chI]![1] + focus[chI]![3]) / 2;
      const cx = cx0 + (cx1 - cx0) * k;
      const cy = cy0 + (cy1 - cy0) * k;
      fr = {
        k: kk,
        x: L.map.x + L.map.w / 2 - cx * kk,
        y: L.map.y + L.map.h / 2 - cy * kk,
      };
    }
    const showMap = smooth((t - 1.6) / 1.2);
    g.save();
    rr(g, L.map.x, L.map.y, L.map.w, L.map.h, 24 * u);
    g.clip();
    g.globalAlpha = showMap;
    inFrame(g, fr, () => {
      g.fillStyle = "rgba(120,150,200,0.09)";
      g.fill(land.path);
      g.lineJoin = "round";
      g.lineWidth = (1.2 * u) / fr.k;
      g.strokeStyle = "rgba(190,215,255,0.32)";
      g.stroke(land.path);
    });
    const day =
      t < INTRO + SWEEP ? clock.dayAt(span(t, INTRO, SWEEP)) : season.days;
    const lit = c?.hot;
    drawTracks(h, fr, plan, {
      day,
      color: bc,
      flash: t < INTRO + SWEEP + 0.4,
      dim: lit ? (x) => !lit(x) : undefined,
      dimA: 0.08,
      hot: lit,
    });
    if (c?.mark) {
      const x = fr.x + c.mark.x * fr.k;
      const y = fr.y + c.mark.y * fr.k;
      for (let i = 0; i < 3; i++) {
        const a = (((ct * 0.7 + i / 3) % 1) + 1) % 1;
        g.beginPath();
        g.arc(x, y, (16 + a * 70) * u, 0, Math.PI * 2);
        g.lineWidth = 3 * u * (1 - a) + 0.6 * u;
        g.strokeStyle = alpha(c.color, 1 - a);
        g.stroke();
      }
      sparks(h, x, y, ct - 1, {
        seed: chI * 7 + 3,
        color: c.color,
        n: 30,
        reach: 140,
      });
    }
    g.restore();
    // The map's frame.
    g.save();
    g.globalAlpha = showMap * 0.8;
    rr(g, L.map.x, L.map.y, L.map.w, L.map.h, 24 * u);
    g.strokeStyle = alpha(c ? c.color : accent, 0.35);
    g.lineWidth = 1.5 * u;
    g.stroke();
    g.restore();

    // The opening: the year rising out of the dark.
    if (t < INTRO + 0.6) {
      const a = 1 - smooth((t - INTRO + 0.2) / 0.8);
      g.save();
      g.globalAlpha = a;
      const cx = h.w / 2;
      const cy = h.h * 0.52;
      riseText(h, String(year), cx, cy, Math.min(1, t / 1.6), {
        size: h.portrait ? 300 : 260,
        color: "#ffffff",
        align: "center",
        glow: accent,
      });
      sweep(h, cx - 500 * u, cy - 240 * u, 1000 * u, 280 * u, (t - 1.2) / 1.2, {
        color: accent,
        a: 0.3,
      });
      g.font = `700 ${22 * u}px ${h.font.mono}`;
      g.letterSpacing = `${6 * u}px`;
      g.textAlign = "center";
      g.fillStyle = alpha("#ffffff", smooth((t - 1) / 0.8) * 0.9);
      g.fillText("THE TORNADO SEASON, WRAPPED", cx, cy + 70 * u);
      g.restore();
    }

    const K = L.card;
    // The sweep: a running count, the date and a ring of months.
    if (t >= INTRO - 0.4 && t < INTRO + SWEEP + 0.6) {
      const a =
        smooth((t - INTRO + 0.4) / 0.6) *
        (1 - smooth((t - INTRO - SWEEP) / 0.6));
      const n = Math.round(
        season.cumAll[Math.min(season.cumAll.length - 1, Math.floor(day))] ?? 0,
      );
      g.save();
      g.globalAlpha = a;
      const r = Math.min(K.w, K.h) * (h.portrait ? 0.36 : 0.34);
      const cx = K.x + K.w / 2;
      const cy = K.y + (h.portrait ? K.h * 0.45 : K.h * 0.42);
      const m = Math.floor(
        new Date(
          Date.UTC(year, 0, 1) + Math.min(364, day) * 86_400_000,
        ).getUTCMonth(),
      );
      for (let i = 0; i < 12; i++) {
        const a0 = -Math.PI / 2 + (i / 12) * Math.PI * 2 + 0.03;
        const a1 = a0 + (Math.PI * 2) / 12 - 0.06;
        g.beginPath();
        g.arc(cx, cy, r, a0, a1);
        g.lineWidth = 14 * u;
        g.lineCap = "round";
        const done = i < m || (i === m && day >= season.days - 1);
        g.strokeStyle =
          i === m
            ? accent
            : done
              ? alpha(accent, 0.55)
              : alpha("#ffffff", 0.08);
        if (i === m) {
          g.shadowColor = accent;
          g.shadowBlur = 18 * u;
        }
        g.stroke();
        g.shadowBlur = 0;
        const am = (a0 + a1) / 2;
        g.font = `700 ${13 * u}px ${h.font.mono}`;
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillStyle = alpha("#ffffff", i === m ? 1 : 0.5);
        g.fillText(
          MONTHS[i],
          cx + Math.cos(am) * (r + 34 * u),
          cy + Math.sin(am) * (r + 34 * u),
        );
      }
      g.textBaseline = "alphabetic";
      g.font = `800 ${(h.portrait ? 120 : 110) * u}px ${h.font.display}`;
      g.fillStyle = "#ffffff";
      g.shadowColor = accent;
      g.shadowBlur = 24 * u;
      g.fillText(n.toLocaleString("en-US"), cx, cy + 30 * u);
      g.shadowBlur = 0;
      g.font = `700 ${16 * u}px ${h.font.mono}`;
      g.letterSpacing = `${3 * u}px`;
      g.fillStyle = alpha("#ffffff", 0.8);
      g.fillText(
        `TORNADOES · ${labelOf(year, Math.min(season.days - 1, Math.floor(day)))}`,
        cx,
        cy + 70 * u,
      );
      g.restore();
    }

    // A chapter: its number, the big value, the label, the line and its chart.
    if (c) {
      const a = smooth(ct / 0.5) * (1 - smooth((ct - CH + 0.45) / 0.45));
      g.save();
      g.globalAlpha = a;
      g.translate((1 - smooth(ct / 0.5)) * 40 * u, 0);
      const ch = Math.min(K.h, h.portrait ? K.h : 640 * u);
      const cy = K.y + (K.h - ch) / 2;
      glass(h, K.x, cy, K.w, ch, { edge: c.color, glow: 26, r: 26, a: 0.86 });
      const px = K.x + 34 * u;
      g.textAlign = "left";
      g.font = `700 ${15 * u}px ${h.font.mono}`;
      g.letterSpacing = `${3 * u}px`;
      g.fillStyle = c.color;
      g.fillText(`CHAPTER ${chI + 1} OF ${chapters.length}`, px, cy + 46 * u);
      g.letterSpacing = "0px";
      const num =
        c.n != null
          ? countUp(c.n, ct, 0.2, 1.2).toLocaleString("en-US")
          : c.value;
      g.font = `800 ${(h.portrait ? 150 : 160) * u}px ${h.font.display}`;
      g.fillStyle = "#ffffff";
      g.shadowColor = c.color;
      g.shadowBlur = 30 * u;
      g.fillText(num, px - 4 * u, cy + (h.portrait ? 180 : 200) * u);
      g.shadowBlur = 0;
      g.font = `700 ${(h.portrait ? 20 : 19) * u}px ${h.font.mono}`;
      g.letterSpacing = `${2.4 * u}px`;
      g.fillStyle = c.color;
      g.fillText(c.label, px, cy + (h.portrait ? 222 : 248) * u);
      g.letterSpacing = "0px";
      g.font = `500 ${(h.portrait ? 26 : 24) * u}px ${h.font.body}`;
      g.fillStyle = alpha("#ffffff", 0.86);
      wrap(
        g,
        c.sub,
        px,
        cy + (h.portrait ? 264 : 292) * u,
        K.w - 68 * u,
        34 * u,
      );
      // The chart.
      const vy = cy + (h.portrait ? 330 : 380) * u;
      const vh = cy + ch - 40 * u - vy;
      const vw = K.w - 68 * u;
      if (c.viz && vh > 60 * u) {
        const rows: { label: string; v: number; color: string }[] =
          c.viz === "ef"
            ? [0, 1, 2, 3, 4].map((b) => ({
                label: b === 4 ? "EF4+" : `EF${b}`,
                v:
                  b === 4
                    ? season.byLvl[4] + (season.byLvl[5] ?? 0)
                    : season.byLvl[b],
                color: bc(b),
              }))
            : c.viz === "states"
              ? season.states.slice(0, 5).map((s2, i) => ({
                  label: s2.st,
                  v: s2.total,
                  color: i === 0 ? c.color : alpha("#ffffff", 0.7),
                }))
              : [];
        if (rows.length) {
          const top = Math.max(1, ...rows.map((r) => r.v));
          const rh = Math.min(48 * u, vh / rows.length);
          rows.forEach((r, i) => {
            const k = smooth((ct - 0.5 - i * 0.12) / 0.7);
            const y = vy + i * rh;
            g.font = `800 ${Math.min(24, (rh / u) * 0.55) * u}px ${h.font.display}`;
            g.fillStyle = "#ffffff";
            g.fillText(r.label, px, y + rh * 0.62);
            const bx = px + 80 * u;
            const bw = (vw - 160 * u) * (r.v / top) * k;
            rr(g, bx, y + rh * 0.25, Math.max(2 * u, bw), rh * 0.5, rh * 0.25);
            g.fillStyle = r.color;
            g.fill();
            g.textAlign = "right";
            g.fillText(String(Math.round(r.v * k)), px + vw, y + rh * 0.62);
            g.textAlign = "left";
          });
        }
        if (c.viz === "months") {
          const top = Math.max(1, ...season.monthly);
          const bw = vw / 12;
          season.monthly.forEach((v, i) => {
            const k = smooth((ct - 0.4 - i * 0.06) / 0.6);
            const hh = Math.max(3 * u, (v / top) * (vh - 30 * u) * k);
            const isPeak = MONTHS[i] === c.value;
            rr(
              g,
              px + i * bw + bw * 0.15,
              vy + vh - 30 * u - hh,
              bw * 0.7,
              hh,
              5 * u,
            );
            g.fillStyle = isPeak ? c.color : alpha("#ffffff", 0.35);
            g.fill();
            g.font = `700 ${11 * u}px ${h.font.mono}`;
            g.textAlign = "center";
            g.fillStyle = alpha("#ffffff", isPeak ? 1 : 0.6);
            g.fillText(MONTHS[i], px + (i + 0.5) * bw, vy + vh - 8 * u);
            g.textAlign = "left";
          });
        }
      }
      // Chapter progress.
      for (let i = 0; i < chapters.length; i++) {
        rr(g, px + i * 30 * u, cy + ch - 24 * u, 22 * u, 5 * u, 2.5 * u);
        g.fillStyle =
          i === chI ? c.color : alpha("#ffffff", i < chI ? 0.55 : 0.15);
        g.fill();
      }
      g.restore();
    }

    // The finale: every number together.
    if (finale) {
      const ft = t - (INTRO + SWEEP + chapters.length * CH);
      const e = smooth(ft / 0.8);
      g.save();
      g.fillStyle = `rgba(2,5,12,${0.6 * e})`;
      g.fillRect(0, 0, h.w, h.h);
      const s = stageBox(h);
      const cols = h.portrait ? 2 : 3;
      const tiles = chapters.slice(0, 6);
      const rows = Math.ceil(tiles.length / cols);
      const gap = 18 * u;
      const tw = (s.w - gap * (cols - 1)) / cols;
      const th = Math.min(200 * u, (s.h - 150 * u - gap * (rows - 1)) / rows);
      const y0 = s.y + 20 * u;
      tiles.forEach((q, i) => {
        const k = smooth((ft - 0.2 - i * 0.12) / 0.6);
        const x = s.x + (i % cols) * (tw + gap);
        const y = y0 + Math.floor(i / cols) * (th + gap) + (1 - k) * 24 * u;
        g.globalAlpha = k;
        glass(h, x, y, tw, th, { edge: q.color, r: 20, a: 0.88 });
        g.textAlign = "left";
        g.font = `800 ${Math.min(80, (th / u) * 0.45) * u}px ${h.font.display}`;
        g.fillStyle = "#ffffff";
        g.shadowColor = q.color;
        g.shadowBlur = 16 * u;
        g.fillText(q.value, x + 22 * u, y + th * 0.55);
        g.shadowBlur = 0;
        g.font = `700 ${13 * u}px ${h.font.mono}`;
        g.letterSpacing = `${1.6 * u}px`;
        g.fillStyle = q.color;
        const lbl = q.label.length > 30 ? `${q.label.slice(0, 29)}…` : q.label;
        g.fillText(lbl, x + 22 * u, y + th * 0.8);
        g.letterSpacing = "0px";
      });
      g.globalAlpha = smooth((ft - 1) / 0.8);
      const by = y0 + rows * (th + gap) + 40 * u;
      g.textAlign = "center";
      g.font = `800 ${46 * u}px ${h.font.display}`;
      g.fillStyle = "#ffffff";
      g.shadowColor = accent;
      g.shadowBlur = 20 * u;
      g.fillText(`${year}, WRAPPED`, h.w / 2, by);
      g.shadowBlur = 0;
      g.font = `700 ${16 * u}px ${h.font.mono}`;
      g.letterSpacing = `${3 * u}px`;
      g.fillStyle = alpha("#ffffff", 0.85);
      g.fillText(
        `WEATHER.SSWX.SPACE · ${season.src === "spc" ? "SPC TORNADO DATABASE" : "SPC PRELIMINARY REPORTS"}`,
        h.w / 2,
        by + 40 * u,
      );
      g.restore();
    }
  };

  return <Hud draw={draw} />;
}

function wrap(
  g: CanvasRenderingContext2D,
  txt: string,
  x: number,
  y: number,
  maxW: number,
  lineH: number,
) {
  const words = txt.split(" ");
  let line = "";
  let yy = y;
  for (const w of words) {
    const t = line ? `${line} ${w}` : w;
    if (g.measureText(t).width > maxW && line) {
      g.fillText(line, x, yy);
      line = w;
      yy += lineH;
    } else line = t;
  }
  if (line) g.fillText(line, x, yy);
}
