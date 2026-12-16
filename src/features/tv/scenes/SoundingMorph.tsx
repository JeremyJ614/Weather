"use client";

import { useEffect, useMemo, useRef } from "react";
import { pick } from "@/lib/colors/pick";
import { analyze, type Analysis, type Parcel } from "@/lib/soundings/thermo";
import { SND_BANDS, SND_LINES } from "@/lib/soundings/style";
import { stormMode, whatToExpect } from "@/lib/soundings/explain";
import {
  blendLevels,
  capWord,
  dayWindow,
  moments,
  solarHour,
  type MorphHour,
} from "@/lib/soundings/morph";
import {
  drawHodo,
  drawSkew,
  skewGridLayer,
  SKEW_BOX,
} from "@/features/soundings/canvasArt";
import { hodoGeom, skewPaths, SK_H, SK_W } from "@/features/soundings/geom";
import { zoneOfBox } from "@/lib/map/seas";
import { tvc } from "@/lib/tv/colors";
import { asPace, morphBeats } from "@/lib/tv/beats";
import { useColors, useScene } from "../core";
import { Hud, alpha, rr, stamp, type HudCtx } from "./video/clip";
import { span, stage } from "./video/kit";
import { flash, glass, riseText, smooth, sparks, sweep } from "./video/wow";
import { useRiskSounding } from "./useRiskSounding";

/**
 * Sounding Morph (W4-26): the HRRR sounding at today's best setup (the same place as "Sounding:
 * Today's Highest Risk") played from morning to evening, blended between the forecast hours so
 * the Skew-T and hodograph glide. The cap (blue) erodes, the fuel (red) fills in, the hodograph
 * curls, and the earlier hours stay behind as faint trails. The moments that matter (the cap
 * breaking, the fuel peaking, the low winds starting to curl) are called out as they happen; a
 * verdict card names the storm mode at the peak hour with the numbers behind it, from the same
 * rules as the 3D Soundings page. Drawn on the clip's canvas, so it records frame for frame.
 */

type R = { x: number; y: number; w: number; h: number };
type Frame = { a: Analysis; p: Parcel };
type Kind = "ml" | "sb" | "mu";

const RISK = ["Unlikely", "Low", "Possible", "High"];
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const parcelOf = (a: Analysis, k: Kind): Parcel =>
  k === "sb" ? a.sb : k === "mu" ? a.mu : a.ml;
const thousands = (n: number) => Math.round(n).toLocaleString("en-US");

function text(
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
    glow?: string;
  },
) {
  const { g, u } = h;
  g.save();
  g.font = `${o.weight ?? 800} ${o.size * u}px ${h.font[o.face ?? "display"]}`;
  g.textAlign = o.align ?? "left";
  if (o.track) g.letterSpacing = `${o.track * u}px`;
  if (o.glow) {
    g.shadowColor = o.glow;
    g.shadowBlur = 18 * u;
  }
  g.fillStyle = o.color;
  g.fillText(s, x, y);
  const wd = g.measureText(s).width;
  g.restore();
  return wd;
}

/** A rounded label with a colored rim, pointing at a spot on a chart. */
function pill(
  h: HudCtx,
  s: string,
  x: number,
  y: number,
  col: string,
  k: number,
  align: "left" | "right",
) {
  if (k <= 0.01) return;
  const { g, u } = h;
  g.save();
  g.globalAlpha *= k;
  g.font = `800 ${22 * u}px ${h.font.display}`;
  g.letterSpacing = `${1.5 * u}px`;
  const tw = g.measureText(s).width;
  const pw = tw + 28 * u;
  const ph = 38 * u;
  const bx = align === "left" ? x + 18 * u : x - 18 * u - pw;
  const by = y - ph / 2;
  g.strokeStyle = alpha(col, 0.8);
  g.lineWidth = 2 * u;
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(align === "left" ? bx : bx + pw, y);
  g.stroke();
  g.beginPath();
  g.arc(x, y, 5 * u, 0, Math.PI * 2);
  g.fillStyle = col;
  g.fill();
  rr(g, bx, by, pw, ph, ph / 2);
  g.fillStyle = "rgba(5,7,15,0.82)";
  g.fill();
  g.shadowColor = col;
  g.shadowBlur = 14 * u;
  g.stroke();
  g.shadowBlur = 0;
  g.fillStyle = col;
  g.textBaseline = "middle";
  g.fillText(s, bx + 14 * u, y + 1 * u);
  g.restore();
}

