"use client";

import { useEffect, useMemo, useRef } from "react";
import { pick } from "@/lib/colors/pick";
import { analyze, pAtZ, type Analysis } from "@/lib/soundings/thermo";
import { SND_BANDS, SND_LINES } from "@/lib/soundings/style";
import {
  hodoTour,
  skewTour,
  stormMode,
  whatToExpect,
  type SkewStop,
} from "@/lib/soundings/explain";
import { draw3d } from "@/features/soundings/draw3d";
import {
  drawSkew,
  skewGridLayer,
  SKEW_BOX,
} from "@/features/soundings/canvasArt";
import { hodoGeom, skewPaths, skY } from "@/features/soundings/geom";
import { tvc } from "@/lib/tv/colors";
import { asPace, soundBeats } from "@/lib/tv/beats";
import { useColors, useScene } from "../core";
import { Hud, alpha, ease, rr, type HudCtx } from "./video/clip";
import { span, stage } from "./video/kit";
import {
  flash,
  glass,
  pop,
  riseText,
  smooth,
  sparks,
  sweep,
} from "./video/wow";
import { useRiskSounding } from "./useRiskSounding";

/**
 * "Today's Setup, Explained" (Jay's Social Corner, owner's request N2): the sounding at today's
 * highest risk (the same place, hour and data as "Sounding: Today's Highest Risk") taken apart
 * for someone who has never read one. The 3D sounding turns while the place and hour come in;
 * the three screens are introduced; the Skew-T lights up its fuel, cap, cloud base, freezing
 * level and moisture one at a time; the hodograph draws itself and its shear, spin and storm
 * motion are called out; the storm mode is named with the numbers behind it; and a closing card
 * types out what to expect. Every sentence comes from `lib/soundings/explain`, the same rules as
 * the 3D Soundings page, so the video never disagrees with it. All drawn on the clip's canvas.
 */

type R = { x: number; y: number; w: number; h: number };
type Shot = { d3: R; skew: R; hodo: R; a3: number; as: number; ah: number };

const RISK = ["Unlikely", "Low", "Possible", "High"];
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const mixR = (a: R, b: R, k: number): R => ({
  x: a.x + (b.x - a.x) * k,
  y: a.y + (b.y - a.y) * k,
  w: a.w + (b.w - a.w) * k,
  h: a.h + (b.h - a.h) * k,
});
const when = (iso: string) =>
  new Date(iso).toLocaleString("en-US", {
    weekday: "short",
    hour: "numeric",
    timeZoneName: "short",
  });

function wrap(g: CanvasRenderingContext2D, s: string, max: number) {
  const out: string[] = [];
  let line = "";
  for (const word of s.split(" ")) {
    const t = line ? `${line} ${word}` : word;
    if (g.measureText(t).width > max && line) {
      out.push(line);
      line = word;
    } else line = t;
  }
  if (line) out.push(line);
  return out;
}

/** Wrapped type, shown up to `k` (0 to 1) of its letters; returns the height it took. */
function para(
  h: HudCtx,
  s: string,
  x: number,
  y: number,
  max: number,
  o: {
    size: number;
    color: string;
    k?: number;
    face?: "body" | "display" | "mono";
    weight?: number;
    lh?: number;
  },
) {
  const { g, u } = h;
  g.save();
  g.font = `${o.weight ?? 500} ${o.size * u}px ${h.font[o.face ?? "body"]}`;
  g.textBaseline = "alphabetic";
  g.fillStyle = o.color;
  const lines = wrap(g, s, max);
  let left = Math.round((o.k ?? 1) * s.length);
  const lh = (o.lh ?? 1.32) * o.size * u;
  lines.forEach((l, i) => {
    if (left <= 0) return;
    g.fillText(l.slice(0, left), x, y + i * lh);
    left -= l.length + 1;
  });
  g.restore();
  return lines.length * lh;
}

function label(
  h: HudCtx,
  s: string,
  x: number,
  y: number,
  o: {
    size: number;
    color: string;
    face?: "body" | "display" | "mono";
    weight?: number;
    align?: CanvasTextAlign;
    track?: number;
  },
) {
  const { g, u } = h;
  g.save();
  g.font = `${o.weight ?? 800} ${o.size * u}px ${h.font[o.face ?? "display"]}`;
  g.textAlign = o.align ?? "left";
  if (o.track) g.letterSpacing = `${o.track * u}px`;
  g.fillStyle = o.color;
  g.fillText(s, x, y);
  const wd = g.measureText(s).width;
  g.restore();
  return wd;
}

