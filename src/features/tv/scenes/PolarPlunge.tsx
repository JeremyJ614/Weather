"use client";

import { useEffect, useMemo, useRef } from "react";
import { pick } from "@/lib/colors/pick";
import { PLUNGE_LEVELS, thermalDef } from "@/lib/thermal/style";
import { tvc } from "@/lib/tv/colors";
import { useColors, useMapScene, useScene } from "../core";
import { LegendCard } from "./kit";
import { dayName, rgb, sample, upsample, useThermal } from "./thermal";
import {
  Hud,
  alpha,
  dayTicks,
  drawTimeChip,
  stamp,
  useClipLoop,
  type HudCtx,
} from "./video/clip";
import { glass, riseText, seeded, smooth, spiral, sweep } from "./video/wow";
import sc from "./Scenes.module.css";

/**
 * Polar Plunge (W12B redo, owner 2026-12-21): a globe tilted over the Arctic with the GFS 850 mb
 * cold air spilling south day by day. Each day's cold air is painted once and the days cross-fade,
 * streamlines ride the cold air, the polar vortex turns where the 500 mb heights are lowest, and
 * one city's afternoon high falls along its own sparkline. The camera, the fields and the cards
 * are all a function of the clip's clock (video/clip), so a recording starts at second zero and
 * plays through to the end card.
 */
const W = 720;
const H = 640;
const N = 85;
const S = 12;
const my = (lat: number) =>
  Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const Y0 = my(N);
const Y1 = my(S);
const rowLat = (y: number) =>
  (Math.atan(Math.exp(Y0 + ((Y1 - Y0) * y) / H)) * 360) / Math.PI - 90;
const latRow = (lat: number) => ((my(lat) - Y0) / (Y1 - Y0)) * H;

/** Seconds before the first day moves, and the end card's length. */
const INTRO = 1.6;
const OUTRO = 3.6;
/** The end card stays up this long before the clip loops (on the TV). */
const HOLD = 1.2;
export const plungeLength = (days: number, dayMs: number) =>
  INTRO + ((Math.max(2, days) - 1) * dayMs) / 1000 + OUTRO;

/** Streamlines: degrees per m/s per second of video, each line's life and trail. */
const FLOW = 0.42;
const LIFE = 1.5;
const DT = 1 / 30;
const TRAIL = 12;

type Map2 = {
  setProjection?: (p: unknown) => void;
  jumpTo: (o: object) => void;
  stop: () => void;
  project: (l: [number, number]) => { x: number; y: number };
};
function setProjection(m: unknown, globe: boolean) {
  const mm = m as Map2;
  try {
    mm.setProjection?.({ type: globe ? "globe" : "mercator" });
  } catch {
    try {
      mm.setProjection?.(globe ? "globe" : "mercator");
    } catch {
      /* not offered here */
    }
  }
}

const h32 = (a: number, b: number) => {
  let x = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b, 0xc2b2ae35);
  x ^= x >>> 15;
  x = Math.imul(x, 0x2c1b3c6d);
  x ^= x >>> 12;
  return (x >>> 0) / 4294967296;
};
const hexOf = (c: number[]) =>
  `#${c.map((x) => Math.round(x).toString(16).padStart(2, "0")).join("")}`;
const lerpLon = (a: number, b: number, k: number) => {
  let d = b - a;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  let v = a + d * k;
  if (v > 180) v -= 360;
  if (v < -180) v += 360;
  return v;
};