export default function SoundingMorph() {
  const ctx = useScene();
  const colors = useColors();
  const kind: Kind =
    ctx.opt.parcel === "sb" || ctx.opt.parcel === "mu" ? ctx.opt.parcel : "ml";
  const trail = ctx.opt.trail !== "off";
  const plain = ctx.opt.labels !== "numbers";
  const B = useMemo(() => morphBeats(asPace(ctx.opt.speed)), [ctx.opt.speed]);
  const { where, hours, failed, i } = useRiskSounding({
    ad: false,
    balloon: false,
  });
  const c = (k: string) =>
    pick(
      colors,
      `snd:${k}`,
      [...SND_LINES, ...SND_BANDS].find((x) => x.key === k)?.color ?? "#ffffff",
    );

  const prep = useMemo(() => {
    if (!hours || !where || hours.length < 2) return null;
    const [s0, s1] = dayWindow(hours, i, where.lon);
    const ok = hours
      .slice(s0, s1 + 1)
      .map((h) => ({ h, a: analyze(h.levels) }))
      .filter((x): x is { h: (typeof hours)[number]; a: Analysis } => !!x.a);
    if (ok.length < 2) return null;
    const nums: MorphHour[] = ok.map(({ a }) => {
      const p = parcelOf(a, kind);
      return {
        cape: p.cape,
        cin: p.cin,
        shear6: a.shear6 ?? 0,
        srh1: a.srh1 ?? 0,
      };
    });
    const mom = moments(nums);
    const ring = Math.max(...ok.map(({ a }) => hodoGeom(a, 300).ring));
    const peakA = ok[mom.peak].a;
    return {
      hrs: ok.map((x) => x.h),
      an: ok.map((x) => x.a),
      nums,
      mom,
      ring,
      tz: zoneOfBox([where.lon, where.lat, where.lon, where.lat]),
      maxCape: Math.max(1000, ...nums.map((x) => x.cape)),
      mode: stormMode(peakA),
      expect: whatToExpect(peakA),
      ghosts: ok.map(({ a }) => {
        const d = skewPaths(a, parcelOf(a, kind));
        return {
          temp: new Path2D(d.temp),
          dew: new Path2D(d.dew),
        };
      }),
      cache: new Map<number, Frame>(),
    };
  }, [hours, where, i, kind]);
  // The hodograph trails need the shared ring; built once per data set.
  const hodoTrails = useMemo(
    () =>
      prep
        ? prep.an.map((a) =>
            hodoGeom(a, 300, prep.ring).bands.map((b) => ({
              key: b.key,
              p: b.d ? new Path2D(b.d) : null,
            })),
          )
        : [],
    [prep],
  );
  const grids = useRef(new Map<number, HTMLCanvasElement>());

  useEffect(() => {
    if (!where || !prep) return;
    const s = stamp(Date.parse(prep.hrs[0].valid), prep.tz);
    ctx.title({
      kick: "Morning to evening",
      title: "The Sounding|Morph",
      sub: `${where.label} · HRRR hour by hour · ${s.day} ${s.date}`,
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [where, prep]);

  /** The profile `pos` hours into the window (blended between hours, cached per 1/20 hour). */
  const frameAt = (pos: number): Frame | null => {
    if (!prep) return null;
    const n = prep.an.length;
    const key = Math.round(pos * 20);
    const hit = prep.cache.get(key);
    if (hit) return hit;
    const q = key / 20;
    const j = Math.min(n - 2, Math.max(0, Math.floor(q)));
    const k = clamp01(q - j);
    let a: Analysis | null =
      k < 0.001
        ? prep.an[j]
        : k > 0.999
          ? prep.an[j + 1]
          : analyze(blendLevels(prep.hrs[j].levels, prep.hrs[j + 1].levels, k));
    if (!a) a = prep.an[Math.round(q)];
    const f = { a, p: parcelOf(a, kind) };
    if (prep.cache.size > 600) prep.cache.clear();
    prep.cache.set(key, f);
    return f;
  };

  const draw = (h: HudCtx) => {
    const { g, w, h: H, u } = h;
    const edge = tvc(colors, "tv:vid:edge");
    const ink = h.ink;
    stage(h, c("cape"));
    if (failed || (hours && !prep)) {
      text(
        h,
        failed
          ? "The sounding isn't answering right now"
          : "Not enough forecast hours right now",
        w / 2,
        H / 2,
        { size: 34, color: ink, face: "body", weight: 600, align: "center" },
      );
      return;
    }
    if (!prep || !where) return;
    const n = prep.an.length;
    const t = h.sec % (B.total + 1);
    const at = (ev: number) => h.sec - (t - ev);
    const tall = H / w >= 1.15;
    const m = (tall ? 40 : 52) * u;

    // Under the title block (kept clear of the backdrop).
    const hd = document
      .querySelector("[data-tv-title]")
      ?.getBoundingClientRect();
    const box = g.canvas.getBoundingClientRect();
    const top = (hd && hd.height > 0 ? hd.bottom - box.top : 200 * u) + 60 * u;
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

    // Where the morph is: hours into the window, eased in and out.
    const ease = (k: number) => smooth(k);
    const posAt = (tt: number) =>
      ease(span(tt, B.morph.at, B.morph.len)) * (n - 1);
    const pos = posAt(t);
    /** When the morph reaches hour `idx` (the inverse of posAt). */
    const timeOf = (idx: number) => {
      let lo = B.morph.at;
      let hi = B.morph.at + B.morph.len;
      for (let k = 0; k < 22; k++) {
        const mid = (lo + hi) / 2;
        if (posAt(mid) < idx) lo = mid;
        else hi = mid;
      }
      return hi;
    };
    const f = frameAt(pos);
    if (!f) return;
    const { a, p } = f;
    const validMs =
      Date.parse(prep.hrs[0].valid) +
      pos *
        ((Date.parse(prep.hrs[n - 1].valid) - Date.parse(prep.hrs[0].valid)) /
          Math.max(1, n - 1));
    const clock = stamp(Math.round(validMs / 60000) * 60000, prep.tz);
    const sun = solarHour(new Date(validMs).toISOString(), where.lon);

    // The layout: stacked on tall frames, the Skew-T beside a column on wide ones.
    const scrubH = (tall ? 96 : 84) * u;
    const avail = H - top - m - scrubH - 20 * u;
    const gap = 26 * u;
    let skR: R;
    let hoR: R;
    let tiles: R;
    if (tall) {
      skR = { x: m, y: top, w: w - 2 * m, h: avail * 0.56 };
      const by = top + skR.h + gap;
      const bh = avail - skR.h - gap;
      const hs = Math.min(bh, (w - 2 * m - gap) * 0.48);
      hoR = { x: m, y: by, w: hs, h: bh };
      tiles = { x: m + hs + gap, y: by, w: w - 2 * m - hs - gap, h: bh };
    } else {
      const sw = (w - 2 * m - gap) * 0.5;
      skR = { x: m, y: top, w: sw, h: avail };
      const cx = m + sw + gap;
      const cw = w - m - cx;
      const hh = avail * 0.54;
      hoR = { x: cx, y: top, w: cw, h: hh };
      tiles = { x: cx, y: top + hh + gap, w: cw, h: avail - hh - gap };
    }
    const scrub: R = {
      x: m,
      y: H - m - scrubH,
      w: w - 2 * m,
      h: scrubH,
    };
    const inK = (d: number) => smooth(clamp01(span(t, d, 0.7)));

    // Moments, in clip time.
    const ev = {
      cap: prep.mom.capBreak != null ? timeOf(prep.mom.capBreak) : null,
      peak: prep.mom.peak > 0 ? timeOf(prep.mom.peak) : null,
      spin: prep.mom.spin != null ? timeOf(prep.mom.spin) : null,
    };
    const fresh = (e: number | null, len = 1.8) =>
      e != null && t >= e && t < e + len ? (t - e) / len : null;

    /* ---------- The Skew-T */
    {
      const k = inK(0.15);
      g.save();
      g.globalAlpha = k;
      g.translate(0, (1 - k) * 40 * u);
      const capK = clamp01(p.cape / prep.maxCape);
      glass(h, skR.x, skR.y, skR.w, skR.h, {
        edge: alpha(edge, 0.55),
        a: 0.55,
        glow: 0.25 + capK * 0.6,
      });
      const pad = 18 * u;
      const sc = Math.min(
        (skR.w - 2 * pad) / SKEW_BOX.w,
        (skR.h - 2 * pad - 30 * u) / SKEW_BOX.h,
      );
      const sx = skR.x + (skR.w - SKEW_BOX.w * sc) / 2;
      const sy =
        skR.y + pad + 30 * u + (skR.h - 2 * pad - 30 * u - SKEW_BOX.h * sc) / 2;
      const P = (cx: number, cy: number): [number, number] => [
        sx + (cx - SKEW_BOX.x) * sc,
        sy + (cy - SKEW_BOX.y) * sc,
      ];
      text(
        h,
        plain ? "TEMPERATURE BY HEIGHT" : "SKEW-T",
        skR.x + 22 * u,
        skR.y + 40 * u,
        {
          size: 20,
          color: alpha(ink, 0.7),
          face: "mono",
          weight: 700,
          track: 2,
        },
      );
      const gk = Math.round(sc * 4);
      let gl = grids.current.get(gk);
      if (!gl) {
        gl = skewGridLayer((gk / 4) * 2, {
          line: "rgba(255,255,255,0.13)",
          muted: "rgba(255,255,255,0.5)",
          font: h.font.mono,
        });
        grids.current.set(gk, gl);
      }
      // The hours already played, left behind as faint trails.
      const inner = () => {
        g.translate(sx - SKEW_BOX.x * sc, sy - SKEW_BOX.y * sc);
        g.scale(sc, sc);
        g.beginPath();
        g.rect(0, 0, SK_W, SK_H);
        g.clip();
      };
      drawSkew(g, sx, sy, sc, gl, a, p, c, {
        line: "rgba(255,255,255,0.13)",
        muted: "rgba(255,255,255,0.5)",
        font: h.font.mono,
      });
      if (trail && pos > 0.05) {
        g.save();
        inner();
        g.lineWidth = 1.3;
        const last = Math.floor(pos);
        for (let j = 0; j <= last && j < n; j++) {
          const age = pos - j;
          const ka = 0.32 * Math.max(0.18, 1 - age / Math.max(4, n * 0.6));
          g.globalAlpha = ka;
          g.strokeStyle = c("temp");
          g.stroke(prep.ghosts[j].temp);
          g.strokeStyle = c("dew");
          g.stroke(prep.ghosts[j].dew);
        }
        g.restore();
      }
      // Fuel glowing as it fills in.
      if (p.cape > 50) {
        const d = skewPaths(a, p);
        if (d.cape) {
          g.save();
          inner();
          g.globalCompositeOperation = "lighter";
          g.globalAlpha =
            (0.12 + 0.28 * capK) * (0.8 + 0.2 * Math.sin(h.sec * 3));
          g.fillStyle = c("cape");
          g.shadowColor = c("cape");
          g.shadowBlur = 24;
          g.fill(new Path2D(d.cape));
          g.restore();
        }
        const ca = d.capeAt;
        if (ca) {
          const [px, py] = P(ca[0], ca[1]);
          pill(
            h,
            plain
              ? `FUEL ${thousands(p.cape)}`
              : `CAPE ${thousands(p.cape)} J/KG`,
            px,
            py,
            c("cape"),
            clamp01((p.cape - 50) / 200),
            "left",
          );
        }
        const ci = d.cinAt;
        if (ci && p.cin < -10) {
          const [px, py] = P(ci[0], ci[1]);
          pill(
            h,
            plain
              ? `THE CAP · ${capWord(p.cin).toUpperCase()}`
              : `CIN ${Math.round(p.cin)}`,
            px,
            py,
            c("cin"),
            clamp01((-p.cin - 10) / 30),
            "right",
          );
        }
      } else if (p.cin < -10) {
        const d = skewPaths(a, p);
        if (d.cinAt) {
          const [px, py] = P(d.cinAt[0], d.cinAt[1]);
          pill(
            h,
            plain
              ? `THE CAP · ${capWord(p.cin).toUpperCase()}`
              : `CIN ${Math.round(p.cin)}`,
            px,
            py,
            c("cin"),
            1,
            "right",
          );
        }
      }

      // The clock with the sun crossing its arc.
      {
        // Out of the chart: above it in the header's free corner on a tall screen, else a small
        // dial in the chart's top left, clear of the profile lines and the wind barbs (fix list 7).
        const above = tall && skR.y > 200 * u;
        const r = (above ? 44 : 38) * u;
        const cx = above ? skR.x + skR.w - 96 * u : skR.x + 150 * u;
        const cy = above ? skR.y - 118 * u : skR.y + 96 * u;
        g.save();
        g.strokeStyle = alpha(ink, 0.22);
        g.lineWidth = 2 * u;
        g.setLineDash([4 * u, 6 * u]);
        g.beginPath();
        g.arc(cx, cy, r, Math.PI, 0);
        g.stroke();
        g.setLineDash([]);
        const sk = clamp01((sun - 6) / 14);
        const ang = Math.PI + sk * Math.PI;
        const sxp = cx + Math.cos(ang) * r;
        const syp = cy + Math.sin(ang) * r;
        const late = clamp01((sun - 15) / 5);
        const sunCol = `rgb(255,${Math.round(225 - 90 * late)},${Math.round(120 - 80 * late)})`;
        const rg = g.createRadialGradient(sxp, syp, 0, sxp, syp, 22 * u);
        rg.addColorStop(0, sunCol);
        rg.addColorStop(0.35, alpha("#ffb347", 0.5));
        rg.addColorStop(1, "rgba(255,180,70,0)");
        g.fillStyle = rg;
        g.beginPath();
        g.arc(sxp, syp, 22 * u, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = sunCol;
        g.beginPath();
        g.arc(sxp, syp, 7 * u, 0, Math.PI * 2);
        g.fill();
        g.restore();
        text(h, clock.time, cx, cy + 8 * u, {
          size: above ? 38 : 30,
          color: ink,
          align: "center",
          glow: alpha(edge, 0.5),
        });
        text(h, `${clock.day} ${clock.zone}`, cx, cy + (above ? 32 : 28) * u, {
          size: above ? 15 : 13,
          color: alpha(ink, 0.65),
          face: "mono",
          weight: 700,
          align: "center",
          track: 2,
        });
      }
      g.restore();
    }

    /* ---------- The hodograph */
    {
      const k = inK(0.45);
      g.save();
      g.globalAlpha = k;
      g.translate(0, (1 - k) * 40 * u);
      const srhK = clamp01((a.srh1 ?? 0) / 300);
      glass(h, hoR.x, hoR.y, hoR.w, hoR.h, {
        edge: alpha(edge, 0.55),
        a: 0.55,
        glow: 0.2 + srhK * 0.6,
      });
      text(
        h,
        plain ? "WINDS BY HEIGHT" : "HODOGRAPH",
        hoR.x + 22 * u,
        hoR.y + 40 * u,
        {
          size: 20,
          color: alpha(ink, 0.7),
          face: "mono",
          weight: 700,
          track: 2,
        },
      );
      const size = Math.min(hoR.w - 40 * u, hoR.h - 70 * u);
      const hx = hoR.x + (hoR.w - size) / 2;
      const hy = hoR.y + 52 * u + (hoR.h - 60 * u - size) / 2;
      if (trail && pos > 0.05) {
        g.save();
        g.translate(hx, hy);
        g.scale(size / 300, size / 300);
        g.lineWidth = 1.6;
        g.lineCap = "round";
        const last = Math.floor(pos);
        for (let j = 0; j <= last && j < n; j++) {
          const age = pos - j;
          g.globalAlpha = 0.3 * Math.max(0.15, 1 - age / Math.max(4, n * 0.6));
          for (const b of hodoTrails[j] ?? []) {
            if (!b.p) continue;
            g.strokeStyle = c(b.key);
            g.stroke(b.p);
          }
        }
        g.restore();
      }
      drawHodo(
        g,
        hx,
        hy,
        size,
        a,
        c,
        {
          line: "rgba(255,255,255,0.14)",
          muted: "rgba(255,255,255,0.45)",
          font: h.font.mono,
        },
        prep.ring,
      );
      const sp = fresh(ev.spin, 2.2);
      if (sp != null) {
        g.save();
        g.globalCompositeOperation = "lighter";
        g.globalAlpha = 1 - sp;
        g.strokeStyle = c("0-1");
        g.lineWidth = 4 * u;
        g.beginPath();
        g.arc(
          hx + size / 2,
          hy + size / 2,
          (size / 2) * (0.3 + sp * 0.7),
          0,
          Math.PI * 2,
        );
        g.stroke();
        g.restore();
      }
      g.restore();
    }

    /* ---------- The four numbers */
    {
      const k = inK(0.75);
      g.save();
      g.globalAlpha = k;
      const cols = 2;
      const tg = 18 * u;
      const tw = (tiles.w - tg) / cols;
      const th = (tiles.h - tg) / 2;
      const s6 = a.shear6 ?? 0;
      const srh = a.srh1 ?? 0;
      const list = [
        {
          key: "cape",
          head: plain ? "FUEL" : "CAPE",
          val: thousands(p.cape),
          unit: "J/kg",
          sub: plain ? "Energy for updrafts" : `${kind.toUpperCase()} parcel`,
          col: c("cape"),
          bar: clamp01(p.cape / prep.maxCape),
          hit: fresh(ev.peak),
        },
        {
          key: "cin",
          head: plain ? "THE CAP" : "CIN",
          val: plain ? capWord(p.cin) : String(Math.round(p.cin)),
          unit: plain ? `${Math.round(p.cin)} J/kg` : "J/kg",
          sub: plain ? "The lid holding storms back" : "Convective inhibition",
          col: c("cin"),
          bar: clamp01(-p.cin / 200),
          hit: fresh(ev.cap),
        },
        {
          key: "shear",
          head: plain ? "SHEAR" : "0-6 KM SHEAR",
          val: String(Math.round(s6)),
          unit: "kt",
          sub: plain ? "Wind change with height" : "Bulk shear",
          col: c("3-6"),
          bar: clamp01(s6 / 70),
          hit: null,
        },
        {
          key: "spin",
          head: plain ? "SPIN" : "0-1 KM SRH",
          val: String(Math.round(srh)),
          unit: "m²/s²",
          sub: plain
            ? "Low level spin for tornadoes"
            : "Storm relative helicity",
          col: c("0-1"),
          bar: clamp01(srh / 400),
          hit: fresh(ev.spin),
        },
      ];
      list.forEach((it, j) => {
        const x = tiles.x + (j % cols) * (tw + tg);
        const y = tiles.y + Math.floor(j / cols) * (th + tg);
        const kk = smooth(clamp01(span(t, 0.75 + j * 0.12, 0.6)));
        g.save();
        g.globalAlpha *= kk;
        glass(h, x, y, tw, th, {
          edge: alpha(it.col, 0.5 + (it.hit != null ? 0.5 * (1 - it.hit) : 0)),
          a: 0.5,
          glow: it.hit != null ? 1 - it.hit : 0.15,
        });
        if (it.hit != null)
          sweep(h, x, y, tw, th, it.hit, { color: it.col, a: 0.5 });
        const ps = Math.min(1, th / (170 * u));
        text(h, it.head, x + 18 * u, y + 34 * u * ps + 4 * u, {
          size: 17 * Math.max(0.85, ps),
          color: it.col,
          face: "mono",
          weight: 800,
          track: 2,
        });
        const vw = text(h, it.val, x + 18 * u, y + th * 0.62, {
          size: Math.min(60, (th / u) * 0.36),
          color: ink,
          glow: alpha(it.col, 0.5),
        });
        text(h, it.unit, x + 26 * u + vw, y + th * 0.62, {
          size: 17,
          color: alpha(ink, 0.6),
          face: "mono",
          weight: 700,
        });
        if (th > 120 * u)
          text(h, it.sub, x + 18 * u, y + th - 30 * u, {
            size: 16,
            color: alpha(ink, 0.62),
            face: "body",
            weight: 600,
          });
        // The bar along the bottom edge.
        const bw = tw - 36 * u;
        rr(g, x + 18 * u, y + th - 16 * u, bw, 6 * u, 3 * u);
        g.fillStyle = alpha(ink, 0.1);
        g.fill();
        rr(
          g,
          x + 18 * u,
          y + th - 16 * u,
          Math.max(6 * u, bw * it.bar),
          6 * u,
          3 * u,
        );
        g.fillStyle = it.col;
        g.shadowColor = it.col;
        g.shadowBlur = 10 * u;
        g.fill();
        g.restore();
      });
      g.restore();
    }

    /* ---------- The hour scrubber */
    {
      const k = inK(1);
      g.save();
      g.globalAlpha = k;
      const x0 = scrub.x + 30 * u;
      const x1 = scrub.x + scrub.w - 30 * u;
      const yy = scrub.y + scrub.h * 0.42;
      const X = (q: number) => x0 + ((x1 - x0) * q) / Math.max(1, n - 1);
      g.strokeStyle = alpha(ink, 0.18);
      g.lineWidth = 4 * u;
      g.lineCap = "round";
      g.beginPath();
      g.moveTo(x0, yy);
      g.lineTo(x1, yy);
      g.stroke();
      const gr = g.createLinearGradient(x0, 0, x1, 0);
      gr.addColorStop(0, c("cin"));
      gr.addColorStop(1, c("cape"));
      g.strokeStyle = gr;
      g.shadowColor = alpha(edge, 0.6);
      g.shadowBlur = 12 * u;
      g.beginPath();
      g.moveTo(x0, yy);
      g.lineTo(X(pos), yy);
      g.stroke();
      g.shadowBlur = 0;
      const every = n > 10 ? 3 : n > 6 ? 2 : 1;
      for (let j = 0; j < n; j++) {
        const xx = X(j);
        const done = pos >= j - 0.001;
        g.fillStyle = done ? ink : alpha(ink, 0.35);
        g.beginPath();
        g.arc(xx, yy, (done ? 5 : 4) * u, 0, Math.PI * 2);
        g.fill();
        if (j % every === 0 || j === n - 1) {
          const s = stamp(Date.parse(prep.hrs[j].valid), prep.tz);
          text(h, s.time, xx, yy + 36 * u, {
            size: 16,
            color: alpha(ink, done ? 0.85 : 0.45),
            face: "mono",
            weight: 700,
            align: "center",
          });
        }
      }
      const marks: [number | null, string, string][] = [
        [prep.mom.capBreak, c("cin"), plain ? "CAP BREAKS" : "CIN GONE"],
        [
          prep.mom.peak > 0 ? prep.mom.peak : null,
          c("cape"),
          plain ? "FUEL PEAKS" : "PEAK CAPE",
        ],
        [prep.mom.spin, c("0-1"), plain ? "SPIN" : "SRH 150+"],
      ];
      marks.forEach(([idx, col, lab], j) => {
        if (idx == null) return;
        const xx = X(idx);
        g.save();
        g.fillStyle = col;
        g.translate(xx, yy - 22 * u - j * 0);
        g.rotate(Math.PI / 4);
        g.fillRect(-6 * u, -6 * u, 12 * u, 12 * u);
        g.restore();
        if (pos >= idx)
          text(h, lab, xx, yy - 36 * u - (j % 2) * 20 * u, {
            size: 14,
            color: col,
            face: "mono",
            weight: 800,
            align: "center",
            track: 1.5,
          });
      });
      // The playhead.
      const px = X(pos);
      const rg = g.createRadialGradient(px, yy, 0, px, yy, 26 * u);
      rg.addColorStop(0, alpha(edge, 0.9));
      rg.addColorStop(1, alpha(edge, 0));
      g.fillStyle = rg;
      g.beginPath();
      g.arc(px, yy, 26 * u, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = ink;
      g.beginPath();
      g.arc(px, yy, 8 * u, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }

    /* ---------- The moments, called out as they happen */
    const banners: [number | null, string, string][] = [
      [ev.cap, plain ? "THE CAP BREAKS" : "THE CAP ERODES", c("cin")],
      [ev.peak, plain ? "FUEL PEAKS" : "CAPE PEAKS", c("cape")],
      [ev.spin, plain ? "THE LOW WINDS CURL" : "SRH RAMPS UP", c("0-1")],
    ];
    const live = banners
      .filter(
        (b): b is [number, string, string] =>
          b[0] != null && t >= b[0] && t < b[0] + 1.9,
      )
      .sort((x, y) => y[0] - x[0])[0];
    if (live && t < B.verdict.at) {
      const [e0, msg, col] = live;
      const lt = t - e0;
      const k = clamp01(lt / 0.25) * clamp01((1.9 - lt) / 0.4);
      const bx = skR.x + skR.w / 2;
      const by = skR.y + skR.h * 0.5;
      g.save();
      g.globalAlpha = k;
      const bw = Math.min(skR.w - 40 * u, 620 * u);
      rr(g, bx - bw / 2, by - 52 * u, bw, 96 * u, 48 * u);
      g.fillStyle = "rgba(5,7,15,0.78)";
      g.fill();
      g.strokeStyle = col;
      g.lineWidth = 2.5 * u;
      g.shadowColor = col;
      g.shadowBlur = 30 * u;
      g.stroke();
      g.shadowBlur = 0;
      riseText(h, msg, bx, by + 18 * u, clamp01(lt / 0.5), {
        size: tall ? 50 : 52,
        color: col,
        align: "center",
        glow: alpha(col, 0.8),
      });
      g.restore();
      sparks(h, bx, by, lt, {
        seed: Math.round(e0 * 100),
        color: col,
        n: 26,
        reach: 260,
      });
      flash(h, at(e0), col, 0.5, 0.16);
    }

    /* ---------- The verdict */
    if (t >= B.verdict.at) {
      const lt = t - B.verdict.at;
      const k = smooth(clamp01(lt / 0.6));
      const out = t >= B.end.at ? 1 - smooth(clamp01((t - B.end.at) / 0.4)) : 1;
      g.save();
      g.globalAlpha = k * out;
      g.fillStyle = "rgba(2,3,8,0.72)";
      g.fillRect(0, 0, w, H);
      const cw = tall ? w - 2 * m : Math.min(w * 0.62, 1100 * u);
      const ch = tall ? H * 0.5 : H - top - m - 40 * u;
      const cx = (w - cw) / 2;
      const cy = tall ? top + (H - top - m - ch) / 2 : top + 10 * u;
      g.translate(0, (1 - k) * 50 * u);
      glass(h, cx, cy, cw, ch, { edge: alpha(edge, 0.85), a: 0.85, glow: 0.9 });
      sweep(h, cx, cy, cw, ch, clamp01(lt / 1.2), { color: edge, a: 0.35 });
      const peakS = stamp(Date.parse(prep.hrs[prep.mom.peak].valid), prep.tz);
      text(
        h,
        `THE VERDICT · AT ${peakS.time} ${peakS.zone}`,
        cx + 40 * u,
        cy + 60 * u,
        {
          size: 20,
          color: edge,
          face: "mono",
          weight: 800,
          track: 3,
        },
      );
      riseText(
        h,
        prep.mode.name.toUpperCase(),
        cx + 40 * u,
        cy + 140 * u,
        clamp01(span(lt, 0.2, 0.8)),
        {
          size: tall ? 62 : 72,
          color: ink,
          align: "left",
          glow: alpha(c("cape"), 0.6),
        },
      );
      let yy = cy + 200 * u;
      prep.mode.why.slice(0, 3).forEach((line, j) => {
        const kk = smooth(clamp01(span(lt, 0.7 + j * 0.35, 0.5)));
        g.save();
        g.globalAlpha *= kk;
        g.fillStyle = edge;
        g.beginPath();
        g.arc(cx + 50 * u, yy - 8 * u, 5 * u, 0, Math.PI * 2);
        g.fill();
        text(h, line, cx + 70 * u + (1 - kk) * 20 * u, yy, {
          size: tall ? 24 : 26,
          color: alpha(ink, 0.9),
          face: "body",
          weight: 600,
        });
        g.restore();
        yy += 44 * u;
      });
      // The hazards, as chips.
      const items = prep.expect.items.filter((x) => x.risk >= 1).slice(0, 4);
      let xx = cx + 40 * u;
      yy += 20 * u;
      g.font = `800 ${19 * u}px ${h.font.display}`;
      items.forEach((it, j) => {
        const kk = smooth(clamp01(span(lt, 1.8 + j * 0.2, 0.4)));
        const lab = `${it.label.toUpperCase()} · ${RISK[it.risk].toUpperCase()}`;
        // Measured with the same letter spacing it is drawn with, and shrunk to fit the card, so a
        // long hazard ("FLOODING RAIN · HIGH") stays inside its chip (fix list 7).
        const room = cw - 70 * u;
        let fs = 19;
        let tw = 0;
        for (; fs >= 13; fs--) {
          g.font = `800 ${fs * u}px ${h.font.display}`;
          g.letterSpacing = `${u}px`;
          tw = g.measureText(lab).width + 34 * u;
          if (tw <= room) break;
        }
        g.letterSpacing = "0px";
        if (xx + tw > cx + cw - 30 * u) {
          xx = cx + 40 * u;
          yy += 54 * u;
        }
        g.save();
        g.globalAlpha *= kk;
        rr(g, xx, yy, tw, 40 * u, 20 * u);
        g.fillStyle = alpha(edge, 0.08 + 0.1 * it.risk);
        g.fill();
        g.strokeStyle = alpha(edge, 0.35 + 0.2 * it.risk);
        g.lineWidth = 1.5 * u;
        g.stroke();
        text(h, lab, xx + 17 * u, yy + (21 + fs * 0.32) * u, {
          size: fs,
          color: ink,
          track: 1,
        });
        g.restore();
        xx += tw + 12 * u;
      });
      if (items.length) yy += 76 * u;
      const hk = clamp01(span(lt, 2.4, 1.6));
      if (yy < cy + ch - 30 * u) {
        g.save();
        g.font = `500 ${24 * u}px ${h.font.body}`;
        g.fillStyle = alpha(ink, 0.82);
        const words = prep.expect.headline.split(" ");
        let line = "";
        let shown = Math.round(hk * prep.expect.headline.length);
        const maxW = cw - 80 * u;
        for (const word of words) {
          const tt = line ? `${line} ${word}` : word;
          if (g.measureText(tt).width > maxW && line) {
            const part = line.slice(0, Math.max(0, shown));
            g.fillText(part, cx + 40 * u, yy);
            shown -= line.length + 1;
            yy += 34 * u;
            line = word;
          } else line = tt;
        }
        if (line && shown > 0)
          g.fillText(line.slice(0, shown), cx + 40 * u, yy);
        g.restore();
      }
      g.restore();
      if (lt < 0.6) flash(h, at(B.verdict.at), edge, 0.5, 0.18);
    }

    /* ---------- The end card */
    if (t >= B.end.at) {
      const lt = t - B.end.at;
      const k = smooth(clamp01(lt / 0.5));
      g.save();
      g.globalAlpha = k;
      g.fillStyle = "rgba(2,3,8,0.6)";
      g.fillRect(0, 0, w, H);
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
      text(h, "WEATHER.SSWX.SPACE/3D-SOUNDINGS", w / 2, H * 0.48 + 64 * u, {
        size: 26,
        color: edge,
        face: "mono",
        weight: 700,
        align: "center",
        track: 3,
      });
      g.restore();
      flash(h, at(B.end.at), edge, 0.5, 0.2);
    }
  };

  return <Hud draw={draw} />;
}