/** The hodograph drawn `k` of the way along its line, in a size×size box. */
function hodoArt(
  h: HudCtx,
  x: number,
  y: number,
  size: number,
  a: Analysis,
  c: (k: string) => string,
  k: number,
  o: { spin: number; motion: number },
) {
  const { g } = h;
  const S = 300;
  const geo = hodoGeom(a, S);
  g.save();
  g.translate(x, y);
  g.scale(size / S, size / S);
  g.strokeStyle = "rgba(255,255,255,0.14)";
  g.lineWidth = 0.8;
  g.font = `600 8px ${h.font.mono}`;
  g.fillStyle = "rgba(255,255,255,0.45)";
  g.textAlign = "right";
  for (const r of geo.rings) {
    g.beginPath();
    g.arc(geo.C, geo.C, r * geo.k, 0, Math.PI * 2);
    g.stroke();
    g.fillText(
      String(r),
      geo.C - r * geo.k * 0.707 - 2,
      geo.C + r * geo.k * 0.707 + 9,
    );
  }
  g.beginPath();
  g.moveTo(geo.C, 6);
  g.lineTo(geo.C, S - 6);
  g.moveTo(6, geo.C);
  g.lineTo(S - 6, geo.C);
  g.stroke();
  if (!geo.enough) {
    g.restore();
    return geo;
  }
  if (geo.srh && o.spin > 0) {
    g.fillStyle = c("0-1");
    g.globalAlpha = 0.16 + 0.3 * o.spin;
    g.fill(new Path2D(geo.srh));
    g.globalAlpha = 1;
  }
  g.lineCap = "round";
  g.lineJoin = "round";
  const n = geo.bands.length;
  geo.bands.forEach((b, i) => {
    const bk = clamp01(k * n - i);
    if (!b.d || bk <= 0) return;
    g.strokeStyle = c(b.key);
    g.shadowColor = c(b.key);
    g.shadowBlur = 10;
    g.lineWidth = 3.2;
    // Drawn along: a dash as long as the line, slid in.
    g.setLineDash([900, 900]);
    g.lineDashOffset = 900 * (1 - bk);
    g.stroke(new Path2D(b.d));
  });
  g.setLineDash([]);
  g.shadowBlur = 0;
  if (k >= 1) {
    g.font = `700 9px ${h.font.mono}`;
    g.textAlign = "left";
    for (const p of geo.ticks) {
      g.fillStyle = "#0b0c14";
      g.strokeStyle = "#fff";
      g.lineWidth = 1;
      g.beginPath();
      g.arc(p.x, p.y, 3, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.fillStyle = "#fff";
      g.fillText(`${p.label} km`, p.x + 5, p.y - 4);
    }
  }
  if (geo.rm && o.motion > 0) {
    const st = c("storm");
    const e = ease(o.motion);
    const tx = geo.C + (geo.rm.x - geo.C) * e;
    const ty = geo.C + (geo.rm.y - geo.C) * e;
    g.strokeStyle = st;
    g.shadowColor = st;
    g.shadowBlur = 12;
    g.lineWidth = 2.4;
    g.beginPath();
    g.moveTo(geo.C, geo.C);
    g.lineTo(tx, ty);
    g.stroke();
    const ang = Math.atan2(ty - geo.C, tx - geo.C);
    g.fillStyle = st;
    g.beginPath();
    g.moveTo(tx + Math.cos(ang) * 8, ty + Math.sin(ang) * 8);
    g.lineTo(tx + Math.cos(ang + 2.5) * 8, ty + Math.sin(ang + 2.5) * 8);
    g.lineTo(tx + Math.cos(ang - 2.5) * 8, ty + Math.sin(ang - 2.5) * 8);
    g.closePath();
    g.fill();
  }
  g.restore();
  return geo;
}

export default function SoundingExplained() {
  const ctx = useScene();
  const colors = useColors();
  const balloon = ctx.opt.src === "raob";
  const B = useMemo(() => soundBeats(asPace(ctx.opt.speed)), [ctx.opt.speed]);
  const { where, hours, failed, i } = useRiskSounding({ ad: false, balloon });
  const hr = hours?.[Math.min(i, (hours?.length ?? 1) - 1)];
  const a = useMemo(() => (hr ? analyze(hr.levels) : null), [hr]);
  const parcel = a ? a.ml : null;
  const c = (k: string) =>
    pick(
      colors,
      `snd:${k}`,
      [...SND_LINES, ...SND_BANDS].find((x) => x.key === k)?.color ?? "#ffffff",
    );
  const story = useMemo(() => {
    if (!a || !parcel) return null;
    const d = skewPaths(a, parcel);
    const m = (k: string) => d.marks.find((x) => x[0] === k)?.[1] ?? null;
    const frzM = a.frzFt != null ? a.frzFt / 3.281 : null;
    return {
      d,
      stops: skewTour(a),
      hodo: hodoTour(a),
      mode: stormMode(a),
      expect: whatToExpect(a),
      lcl: m("LCL"),
      lfc: m("LFC"),
      frz: frzM != null && frzM > 0 ? skY(pAtZ(a.levels, frzM)) : null,
      dew0: (() => {
        const mm = /^M\s*([-\d.]+)[ ,]([-\d.]+)/.exec(d.dew);
        return mm ? ([+mm[1], +mm[2]] as [number, number]) : null;
      })(),
    };
  }, [a, parcel]);
  const grids = useRef(new Map<number, HTMLCanvasElement>());

  useEffect(() => {
    if (!where || !hr) return;
    ctx.title({
      kick: "3D Soundings",
      title: "Today's Setup|Explained",
      sub: `${where.label} · ${balloon ? "Weather balloon" : "HRRR"} · ${when(hr.valid)}`,
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [where, hr, balloon]);

  const draw = (h: HudCtx) => {
    const { g, w, h: H, u } = h;
    const edge = tvc(colors, "tv:vid:edge");
    const ink = h.ink;
    stage(h, c("cape"));
    if (failed || (hours && !a)) {
      label(h, "The sounding isn't answering right now", w / 2, H / 2, {
        size: 36,
        color: ink,
        face: "body",
        weight: 600,
        align: "center",
      });
      return;
    }
    if (!a || !parcel || !story || !hr || !where) return;
    const t = h.sec % (B.total + 1.2);
    const tall = H / w >= 1.15;
    const m = (tall ? 44 : 52) * u;
    const hd = document
      .querySelector("[data-tv-title]")
      ?.getBoundingClientRect();
    const box = g.canvas.getBoundingClientRect();
    const top = (hd && hd.height > 0 ? hd.bottom - box.top : 200 * u) + 70 * u;
    // The title block sits under this canvas: keep the backdrop off it.
    if (hd && hd.height > 0) {
      const hb = hd.bottom - box.top + 30 * u;
      g.save();
      g.globalCompositeOperation = "destination-out";
      const cl = g.createLinearGradient(0, 0, 0, hb + 40 * u);
      cl.addColorStop(0, "rgba(0,0,0,1)");
      cl.addColorStop(hb / (hb + 40 * u), "rgba(0,0,0,1)");
      cl.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = cl;
      g.fillRect(0, 0, w, hb + 40 * u);
      g.restore();
    }
    const avail = H - top - m;

    // The stage and the caption: stacked on tall frames, side by side on wide ones.
    const stg: R = tall
      ? { x: m, y: top, w: w - 2 * m, h: avail * 0.6 }
      : { x: m, y: top, w: (w - 2 * m) * 0.56, h: avail };
    const cap: R = tall
      ? {
          x: m,
          y: top + stg.h + 26 * u,
          w: w - 2 * m,
          h: avail - stg.h - 26 * u,
        }
      : {
          x: stg.x + stg.w + 30 * u,
          y: top,
          w: w - m - (stg.x + stg.w + 30 * u),
          h: avail,
        };
    const off = (r: R): R => ({ ...r, y: r.y + 80 * u });
    const hero: R = {
      x: 0,
      y: top - 40 * u,
      w,
      h: H - top - (tall ? 260 : 150) * u,
    };
    const grid: Shot = tall
      ? {
          d3: { x: m, y: top, w: w - 2 * m, h: avail * 0.46 },
          skew: {
            x: m,
            y: top + avail * 0.5,
            w: (w - 3 * m) / 2,
            h: avail * 0.4,
          },
          hodo: {
            x: m * 2 + (w - 3 * m) / 2,
            y: top + avail * 0.5,
            w: (w - 3 * m) / 2,
            h: avail * 0.4,
          },
          a3: 1,
          as: 1,
          ah: 1,
        }
      : {
          d3: { x: m, y: top, w: (w - 4 * m) * 0.36, h: avail * 0.82 },
          skew: {
            x: m * 2 + (w - 4 * m) * 0.36,
            y: top,
            w: (w - 4 * m) * 0.34,
            h: avail * 0.82,
          },
          hodo: {
            x: m * 3 + (w - 4 * m) * 0.7,
            y: top,
            w: (w - 4 * m) * 0.3,
            h: avail * 0.82,
          },
          a3: 1,
          as: 1,
          ah: 1,
        };
    const shots: Record<string, Shot> = {
      intro: {
        d3: hero,
        skew: off(grid.skew),
        hodo: off(grid.hodo),
        a3: 1,
        as: 0,
        ah: 0,
      },
      grid,
      skew: {
        d3: off(grid.d3),
        skew: stg,
        hodo: off(grid.hodo),
        a3: 0,
        as: 1,
        ah: 0,
      },
      hodo: {
        d3: off(grid.d3),
        skew: off(stg),
        hodo: stg,
        a3: 0,
        as: 0,
        ah: 1,
      },
      back: {
        d3: { x: 0, y: top - 60 * u, w, h: H - top },
        skew: off(stg),
        hodo: stg,
        a3: 0.32,
        as: 0,
        ah: 0,
      },
    };
    // Which shot, and the move into it.
    const order: [number, string][] = [
      [0, "intro"],
      [B.screens.at, "grid"],
      [B.skew.at, "skew"],
      [B.hodo.at, "hodo"],
      [B.mode.at, "back"],
    ];
    let si = 0;
    for (let j = 0; j < order.length; j++) if (t >= order[j][0]) si = j;
    const to = shots[order[si][1]];
    const from = shots[order[Math.max(0, si - 1)][1]];
    const mk = si === 0 ? 1 : smooth(span(t, order[si][0], 0.9));
    const S: Shot = {
      d3: mixR(from.d3, to.d3, mk),
      skew: mixR(from.skew, to.skew, mk),
      hodo: mixR(from.hodo, to.hodo, mk),
      a3: from.a3 + (to.a3 - from.a3) * mk,
      as: from.as + (to.as - from.as) * mk,
      ah: from.ah + (to.ah - from.ah) * mk,
    };

    // The 3D sounding, turning the whole time.
    if (S.a3 > 0.01) {
      g.save();
      g.globalAlpha = S.a3;
      g.translate(S.d3.x, S.d3.y);
      const zoom = 1 + 0.12 * Math.sin(t * 0.25);
      draw3d(
        g,
        S.d3.w,
        S.d3.h,
        { a, parcel, c },
        { yaw: -0.6 + t * 0.22, tilt: 0.42 - 0.08 * Math.sin(t * 0.3) },
        {
          fs: Math.max(1, (S.d3.w / 700) * 1.3),
          lw: Math.max(1, S.d3.w / 600),
          glow: true,
          zoom,
        },
      );
      g.restore();
    }

    // The Skew-T, at its own proportions in its box.
    const sk = (() => {
      const r = S.skew;
      const sc = Math.min(r.w / SKEW_BOX.w, r.h / SKEW_BOX.h);
      const x = r.x + (r.w - SKEW_BOX.w * sc) / 2;
      const y = r.y + (r.h - SKEW_BOX.h * sc) / 2;
      return {
        sc,
        x,
        y,
        P: (cx: number, cy: number) =>
          [x + (cx - SKEW_BOX.x) * sc, y + (cy - SKEW_BOX.y) * sc] as [
            number,
            number,
          ],
      };
    })();
    if (S.as > 0.01) {
      const key = Math.round(sk.sc * 4);
      let gl = grids.current.get(key);
      if (!gl) {
        gl = skewGridLayer((key / 4) * 2, {
          line: "rgba(255,255,255,0.13)",
          muted: "rgba(255,255,255,0.5)",
          font: h.font.mono,
        });
        grids.current.set(key, gl);
      }
      g.save();
      g.globalAlpha = S.as;
      glass(
        h,
        S.skew.x - 10 * u,
        S.skew.y - 10 * u,
        S.skew.w + 20 * u,
        S.skew.h + 20 * u,
        { edge: alpha(edge, 0.6), a: 0.5 },
      );
      drawSkew(g, sk.x, sk.y, sk.sc, gl, a, parcel, c, {
        line: "rgba(255,255,255,0.13)",
        muted: "rgba(255,255,255,0.5)",
        font: h.font.mono,
      });
      g.restore();
    }

    // The hodograph: drawn along during its tour, whole otherwise.
    const ho = (() => {
      const r = S.hodo;
      const size = Math.min(r.w, r.h);
      return { size, x: r.x + (r.w - size) / 2, y: r.y + (r.h - size) / 2 };
    })();
    const inHodo = t >= B.hodo.at && t < B.hodo.at + B.hodo.len;
    const drawK = inHodo
      ? clamp01(span(t, B.hodo.at + 0.5, 1.4))
      : t < B.hodo.at
        ? 1
        : 1;
    const spinK = inHodo ? smooth(span(t, B.hodo.at + 2.2, 0.6)) : 0;
    const motK = inHodo
      ? clamp01(span(t, B.hodo.at + 3.6, 0.8))
      : t >= B.hodo.at
        ? 1
        : 0;
    let geo: ReturnType<typeof hodoGeom> | null = null;
    if (S.ah > 0.01) {
      g.save();
      g.globalAlpha = S.ah;
      glass(
        h,
        S.hodo.x - 10 * u,
        S.hodo.y - 10 * u,
        S.hodo.w + 20 * u,
        S.hodo.h + 20 * u,
        { edge: alpha(edge, 0.6), a: 0.5 },
      );
      geo = hodoArt(h, ho.x, ho.y, ho.size, a, c, drawK, {
        spin: spinK,
        motion: motK,
      });
      g.restore();
    }

    // Progress pips for the three screens.
    const active =
      t < B.skew.at ? -1 : t < B.hodo.at ? 1 : t < B.mode.at ? 2 : -2;
    if (t >= B.screens.at - 0.3 && t < B.end.at) {
      const names = ["3D SOUNDING", "SKEW-T", "HODOGRAPH"];
      const pk = smooth(span(t, B.screens.at - 0.3, 0.6));
      const pw = (tall ? w - 2 * m : w * 0.5) / 3;
      const px = tall ? m : w - m - pw * 3;
      const py = top - 46 * u;
      g.save();
      g.globalAlpha = pk;
      names.forEach((n, j) => {
        const on = active === -1 || active === j;
        const x0 = px + j * pw;
        rr(g, x0, py, pw - 12 * u, 6 * u, 3 * u);
        g.fillStyle = on ? edge : "rgba(255,255,255,0.16)";
        if (on && active === j) {
          g.shadowColor = edge;
          g.shadowBlur = 14 * u;
        }
        g.fill();
        g.shadowBlur = 0;
        label(h, n, x0, py + 32 * u, {
          size: 19,
          color: on ? ink : alpha(ink, 0.45),
          face: "mono",
          weight: 700,
          track: 2,
        });
      });
      g.restore();
    }

    // Callout chip with a leader line from a point.
    const chip = (
      px: number,
      py: number,
      s: string,
      col: string,
      k: number,
      side: 1 | -1 = 1,
    ) => {
      if (k <= 0) return;
      g.save();
      g.globalAlpha = clamp01(k);
      g.font = `800 ${26 * u}px ${h.font.display}`;
      const tw = g.measureText(s).width;
      const cw = tw + 36 * u;
      const ch = 50 * u;
      let cx = side > 0 ? px + 46 * u : px - 46 * u - cw;
      cx = Math.min(Math.max(cx, 12 * u), w - 12 * u - cw);
      const cy = py - 70 * u;
      g.strokeStyle = col;
      g.lineWidth = 2 * u;
      g.shadowColor = col;
      g.shadowBlur = 10 * u;
      g.beginPath();
      g.moveTo(px, py);
      g.lineTo(side > 0 ? cx : cx + cw, cy + ch / 2);
      g.stroke();
      g.beginPath();
      g.arc(px, py, 6 * u * pop(clamp01(k * 1.5)), 0, Math.PI * 2);
      g.fillStyle = col;
      g.fill();
      g.shadowBlur = 0;
      g.restore();
      g.save();
      g.globalAlpha = clamp01(k);
      glass(h, cx, cy, cw, ch, { edge: col, r: 14, glow: 16 });
      label(h, s, cx + 18 * u, cy + 35 * u, { size: 26, color: ink });
      g.restore();
    };

    // The caption card: a kicker and a sentence typed in.
    const caption = (kick: string, s: string, k: number, col: string) => {
      if (k <= 0) return;
      g.save();
      g.globalAlpha = smooth(clamp01(k * 3));
      glass(h, cap.x, cap.y, cap.w, Math.min(cap.h, (tall ? 300 : 420) * u), {
        edge: col,
        glow: 14,
      });
      label(h, kick, cap.x + 30 * u, cap.y + 50 * u, {
        size: 22,
        color: col,
        face: "mono",
        weight: 700,
        track: 3,
      });
      para(h, s, cap.x + 30 * u, cap.y + 104 * u, cap.w - 60 * u, {
        size: tall ? 38 : 34,
        color: ink,
        k: clamp01(k * 1.6),
        weight: 600,
      });
      g.restore();
    };

    // 1. Title beat: the place and hour rise in under the turning 3D sounding.
    if (t < B.screens.at + 0.4) {
      const k = clamp01(span(t, 0.3, 1.2));
      const out = 1 - smooth(span(t, B.screens.at - 0.3, 0.6));
      g.save();
      g.globalAlpha = out;
      const y0 = H - (tall ? 220 : 120) * u;
      riseText(h, where.label.toUpperCase(), w / 2, y0, k, {
        size: tall ? 64 : 58,
        color: ink,
        align: "center",
        glow: alpha(c("cape"), 0.6),
      });
      label(
        h,
        `${balloon ? "WEATHER BALLOON" : "HRRR MODEL"} · ${when(hr.valid).toUpperCase()}`,
        w / 2,
        y0 + 54 * u,
        {
          size: 24,
          color: alpha(edge, smooth(clamp01(span(t, 1.1, 0.6)))),
          face: "mono",
          weight: 700,
          align: "center",
          track: 3,
        },
      );
      g.restore();
    }

    // 2. The three screens, one line each.
    if (t >= B.screens.at && t < B.skew.at + 0.4) {
      const lines = [
        "Wind arrows climbing the sky, with storm fuel and the cap stacked by height",
        "Temperature and dew point from the ground up",
        "The wind's tips seen from above: long and curved means spin",
      ];
      const out = 1 - smooth(span(t, B.skew.at - 0.2, 0.5));
      [S.d3, S.skew, S.hodo].forEach((r, j) => {
        const k = smooth(span(t, B.screens.at + 0.6 + j * 0.55, 0.6)) * out;
        if (k <= 0) return;
        g.save();
        g.globalAlpha = k;
        g.fillStyle = "rgba(2,4,10,0.72)";
        rr(g, r.x, r.y + r.h - 4 * u, r.w, 82 * u, 12 * u);
        g.fill();
        para(h, lines[j], r.x + 14 * u, r.y + r.h + 30 * u, r.w - 28 * u, {
          size: tall && j > 0 ? 22 : 24,
          color: ink,
          weight: 600,
          lh: 1.2,
        });
        g.restore();
      });
    }

    // 3. The Skew-T tour, one stop at a time.
    B.stops.forEach((b, j) => {
      const st: SkewStop | undefined = story.stops[j];
      if (
        !st ||
        t < b.at ||
        t >= b.at + b.len + (j === B.stops.length - 1 ? 0.3 : 0)
      )
        return;
      const lt = t - b.at;
      const k =
        clamp01(lt / 0.5) * (1 - smooth(span(t, b.at + b.len - 0.25, 0.25)));
      const pulse = 0.5 + 0.5 * Math.sin(lt * 5);
      const col =
        st.key === "cape"
          ? c("cape")
          : st.key === "cin"
            ? c("cin")
            : st.key === "pw"
              ? c("dew")
              : st.key === "frz"
                ? c("9-12")
                : c("parcel");
      g.save();
      g.translate(sk.x - SKEW_BOX.x * sk.sc, sk.y - SKEW_BOX.y * sk.sc);
      g.scale(sk.sc, sk.sc);
      g.globalAlpha = k;
      g.shadowColor = col;
      g.shadowBlur = 24;
      let at: [number, number] | null = null;
      const line = (yy: number) => {
        g.strokeStyle = col;
        g.lineWidth = 2.6;
        g.setLineDash([8, 5]);
        g.lineDashOffset = -lt * 20;
        g.beginPath();
        g.moveTo(0, yy);
        g.lineTo(340 * clamp01(lt / 0.6), yy);
        g.stroke();
        g.setLineDash([]);
      };
      if (st.key === "cape" && story.d.cape) {
        g.fillStyle = alpha(col, 0.25 + 0.3 * pulse);
        g.fill(new Path2D(story.d.cape));
        at = story.d.capeAt;
      } else if (st.key === "cin" && story.d.cin) {
        g.fillStyle = alpha(col, 0.25 + 0.3 * pulse);
        g.fill(new Path2D(story.d.cin));
        at = story.d.cinAt;
      } else if (st.key === "base" && story.lcl != null) {
        line(story.lcl);
        if (story.lfc != null) line(story.lfc);
        at = [200, story.lcl];
      } else if (st.key === "frz" && story.frz != null) {
        line(story.frz);
        at = [200, story.frz];
      } else if (st.key === "pw") {
        g.strokeStyle = col;
        g.lineWidth = 5;
        g.stroke(new Path2D(story.d.dew));
        at = story.dew0 ? [story.dew0[0], story.dew0[1] - 30] : null;
      }
      g.restore();
      const [px, py] = at
        ? sk.P(at[0], at[1])
        : [sk.x + SKEW_BOX.w * sk.sc * 0.5, sk.y + SKEW_BOX.h * sk.sc * 0.4];
      chip(
        px,
        py,
        st.chip,
        col,
        clamp01((lt - 0.2) / 0.5) * k,
        px > w * 0.6 ? -1 : 1,
      );
      if (lt < 0.6)
        sparks(h, px, py, lt, {
          seed: 9 + j,
          color: col,
          n: 16,
          reach: 90,
          life: 0.6,
        });
      caption(
        `SKEW-T · ${j + 1} OF ${story.stops.length}`,
        st.text,
        clamp01((lt - 0.3) / (b.len * 0.6)) *
          (1 - smooth(span(t, b.at + b.len - 0.25, 0.25))),
        col,
      );
    });

    // 4. The hodograph tour: the line draws itself, then shear, spin and storm motion.
    if (inHodo && geo) {
      const lt = t - B.hodo.at;
      const P = (x: number, y: number) =>
        [ho.x + (x * ho.size) / 300, ho.y + (y * ho.size) / 300] as [
          number,
          number,
        ];
      const parts = [
        {
          at: 0.5,
          kick: "HODOGRAPH · SHEAR",
          s: story.hodo.shear,
          col: c("3-6"),
        },
        {
          at: 2.2,
          kick: "HODOGRAPH · SPIN",
          s: story.hodo.spin,
          col: c("0-1"),
        },
        {
          at: 3.6,
          kick: "HODOGRAPH · STORM MOTION",
          s: story.hodo.motion,
          col: c("storm"),
        },
      ];
      const pi = parts.reduce((n, p, j) => (lt >= p.at ? j : n), 0);
      const p = parts[pi];
      const nextAt = parts[pi + 1]?.at ?? B.hodo.len;
      const k =
        clamp01((lt - p.at) / ((nextAt - p.at) * 0.7)) *
        (1 - smooth(span(lt, nextAt - 0.2, 0.2)));
      caption(p.kick, p.s, k, p.col);
      if (pi === 0 && geo.ticks.length) {
        const last = geo.ticks[geo.ticks.length - 1];
        const [px, py] = P(last.x, last.y);
        chip(
          px,
          py,
          `${Math.round(a.shear6 ?? 0)} kt of shear`,
          p.col,
          clamp01((lt - 1.6) / 0.4),
          px > w * 0.6 ? -1 : 1,
        );
      } else if (pi === 1) {
        const [px, py] = P(geo.C, geo.C);
        chip(
          px,
          py,
          `SRH ${Math.round(a.srh1 ?? 0)} m²/s²`,
          p.col,
          clamp01((lt - 2.4) / 0.4),
        );
      } else if (pi === 2 && geo.rm) {
        const [px, py] = P(geo.rm.x, geo.rm.y);
        chip(
          px,
          py,
          "Storm motion",
          p.col,
          clamp01((lt - 4.2) / 0.4),
          px > w * 0.6 ? -1 : 1,
        );
      }
    }

    // 5. The storm mode and why.
    if (t >= B.mode.at - 0.2 && t < B.read.at + 0.3) {
      const lt = t - B.mode.at;
      const out = 1 - smooth(span(t, B.read.at - 0.3, 0.5));
      const cw = Math.min(w - 2 * m, 960 * u);
      const ch = (200 + story.mode.why.length * 64) * u;
      const cx = (w - cw) / 2;
      const cy = top + (H - top - m - ch) / 2;
      const k = smooth(clamp01(lt / 0.6)) * out;
      if (k > 0) {
        g.save();
        g.globalAlpha = k;
        glass(h, cx, cy, cw, ch, { edge: c("cape"), glow: 30 });
        label(h, "STORM MODE", cx + 40 * u, cy + 58 * u, {
          size: 24,
          color: c("cape"),
          face: "mono",
          weight: 700,
          track: 4,
        });
        riseText(
          h,
          story.mode.name.toUpperCase(),
          cx + 38 * u,
          cy + 140 * u,
          clamp01(span(lt, 0.2, 0.9)),
          { size: tall ? 70 : 76, color: ink, glow: alpha(c("cape"), 0.7) },
        );
        story.mode.why.forEach((s, j) => {
          const rk = smooth(clamp01(span(lt, 1 + j * 0.45, 0.5)));
          if (rk <= 0) return;
          g.save();
          g.globalAlpha = k * rk;
          const yy = cy + (200 + j * 64) * u;
          g.fillStyle = c("cape");
          g.beginPath();
          g.arc(cx + 52 * u, yy + 14 * u, 8 * u, 0, Math.PI * 2);
          g.fill();
          para(
            h,
            s,
            cx + 76 * u + (1 - rk) * 30 * u,
            yy + 24 * u,
            cw - 120 * u,
            { size: 30, color: ink, weight: 600 },
          );
          g.restore();
        });
        g.restore();
        sweep(h, cx, cy, cw, ch, span(lt, 0.6, 0.9), {
          color: c("cape"),
          a: 0.25,
          r: 22,
        });
      }
      flash(h, h.sec - lt + 0.15, c("cape"), 0.5, 0.18);
    }

    // 6. What to expect, typed in line by line.
    if (t >= B.read.at - 0.2 && t < B.end.at + 0.3) {
      const lt = t - B.read.at;
      const out = 1 - smooth(span(t, B.end.at - 0.2, 0.5));
      const ex = story.expect;
      const items = ex.items.slice(0, 4);
      const cw = Math.min(w - 2 * m, 1000 * u);
      const ch = Math.min(
        H - top - m,
        (240 + items.length * (tall ? 120 : 96) + (ex.motion ? 60 : 0)) * u,
      );
      const cx = (w - cw) / 2;
      const cy = top + (H - top - m - ch) / 2;
      const k = smooth(clamp01(lt / 0.5)) * out;
      if (k > 0) {
        g.save();
        g.globalAlpha = k;
        glass(h, cx, cy, cw, ch, { edge, glow: 26 });
        label(h, "WHAT TO EXPECT", cx + 36 * u, cy + 54 * u, {
          size: 24,
          color: edge,
          face: "mono",
          weight: 700,
          track: 4,
        });
        label(h, when(hr.valid).toUpperCase(), cx + cw - 36 * u, cy + 54 * u, {
          size: 20,
          color: alpha(ink, 0.6),
          face: "mono",
          align: "right",
          track: 2,
        });
        const per = (B.read.len - 1) / (items.length + 1);
        let y = cy + 112 * u;
        y +=
          para(h, ex.headline, cx + 36 * u, y, cw - 72 * u, {
            size: tall ? 34 : 32,
            color: ink,
            weight: 700,
            k: clamp01(span(lt, 0.3, per)),
          }) +
          18 * u;
        items.forEach((it, j) => {
          const ik = clamp01(span(lt, 0.3 + per * (j + 1), per));
          if (ik <= 0) return;
          const col =
            it.risk >= 3
              ? c("cape")
              : it.risk === 2
                ? c("1-3")
                : it.risk === 1
                  ? c("3-6")
                  : alpha(ink, 0.5);
          g.save();
          g.globalAlpha = k * smooth(clamp01(ik * 3));
          rr(g, cx + 36 * u, y - 26 * u, 150 * u, 36 * u, 18 * u);
          g.fillStyle = alpha(col, 0.22);
          g.fill();
          g.strokeStyle = col;
          g.lineWidth = 1.6 * u;
          g.stroke();
          label(h, RISK[it.risk].toUpperCase(), cx + 111 * u, y - 1 * u, {
            size: 18,
            color: ink,
            face: "mono",
            weight: 700,
            align: "center",
            track: 1,
          });
          label(h, it.label, cx + 204 * u, y, { size: 28, color: ink });
          const first = it.text.split(/(?<=\.)\s/)[0];
          y += 34 * u;
          y +=
            para(h, first, cx + 204 * u, y, cw - 240 * u, {
              size: tall ? 24 : 22,
              color: alpha(ink, 0.82),
              k: ik,
              lh: 1.25,
            }) +
            22 * u;
          g.restore();
        });
        if (ex.motion && lt > B.read.len - 1.2)
          label(
            h,
            `Storms would move ${ex.motion}.`,
            cx + 36 * u,
            cy + ch - 30 * u,
            { size: 24, color: c("storm"), face: "body", weight: 600 },
          );
        g.restore();
      }
    }

    // 7. The end card.
    if (t >= B.end.at) {
      const lt = t - B.end.at;
      const k = smooth(clamp01(lt / 0.5));
      g.save();
      g.globalAlpha = k;
      riseText(
        h,
        "IMMERSIVE 3D SOUNDINGS",
        w / 2,
        H * 0.48,
        clamp01(span(lt, 0.1, 0.8)),
        {
          size: tall ? 70 : 80,
          color: ink,
          align: "center",
          glow: alpha(edge, 0.7),
        },
      );
      label(h, "WEATHER.SSWX.SPACE/3D-SOUNDINGS", w / 2, H * 0.48 + 64 * u, {
        size: 26,
        color: edge,
        face: "mono",
        weight: 700,
        align: "center",
        track: 3,
      });
      g.restore();
      flash(h, h.sec - lt, edge, 0.5, 0.2);
    }
  };

  return <Hud draw={draw} />;
}