export default function PolarPlunge() {
  const ctx = useScene();
  const colors = useColors();
  const data = useThermal();
  const cityName = String(ctx.opt.city ?? "Minneapolis");
  const dayMs = Math.max(600, Number(ctx.opt.speed ?? 1600) || 1600);
  const streams = ctx.opt.streams !== "off";
  const days = data?.plunge.days.length ?? 7;
  const LEN = plungeLength(days, dayMs);

  const city = data?.cities.find((c) => c.name === cityName) ?? data?.cities[0];
  const ramp = useMemo(
    () =>
      PLUNGE_LEVELS.map((_, i) =>
        rgb(pick(colors, `thermal:cold:${i}`, thermalDef(`thermal:cold:${i}`))),
      ),
    [colors],
  );
  const ice = hexOf(ramp[ramp.length - 1]);
  const stream = pick(colors, "thermal:stream", thermalDef("thermal:stream"));
  const vortex = pick(colors, "thermal:vortex", thermalDef("thermal:vortex"));

  // Once per run: the coldest air over the lower 48 and the vortex center each day.
  const facts = useMemo(() => {
    if (!data) return null;
    const p = data.plunge;
    let best = { t: Infinity, k: 0 };
    const core = p.days.map((d, k) => {
      for (let lat = 26; lat <= 49; lat += 1.5)
        for (let lon = -124; lon <= -68; lon += 1.5) {
          const t = sample(p, d.t, lat, lon, true);
          if (t < best.t) best = { t, k };
        }
      let lo = { z: Infinity, lat: 80, lon: -90 };
      for (let lat = 52; lat <= 86; lat += 2)
        for (let lon = -180; lon < 180; lon += 4) {
          const z = sample(p, d.z, lat, lon, true);
          if (z < lo.z) lo = { z, lat, lon };
        }
      return lo;
    });
    return {
      t: Math.round(best.t),
      day: dayName(p.days[best.k].valid),
      k: best.k,
      core,
    };
  }, [data]);

  /** Where the clip is: the day as a fraction, and the end card's progress. */
  const at = (sec: number) => {
    const t = Math.min(LEN, sec % (LEN + HOLD));
    const f = Math.max(0, Math.min(days - 1, (t - INTRO) / (dayMs / 1000)));
    const i = Math.min(days - 2, Math.floor(f));
    return {
      t,
      f,
      i: Math.max(0, i),
      j: Math.min(days - 1, Math.max(0, i) + 1),
      k: Math.min(1, f - Math.max(0, i)),
      end: Math.max(0, (t - (LEN - OUTRO)) / OUTRO),
    };
  };

  const work = useRef<{
    halves: {
      lon0: number;
      main: HTMLCanvasElement;
      days: HTMLCanvasElement[];
    }[];
  } | null>(null);

  // The map's own pictures and the camera, every frame.
  useClipLoop((sec) => {
    const w = work.current;
    const m = ctx.map as unknown as Map2 | null;
    if (!w || !data || !m) return;
    const { i, j, k, t, end } = at(sec);
    const p = data.plunge;
    const dU = p.days[i].u;
    const dV = p.days[i].v;
    const eU = p.days[j].u;
    const eV = p.days[j].v;
    const dT = p.days[i].t;
    const eT = p.days[j].t;
    for (const h of w.halves) {
      const g = h.main.getContext("2d")!;
      g.globalCompositeOperation = "source-over";
      g.globalAlpha = 1;
      g.clearRect(0, 0, W, H);
      // Cross-fade the two days (premultiplied, so "lighter" is a true blend).
      g.globalCompositeOperation = "lighter";
      g.globalAlpha = 1 - k;
      g.drawImage(h.days[i], 0, 0, W, H);
      g.globalAlpha = k;
      g.drawImage(h.days[j], 0, 0, W, H);
      g.globalAlpha = 1;
      g.globalCompositeOperation = "source-over";
    }
    if (streams) {
      // Each streak is born, flows and fades on its own clock: any second draws the same.
      const n = ctx.tier === "low" ? 380 : ctx.tier === "mid" ? 700 : 1000;
      const xs = new Float32Array(TRAIL);
      const ys = new Float32Array(TRAIL);
      const hs = new Int8Array(TRAIL);
      for (const h of w.halves) {
        const g = h.main.getContext("2d")!;
        g.lineCap = "round";
        g.lineWidth = 1.5;
        g.strokeStyle = stream;
      }
      for (let q = 0; q < n; q++) {
        const tt = sec + h32(q, 3) * LIFE;
        const gen = Math.floor(tt / LIFE);
        const age = tt - gen * LIFE;
        let lat = 0;
        let lon = 0;
        let ok = false;
        for (let tr = 0; tr < 6 && !ok; tr++) {
          lat = 24 + h32(q * 7 + tr, gen) * 60;
          lon = -180 + h32(q * 13 + tr, gen + 911) * 360;
          const tc =
            sample(p, dT, lat, lon, true) * (1 - k) +
            sample(p, eT, lat, lon, true) * k;
          ok = tc < -4;
        }
        if (!ok) continue;
        const steps = Math.floor(age / DT);
        let c = 0;
        for (let st = 0; st <= steps; st++) {
          const z = c % TRAIL;
          const half = lon < 0 ? 0 : 1;
          xs[z] = ((lon - w.halves[half].lon0) / 180) * W;
          ys[z] = latRow(lat);
          hs[z] = half;
          c++;
          const u =
            sample(p, dU, lat, lon, true) * (1 - k) +
            sample(p, eU, lat, lon, true) * k;
          const v =
            sample(p, dV, lat, lon, true) * (1 - k) +
            sample(p, eV, lat, lon, true) * k;
          if (!Number.isFinite(u) || !Number.isFinite(v)) break;
          lat += v * FLOW * DT;
          lon +=
            (u * FLOW * DT) / Math.max(0.25, Math.cos((lat * Math.PI) / 180));
          if (lon > 180) lon -= 360;
          if (lon < -180) lon += 360;
          if (lat > 84 || lat < 14) break;
        }
        if (c < 2) continue;
        const life = Math.min(1, age / 0.25, (LIFE - age) / 0.4);
        if (life <= 0.02) continue;
        const mm = Math.min(c, TRAIL);
        let g: CanvasRenderingContext2D | null = null;
        let side = -1;
        for (let r = 0; r < mm; r++) {
          const z = (c - mm + r) % TRAIL;
          if (hs[z] !== side) {
            if (g) g.stroke();
            side = hs[z];
            g = w.halves[side].main.getContext("2d")!;
            g.globalAlpha = 0.8 * life;
            g.beginPath();
            g.moveTo(xs[z], ys[z]);
          } else g!.lineTo(xs[z], ys[z]);
        }
        g?.stroke();
      }
      for (const h of w.halves) h.main.getContext("2d")!.globalAlpha = 1;
    }
    // The camera: down from over the pole, then south with the cold air.
    if (ctx.editing) return;
    const run = smooth((t - 0.2) / (LEN - OUTRO));
    const z0 = ctx.portrait ? 1.3 : 1.65;
    const deep = ctx.tier === "high" ? 36 : 26;
    if (ctx.calm)
      m.jumpTo({ center: [-96, 52], zoom: z0 + 0.35, pitch: 20, bearing: 0 });
    else
      m.jumpTo({
        center: [lerpLon(-102, -94, run), 66 - 20 * run],
        zoom: z0 + 0.5 * run + 0.12 * smooth(end),
        pitch: 8 + (deep - 8) * run,
        bearing: -14 + 18 * run,
      });
  }, !!data);

  useMapScene(
    (kit) => {
      if (!data) return;
      setProjection(kit.m, true);
      (kit.m as unknown as Map2).stop();
      const p = data.plunge;
      // The 3° grid smoothed 3× once, then each day painted once at low size.
      const F = 3;
      const g3 = {
        ...p,
        dlat: p.dlat / F,
        dlon: p.dlon / F,
        nx: p.nx * F,
        ny: (p.ny - 1) * F + 1,
      };
      const ts = p.days.map((d) => upsample(d.t, p.nx, p.ny, F, true).v);
      const LW = ctx.tier === "low" ? 270 : 400;
      const LH = ctx.tier === "low" ? 240 : 356;
      const lv = PLUNGE_LEVELS;
      const level = (t: number) => {
        let q = 0;
        while (q < lv.length - 1 && t > lv[q + 1]) q++;
        return q;
      };
      const halves = [-180, 0].map((lon0) => {
        const main = document.createElement("canvas");
        main.width = W;
        main.height = H;
        const id = `pp-${lon0 < 0 ? "w" : "e"}`;
        kit.src(id, {
          type: "canvas",
          canvas: main,
          animate: true,
          coordinates: [
            [lon0, N],
            [lon0 + 180, N],
            [lon0 + 180, S],
            [lon0, S],
          ],
        });
        kit.layer({
          id,
          type: "raster",
          source: id,
          paint: {
            "raster-opacity": 1,
            "raster-fade-duration": 0,
            "raster-resampling": "linear",
          },
        });
        const dayPics = ts.map((tv) => {
          const c = document.createElement("canvas");
          c.width = LW;
          c.height = LH;
          const g = c.getContext("2d")!;
          const img = g.createImageData(LW, LH);
          const T = new Float32Array(LW * LH);
          for (let r = 0; r < LH; r++) {
            const lat = rowLat(((r + 0.5) * H) / LH);
            for (let cc = 0; cc < LW; cc++)
              T[r * LW + cc] = sample(
                g3,
                tv,
                lat,
                lon0 + ((cc + 0.5) * 180) / LW,
                true,
              );
          }
          for (let r = 0; r < LH; r++)
            for (let cc = 0; cc < LW; cc++) {
              const t = T[r * LW + cc];
              const o = (r * LW + cc) * 4;
              if (!(t < 0)) continue;
              const q = level(t);
              const a = ramp[q];
              const b = ramp[Math.min(q + 1, lv.length - 1)];
              const uu =
                q < lv.length - 1
                  ? Math.max(0, Math.min(1, (t - lv[q]) / (lv[q + 1] - lv[q])))
                  : 0;
              // The leading edge (the 0°C and -12°C lines) glows as a soft bright band.
              const rim = Math.max(
                0,
                1 - Math.abs(t) / 1.3,
                1 - Math.abs(t + 12) / 1.3,
              );
              const deep = Math.min(1, -t / 30);
              const base = Math.min(0.84, 0.18 + deep * 0.68);
              img.data[o] = a[0] + (b[0] - a[0]) * uu + (240 - a[0]) * rim;
              img.data[o + 1] = a[1] + (b[1] - a[1]) * uu + (250 - a[1]) * rim;
              img.data[o + 2] = a[2] + (b[2] - a[2]) * uu + (255 - a[2]) * rim;
              img.data[o + 3] = Math.round(255 * (base + (0.95 - base) * rim));
            }
          g.putImageData(img, 0, 0);
          return c;
        });
        return { lon0, main, days: dayPics };
      });
      work.current = { halves };
      ctx.done();
      return () => {
        work.current = null;
        setProjection(kit.m, false);
      };
    },
    [data, ramp],
  );

  useEffect(() => {
    if (!data || !facts) return;
    ctx.title({
      kick: "Arctic air",
      title: "Polar|Plunge",
      sub: `GFS 850 mb cold air, the next ${days} days · ${facts.t}°C at the coldest`,
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, facts, days]);
  useEffect(() => {
    if (data === null) ctx.done();
    // ctx.done is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const panel = tvc(colors, "tv:vid:panel");
  const draw = (h: HudCtx) => {
    if (!data || !city || !facts) return;
    const { g, w, u } = h;
    const { f, i, j, k, end } = at(h.sec);
    const p = data.plunge;
    const tz = "America/Chicago";
    const t0 = Date.parse(p.days[0].valid);
    const t1 = Date.parse(p.days[days - 1].valid);
    const now = t0 + (t1 - t0) * (f / Math.max(1, days - 1));
    const out = 1 - smooth(end * 3);

    // Snow falling over everything, a touch heavier as the cold deepens.
    const sr = seeded(41);
    g.save();
    for (let q = 0; q < (ctx.tier === "low" ? 40 : 90); q++) {
      const x0 = sr() * w;
      const y0 = sr() * h.h;
      const sp = 30 + sr() * 70;
      const ph = sr() * 6.28;
      const x = (x0 + Math.sin(h.sec * 0.7 + ph) * 22 * u + w) % w;
      const y = (y0 + h.sec * sp * u) % h.h;
      g.globalAlpha = 0.25 + 0.45 * sr() * (0.4 + f / days);
      g.fillStyle = "#ffffff";
      g.beginPath();
      g.arc(x, y, (1 + sr() * 2.2) * u, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();

    // Frost creeping in from the edges.
    const frost = 0.12 + 0.28 * (f / Math.max(1, days - 1));
    const vg = g.createRadialGradient(
      w / 2,
      h.h / 2,
      Math.min(w, h.h) * 0.35,
      w / 2,
      h.h / 2,
      Math.max(w, h.h) * 0.75,
    );
    vg.addColorStop(0, alpha(ice, 0));
    vg.addColorStop(1, alpha(ice, frost));
    g.fillStyle = vg;
    g.fillRect(0, 0, w, h.h);

    // The map's tiles stop at 85°N: an ice cap covers the hole over the pole.
    const mp = ctx.map as unknown as Map2 | null;
    if (mp) {
      const ring: { x: number; y: number }[] = [];
      for (let lon = -180; lon < 180; lon += 6)
        ring.push(mp.project([lon, 84.6]));
      if (ring.every((q) => Number.isFinite(q.x) && Number.isFinite(q.y))) {
        const capC = hexOf(ramp[1]);
        g.save();
        g.beginPath();
        ring.forEach((q, n) => (n ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)));
        g.closePath();
        const cxp = ring.reduce((a2, q) => a2 + q.x, 0) / ring.length;
        const cyp = ring.reduce((a2, q) => a2 + q.y, 0) / ring.length;
        const rad = Math.max(
          ...ring.map((q) => Math.hypot(q.x - cxp, q.y - cyp)),
        );
        const cap = g.createRadialGradient(cxp, cyp, 0, cxp, cyp, rad);
        cap.addColorStop(0, "#f4f8ff");
        cap.addColorStop(0.55, alpha(ice, 0.95));
        cap.addColorStop(1, alpha(capC, 0.92));
        g.fillStyle = cap;
        g.shadowColor = ice;
        g.shadowBlur = 18 * u;
        g.fill();
        g.restore();
      }
    }

    // The polar vortex, turning (counterclockwise) where the 500 mb heights are lowest.
    const m = ctx.map as unknown as Map2 | null;
    if (m) {
      const a = facts.core[i];
      const b = facts.core[j];
      const lat = a.lat + (b.lat - a.lat) * k;
      const lon = lerpLon(a.lon, b.lon, k);
      const s = m.project([lon, lat]);
      if (Number.isFinite(s.x) && s.y > -50 && s.y < h.h + 50) {
        const r = (h.portrait ? 74 : 92) * u;
        spiral(h, s.x, s.y, r, -h.sec * 1.3, vortex, out * 0.95);
        g.save();
        g.globalAlpha = out;
        g.font = `700 ${15 * u}px ${h.font.mono}`;
        g.letterSpacing = `${2.2 * u}px`;
        const label = "POLAR VORTEX";
        const tw = g.measureText(label).width + 24 * u;
        glass(h, s.x - tw / 2, s.y + r * 0.7, tw, 34 * u, {
          edge: vortex,
          r: 17,
          a: 0.8,
        });
        g.fillStyle = "#ffffff";
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(label, s.x, s.y + r * 0.7 + 18 * u);
        g.restore();
      }
    }

    // The clock.
    const chipW = 340;
    g.save();
    g.globalAlpha = out;
    drawTimeChip(h, {
      x: w - (chipW + (h.portrait ? 32 : 40)) * u,
      y: h.portrait ? h.h * 0.205 : 40 * u,
      w: chipW,
      stamp: stamp(now, tz),
      p: f / Math.max(1, days - 1),
      ticks: dayTicks(t0, t1, tz),
      accent: ice,
      panel,
      tag: `DAY ${Math.round(f) + 1} OF ${days}`,
    });
    g.restore();

    // The city card: its afternoon high falling along the week's line.
    const his = city.days.map((d) => d.hi);
    const k0 = Math.floor(f);
    const k1 = Math.min(his.length - 1, k0 + 1);
    const hi = Math.round(his[k0] + (his[k1] - his[k0]) * (f - k0));
    const lowest = Math.min(...his);
    const lowDay = his.indexOf(lowest);
    const cw = (h.portrait ? 600 : 470) * u;
    const ch = 250 * u;
    const cx = h.portrait ? (w - cw) / 2 : 40 * u;
    const cy = h.portrait ? h.h * 0.5 : h.h - ch - 150 * u;
    const tone =
      hi <= 0 ? ramp[1] : hi <= 20 ? ramp[3] : hi <= 32 ? ramp[4] : ramp[5];
    const toneC = hexOf(tone);
    const inK = smooth((h.sec % (LEN + HOLD)) / 0.6);
    g.save();
    g.globalAlpha = out * inK;
    glass(h, cx, cy, cw, ch, { edge: toneC, glow: 26, a: 0.82 });
    g.textAlign = "left";
    g.textBaseline = "alphabetic";
    g.font = `700 ${15 * u}px ${h.font.mono}`;
    g.letterSpacing = `${2.4 * u}px`;
    g.fillStyle = alpha("#ffffff", 0.78);
    g.fillText(
      `${city.name.toUpperCase()} · AFTERNOON HIGH`,
      cx + 24 * u,
      cy + 38 * u,
    );
    g.letterSpacing = "0px";
    g.font = `800 ${118 * u}px ${h.font.display}`;
    g.shadowColor = toneC;
    g.shadowBlur = 26 * u;
    g.fillStyle = "#ffffff";
    g.fillText(`${hi}°`, cx + 20 * u, cy + 150 * u);
    g.shadowBlur = 0;
    const drop = his[0] - hi;
    g.font = `700 ${24 * u}px ${h.font.display}`;
    g.fillStyle = drop > 0 ? toneC : alpha("#ffffff", 0.8);
    g.fillText(
      drop > 0
        ? `▼ ${drop}° since day 1`
        : drop < 0
          ? `▲ ${-drop}° since day 1`
          : "steady",
      cx + 24 * u,
      cy + 192 * u,
    );
    g.font = `600 ${17 * u}px ${h.font.body}`;
    g.fillStyle = alpha("#ffffff", 0.72);
    g.fillText(
      `Coldest: ${lowest}° on ${dayName(p.days[lowDay].valid)}`,
      cx + 24 * u,
      cy + 224 * u,
    );
    // Sparkline
    const sx = cx + cw * 0.5;
    const sw = cw * 0.45;
    const sy = cy + 70 * u;
    const sh = 110 * u;
    const top = Math.max(...his);
    const span = Math.max(4, top - lowest);
    const px = (q: number) => sx + (q / Math.max(1, his.length - 1)) * sw;
    const py = (v: number) => sy + ((top - v) / span) * sh;
    g.lineWidth = 1 * u;
    g.strokeStyle = alpha("#ffffff", 0.14);
    for (let q = 0; q < his.length; q++) {
      g.beginPath();
      g.moveTo(px(q), sy - 6 * u);
      g.lineTo(px(q), sy + sh + 6 * u);
      g.stroke();
    }
    g.beginPath();
    his.forEach((v, q) =>
      q ? g.lineTo(px(q), py(v)) : g.moveTo(px(q), py(v)),
    );
    g.strokeStyle = alpha("#ffffff", 0.22);
    g.lineWidth = 2 * u;
    g.stroke();
    g.save();
    g.beginPath();
    g.rect(sx - 10 * u, sy - 20 * u, px(f) - sx + 10 * u, sh + 40 * u);
    g.clip();
    g.beginPath();
    his.forEach((v, q) =>
      q ? g.lineTo(px(q), py(v)) : g.moveTo(px(q), py(v)),
    );
    g.strokeStyle = toneC;
    g.lineWidth = 4 * u;
    g.shadowColor = toneC;
    g.shadowBlur = 12 * u;
    g.stroke();
    g.restore();
    const dx = px(f);
    const dy = py(his[k0] + (his[k1] - his[k0]) * (f - k0));
    g.beginPath();
    g.arc(dx, dy, 7 * u, 0, Math.PI * 2);
    g.fillStyle = "#ffffff";
    g.shadowColor = toneC;
    g.shadowBlur = 16 * u;
    g.fill();
    g.shadowBlur = 0;
    g.restore();

    // The coldest air over the lower 48, flagged once the clock reaches its day.
    const flag = smooth((f - facts.k + 0.6) / 0.6) * out;
    if (flag > 0.01 && !h.portrait) {
      const txt = `${facts.t}°C · ${facts.day.toUpperCase()}`;
      g.save();
      g.globalAlpha = flag;
      g.font = `800 ${34 * u}px ${h.font.display}`;
      const tw = Math.max(g.measureText(txt).width, 250 * u) + 44 * u;
      const bx = w - tw - 40 * u;
      const by = h.h - 210 * u;
      glass(h, bx, by, tw, 96 * u, { edge: ice, r: 20, a: 0.82 });
      g.textAlign = "left";
      g.font = `700 ${14 * u}px ${h.font.mono}`;
      g.letterSpacing = `${2 * u}px`;
      g.fillStyle = alpha("#ffffff", 0.75);
      g.fillText("COLDEST AIR, LOWER 48", bx + 22 * u, by + 32 * u);
      g.letterSpacing = "0px";
      g.font = `800 ${34 * u}px ${h.font.display}`;
      g.fillStyle = ice;
      g.fillText(txt, bx + 22 * u, by + 74 * u);
      g.restore();
    }

    // The end card: bright, big and clear.
    if (end > 0) {
      const e = smooth(end * 2.2);
      g.save();
      g.fillStyle = `rgba(2,5,12,${0.62 * e})`;
      g.fillRect(0, 0, w, h.h);
      const bw = Math.min(w - 60 * u, 860 * u);
      const bh = 330 * u;
      const bx = (w - bw) / 2;
      const by = (h.h - bh) / 2;
      g.globalAlpha = e;
      g.translate(0, (1 - e) * 30 * u);
      glass(h, bx, by, bw, bh, { edge: ice, glow: 40, r: 30, a: 0.9 });
      riseText(h, "BUNDLE UP", w / 2, by + 150 * u, Math.min(1, end * 2.4), {
        size: 124,
        color: "#ffffff",
        align: "center",
        glow: ice,
      });
      sweep(h, bx, by, bw, bh, (end - 0.3) / 0.5, {
        color: ice,
        a: 0.28,
        r: 30,
      });
      g.textAlign = "center";
      g.font = `700 ${30 * u}px ${h.font.display}`;
      g.fillStyle = ice;
      g.fillText(
        `${city.name} bottoms out at ${lowest}° on ${dayName(p.days[lowDay].valid)}`,
        w / 2,
        by + 210 * u,
      );
      g.font = `700 ${17 * u}px ${h.font.mono}`;
      g.letterSpacing = `${3 * u}px`;
      g.fillStyle = "#ffffff";
      g.fillText("WINTER CENTER · WEATHER.SSWX.SPACE", w / 2, by + 262 * u);
      g.letterSpacing = `${1.6 * u}px`;
      g.font = `600 ${13 * u}px ${h.font.mono}`;
      g.fillStyle = alpha("#ffffff", 0.7);
      g.fillText(
        `GFS RUN ${new Date(data.run)
          .toLocaleString("en-US", {
            month: "short",
            day: "numeric",
            hour: "numeric",
            timeZone: "UTC",
          })
          .toUpperCase()} UTC`,
        w / 2,
        by + 296 * u,
      );
      g.restore();
    }
  };

  if (data === null)
    return (
      <p className={sc.note}>
        The GFS cold air fields are being built. They refresh twice a day.
      </p>
    );
  if (!data || !city) return null;
  return (
    <>
      <Hud draw={draw} />
      <LegendCard
        title="Air at 850 mb (about 5,000 ft), °C"
        items={PLUNGE_LEVELS.map((l, q) => ({
          label: `${l}`,
          color: `rgb(${ramp[q].join(",")})`,
        }))}
        foot="GFS model · lines ride the cold air's wind · bright rims mark 0°C and -12°C"
      />
    </>
  );
}
