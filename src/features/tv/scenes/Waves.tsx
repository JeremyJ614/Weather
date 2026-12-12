"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { M_TO_FT, SEAS, WAVE_RAMP, parseBox, zoneOfBox } from "@/lib/map/seas";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useMapScene, useScene } from "../core";
import {
  Hud,
  alpha,
  dayTicks,
  drawTimeChip,
  ease,
  rr,
  stamp,
  useClipLoop,
  type HudCtx,
} from "./video/clip";
import { useDone } from "./PlaceKit";
import { stage } from "./video/kit";
import { makeSea } from "./video/sea3d";
import sc from "./Scenes.module.css";

/**
 * Video 4, the wave forecast (Jay's Social Corner): the significant wave height the WaveWatch III
 * global model forecasts (University of Hawaii / PacIOOS, driven by NOAA's GFS winds), laid over a
 * stretch of ocean and played forward in time, with arrows for the way the waves travel, a clock
 * chip, the biggest wave in view climbing and falling, and the peak held at the end. The grid is
 * half a degree: it is drawn smoothly between its points and hidden over land. Numbers are the
 * model's, labeled as such.
 */
type Grid = {
  t: number[];
  nx: number;
  ny: number;
  lat0: number;
  lat1: number;
  lon0: number;
  lon1: number;
  h: string;
  d: string;
};

const INTRO = 1.2;
const RUN = 10.5;
const HOLD = 4.3;
export const WAVE_CLIP = INTRO + RUN + HOLD;
const NONE = 65535;

const b64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const mercY = (lat: number) =>
  Math.log(
    Math.tan(Math.PI / 4 + (Math.max(-85, Math.min(85, lat)) * Math.PI) / 360),
  );
const unY = (y: number) =>
  ((2 * Math.atan(Math.exp(y)) - Math.PI / 2) * 180) / Math.PI;

/** The model's grid turned into pictures: one smooth field per time, and what the arrows and peak need. */
function build(g: Grid, tier: string) {
  const { nx, ny, t } = g;
  const dx = nx > 1 ? (g.lon1 - g.lon0) / (nx - 1) : 0.5;
  const dy = ny > 1 ? (g.lat1 - g.lat0) / (ny - 1) : 0.5;
  const h = b64(g.h);
  const d = b64(g.d);
  const per = nx * ny;
  // The picture covers the grid's cells edge to edge, in the map's own (Mercator) space.
  const w = g.lon0 - dx / 2;
  const e = g.lon1 + dx / 2;
  const s = Math.max(-84, g.lat0 - dy / 2);
  const n = Math.min(84, g.lat1 + dy / 2);
  const up = tier === "low" ? 3 : 4;
  const W = Math.min(tier === "low" ? 700 : 1000, nx * up);
  const my0 = mercY(s);
  const my1 = mercY(n);
  const H = Math.max(
    40,
    Math.round((W * (my1 - my0)) / (((e - w) * Math.PI) / 180)),
  );
  const N = W * H;
  // Where each picture pixel sits among the four grid points around it.
  const base = new Int32Array(N);
  const right = new Uint8Array(N);
  const down = new Int32Array(N);
  const fx = new Float32Array(N);
  const fy = new Float32Array(N);
  for (let py = 0; py < H; py++) {
    const lat = unY(my1 - ((py + 0.5) / H) * (my1 - my0));
    const gy = Math.min(ny - 1, Math.max(0, (lat - g.lat0) / dy));
    const j = Math.min(ny - 2, Math.floor(gy));
    for (let px = 0; px < W; px++) {
      const lon = w + ((px + 0.5) / W) * (e - w);
      const gx = Math.min(nx - 1, Math.max(0, (lon - g.lon0) / dx));
      const i = Math.min(nx - 2, Math.floor(gx));
      const p = py * W + px;
      base[p] = Math.max(0, j) * nx + Math.max(0, i);
      right[p] = nx > 1 ? 1 : 0;
      down[p] = ny > 1 ? nx : 0;
      fx[p] = nx > 1 ? gx - Math.max(0, i) : 0;
      fy[p] = ny > 1 ? gy - Math.max(0, j) : 0;
    }
  }
  // One smooth field per time, in hundredths of a meter; none over land.
  const fields = t.map((_, f) => {
    const o = f * per;
    const out = new Uint16Array(N);
    for (let p = 0; p < N; p++) {
      const b = o + base[p];
      const v = [
        h[b],
        h[b + right[p]],
        h[b + down[p]],
        h[b + right[p] + down[p]],
      ];
      const x = fx[p];
      const y = fy[p];
      const k = [(1 - x) * (1 - y), x * (1 - y), (1 - x) * y, x * y];
      let sum = 0;
      let ws = 0;
      for (let q = 0; q < 4; q++)
        if (v[q] < 255) {
          sum += v[q] * k[q];
          ws += k[q];
        }
      // A point the land touches keeps its half-cell of sea; deeper in, nothing.
      out[p] = ws < 0.5 ? NONE : Math.round((sum / ws) * 10);
    }
    return out;
  });
  const peaks = t.map((_, f) => {
    let best = -1;
    let at = 0;
    for (let q = 0; q < per; q++) {
      const v = h[f * per + q];
      if (v < 255 && v > best) {
        best = v;
        at = q;
      }
    }
    return {
      v: Math.max(0, best) / 10,
      lon: g.lon0 + (at % nx) * dx,
      lat: g.lat0 + Math.floor(at / nx) * dy,
    };
  });
  return {
    t,
    W,
    H,
    box: [w, s, e, n] as [number, number, number, number],
    nx,
    ny,
    dx,
    dy,
    h,
    d,
    per,
    fields,
    peaks,
  };
}
type Built = ReturnType<typeof build>;

/** The color for each hundredth of a meter up to 15 m, blended smoothly between the ramp's colors. */
function lut(colors: Record<string, string>) {
  const rgb = WAVE_RAMP.map(([, c], i) => {
    const hex = tvc(colors, `tv:wave:${i}`) || c;
    const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(hex.trim());
    return m
      ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)]
      : [0, 0, 0];
  });
  const out = new Uint32Array(1501);
  for (let i = 0; i <= 1500; i++) {
    const m = i / 100;
    let k = WAVE_RAMP.length - 1;
    while (k > 0 && m < WAVE_RAMP[k][0]) k--;
    const a = rgb[k];
    const b = rgb[Math.min(k + 1, rgb.length - 1)];
    const lo = WAVE_RAMP[k][0];
    const hi = WAVE_RAMP[Math.min(k + 1, WAVE_RAMP.length - 1)][0];
    const q = hi > lo ? Math.min(1, (m - lo) / (hi - lo)) : 0;
    const c = a.map((v, j) => Math.round(v + (b[j] - v) * q));
    // Little-endian RGBA; calm sea is a little see-through.
    const al = Math.round(255 * Math.min(0.92, 0.55 + m * 0.2));
    out[i] = (al << 24) | (c[2] << 16) | (c[1] << 8) | c[0];
  }
  return out;
}

export default function Waves({ three = false }: { three?: boolean }) {
  const ctx = useScene();
  const colors = useColors();
  const sea = SEAS.find((s) => s.id === ctx.opt.sea) ?? SEAS[0];
  const typed = parseBox(String(ctx.opt.box ?? ""));
  const box = typed ?? sea.box;
  const name = typed ? "Your area" : sea.name;
  const tz = typed ? zoneOfBox(typed) : sea.tz;
  const span = Math.min(120, Math.max(12, Number(ctx.opt.span) || 48));
  const metric = ctx.opt.unit === "m";
  // The sea is fetched wider than the picture frames it, so no edge of the data shows mid-ocean.
  const boxKey = box.join(",");
  const reach = useMemo(() => {
    const [w, s, e, n] = boxKey.split(",").map(Number);
    // More to the west and south, where the panels sit and the camera shows the most extra sea.
    const lonE = Math.min(Math.max(8, (e - w) * 0.35), (100 - (e - w)) / 3);
    const lonW = Math.min(Math.max(8, (e - w) * 0.7), 100 - (e - w) - lonE);
    const latN = Math.min(Math.max(6, (n - s) * 0.3), (70 - (n - s)) / 3);
    const latS = Math.min(Math.max(6, (n - s) * 0.6), 70 - (n - s) - latN);
    return [
      Math.max(-179.5, w - lonW),
      Math.max(-77, s - latS),
      Math.min(180, e + lonE),
      Math.min(77, n + latN),
    ].map((x) => Math.round(x * 2) / 2);
  }, [boxKey]);
  const [t0] = useState(() => Math.floor(Date.now() / 3_600_000) * 3_600_000);
  const { data: grid, failed } = useFeed<Grid>(
    `/api/maps/waves?box=${reach.join(",")}&hours=${span}&t0=${t0}`,
    1_800_000,
  );
  const built = useMemo<Built | null>(
    () => (grid && grid.t.length > 2 ? build(grid, ctx.tier) : null),
    [grid, ctx.tier],
  );
  const ramp = useMemo(() => lut(colors), [colors]);
  // The 3D version: the same forecast as a mesh that rises with the wave height.
  const ocean = useMemo(
    () =>
      three && built ? makeSea(built, ctx.tier === "low" ? 68 : 104) : null,
    [three, built, ctx.tier],
  );
  useDone(three && !!ocean);

  const dc = useRef<HTMLCanvasElement | null>(null);
  const at = (sec: number) => {
    const n = built?.t.length ?? 1;
    const p = Math.min(1, Math.max(0, ((sec % WAVE_CLIP) - INTRO) / RUN));
    const f = p * (n - 1);
    const i = Math.min(Math.floor(f), Math.max(0, n - 2));
    return { p, i, k: f - i };
  };

  // The sea, painted from the two forecast times the clock sits between.
  const img = useRef<ImageData | null>(null);
  useClipLoop((sec) => {
    const c = dc.current;
    if (!c || !built || !img.current) return;
    const { i, k } = at(sec);
    const A = built.fields[i];
    const B = built.fields[Math.min(i + 1, built.fields.length - 1)];
    const px = new Uint32Array(img.current.data.buffer);
    for (let p = 0; p < px.length; p++) {
      const a = A[p];
      const b = B[p];
      if (a === NONE && b === NONE) px[p] = 0;
      else {
        const va = a === NONE ? b : a;
        const vb = b === NONE ? a : b;
        px[p] = ramp[Math.min(1500, Math.round(va + (vb - va) * k))];
      }
    }
    c.getContext("2d")!.putImageData(img.current, 0, 0);
  }, !!built && !three);

  useMapScene(
    (kit) => {
      if (!built || three) return;
      const c = document.createElement("canvas");
      c.width = built.W;
      c.height = built.H;
      dc.current = c;
      img.current = c.getContext("2d")!.createImageData(built.W, built.H);
      const [w, s, e, n] = built.box;
      kit.src("wv-data", {
        type: "canvas",
        canvas: c,
        animate: true,
        coordinates: [
          [w, n],
          [e, n],
          [e, s],
          [w, s],
        ],
      });
      kit.layer({
        id: "wv-data",
        type: "raster",
        source: "wv-data",
        paint: {
          "raster-opacity": 0.94,
          "raster-fade-duration": 0,
          "raster-resampling": "linear",
        },
      });
      const cv = ctx.map?.getCanvas();
      const wide = cv ? cv.clientWidth / cv.clientHeight > 1.25 : !ctx.portrait;
      const cam = kit.fit(
        box,
        wide
          ? { top: 0.2, bottom: 0.08, left: 0.4, right: 0.03 }
          : { top: 0.2, bottom: 0.44, left: 0.03, right: 0.03 },
      );
      kit.shot(cam, { ...cam, zoom: cam.zoom + 0.06 });
      ctx.done();
      return () => {
        dc.current = null;
        img.current = null;
      };
    },
    [built, three],
  );

  useEffect(() => {
    ctx.title({
      kick: three ? "Wave forecast in 3D" : "Wave forecast",
      title: `${name.replace(/^the /, "The ")}|${three ? "3D Wave Forecast" : "Wave Forecast"}`,
      sub: `WaveWatch III model, the next ${built ? Math.round((built.t[built.t.length - 1] - built.t[0]) / 3_600_000) : span} hours`,
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, built, span, three]);
  useEffect(() => {
    if (failed) ctx.done();
    // ctx.done is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [failed]);

  const unit = (m: number) => (metric ? m : m * M_TO_FT);
  const label = (m: number) =>
    metric ? `${m.toFixed(1)}` : `${Math.round(m * M_TO_FT)}`;
  const rampColor = (m: number) =>
    tvc(
      colors,
      `tv:wave:${WAVE_RAMP.reduce((k, [x], i) => (m >= x ? i : k), 0)}`,
    );

  const draw = (h: HudCtx) => {
    if (!built) return;
    const { g, w, u } = h;
    const sec = h.sec % WAVE_CLIP;
    const { p, i, k } = at(sec);
    const j = Math.min(i + 1, built.t.length - 1);
    const t0m = built.t[0];
    const t1m = built.t[built.t.length - 1];
    const now = t0m + (t1m - t0m) * p;
    const accent = tvc(colors, "tv:vid:edge");
    const panel = tvc(colors, "tv:vid:panel");
    const total = tvc(colors, "tv:vid:total");
    const wide = w / h.h > 1.25;
    const m = ctx.map as unknown as {
      project: (l: [number, number]) => { x: number; y: number };
    } | null;

    // The 3D sea, under everything else.
    if (three && ocean) {
      stage(h, accent);
      const g2 = h.g;
      const tt = sec / WAVE_CLIP;
      const top = Math.max(4, ...built.peaks.map((q) => q.v));
      const pk = built.peaks[k < 0.5 ? i : j];
      const ph0 = wide ? 0 : 480 * u;
      const rect: [number, number, number, number] = wide
        ? [w * 0.4, h.h * 0.16, w - 36 * u, h.h - 56 * u]
        : [24 * u, h.h * 0.2, w - 24 * u, h.h - 40 * u - ph0 - 56 * u];
      ocean.draw({
        g: g2,
        rect,
        sec,
        i,
        k,
        yaw: -0.5 + 0.85 * ease(Math.min(1, tt)),
        pitch: 0.92 - 0.3 * ease(Math.min(1, tt)),
        zs: 0.12 / top,
        fade: ease(Math.min(1, sec / 1.1)),
        u,
        peak: pk,
        ramp,
        edge: alpha(accent, 0.8),
      });
      g2.save();
      g2.globalAlpha = 0.6 * ease(Math.min(1, sec / 1.1));
      g2.font = `600 ${12 * u}px ${h.font.mono}`;
      g2.letterSpacing = `${1.2 * u}px`;
      g2.fillStyle = alpha(h.ink, 0.75);
      g2.textAlign = "right";
      g2.textBaseline = "alphabetic";
      g2.fillText(
        "HEIGHT EXAGGERATED · SMALL RIPPLES ARE FOR LOOK ONLY",
        rect[2],
        rect[3] + 28 * u,
      );
      g2.restore();
    }

    // Chip.
    const chipW = 340;
    const chipX = wide ? w - (chipW + 40) * u : w - (chipW + 32) * u;
    const chipY = wide ? 40 * u : h.h * 0.205;
    drawTimeChip(h, {
      x: chipX,
      y: chipY,
      w: chipW,
      stamp: stamp(now, tz),
      p,
      ticks: dayTicks(t0m, t1m, tz),
      accent,
      panel,
      tag: "FORECAST",
    });

    // Arrows: the way the waves travel, where they are big enough to matter.
    const peakNow =
      built.peaks[i].v + (built.peaks[j].v - built.peaks[i].v) * k;
    if (m && !three) {
      const step = Math.max(2, Math.min(6, Math.round(built.nx / 15)));
      g.save();
      g.lineCap = "round";
      g.lineJoin = "round";
      for (let gy = Math.floor(step / 2); gy < built.ny; gy += step)
        for (let gx = Math.floor(step / 2); gx < built.nx; gx += step) {
          const q = gy * built.nx + gx;
          const ha = built.h[i * built.per + q];
          const hb = built.h[j * built.per + q];
          if (ha === 255 || hb === 255) continue;
          const hv = (ha + (hb - ha) * k) / 10;
          if (hv < 0.8) continue;
          const da = (built.d[i * built.per + q] * 360) / 254;
          const db = (built.d[j * built.per + q] * 360) / 254;
          // Blend the two directions as vectors, so 359 and 1 meet at 0.
          const ra = (da * Math.PI) / 180;
          const rb = (db * Math.PI) / 180;
          const vx = Math.sin(ra) * (1 - k) + Math.sin(rb) * k;
          const vy = Math.cos(ra) * (1 - k) + Math.cos(rb) * k;
          // `d` is where the waves come from; they travel the other way.
          const ang = Math.atan2(vx, vy) + Math.PI;
          const s = m.project([
            built.box[0] + built.dx / 2 + gx * built.dx,
            built.box[1] + built.dy / 2 + gy * built.dy,
          ]);
          const len = (15 + Math.min(hv, 10) * 2.4) * u;
          const dxp = Math.sin(ang) * len;
          const dyp = -Math.cos(ang) * len;
          const x0 = s.x - dxp / 2;
          const y0 = s.y - dyp / 2;
          const x1 = s.x + dxp / 2;
          const y1 = s.y + dyp / 2;
          const hd = 7 * u;
          g.beginPath();
          g.moveTo(x0, y0);
          g.lineTo(x1, y1);
          g.moveTo(
            x1 - Math.sin(ang - 0.5) * hd,
            y1 + Math.cos(ang - 0.5) * hd,
          );
          g.lineTo(x1, y1);
          g.lineTo(
            x1 - Math.sin(ang + 0.5) * hd,
            y1 + Math.cos(ang + 0.5) * hd,
          );
          g.lineWidth = 3.6 * u;
          g.strokeStyle = "rgba(2,4,10,0.55)";
          g.stroke();
          g.lineWidth = 2 * u;
          g.strokeStyle = `rgba(255,255,255,${Math.min(0.85, 0.35 + hv * 0.07)})`;
          g.stroke();
        }
      g.restore();
      // A ring on the biggest water in view.
      const near = built.peaks[k < 0.5 ? i : j];
      const s = m.project([near.lon, near.lat]);
      const beat = (sec * 0.9) % 1;
      g.beginPath();
      g.arc(s.x, s.y, (12 + 34 * ease(beat)) * u, 0, Math.PI * 2);
      g.lineWidth = 3 * u;
      g.strokeStyle = alpha("#ffffff", 0.9 * (1 - beat));
      g.stroke();
      g.beginPath();
      g.arc(s.x, s.y, 7 * u, 0, Math.PI * 2);
      g.fillStyle = "#fff";
      g.fill();
    }

    // The panel: the biggest wave in view, how it changes over the days, the colors.
    const px = wide ? 40 * u : 28 * u;
    const pw = wide ? 700 * u : w - 56 * u;
    const ph = wide ? Math.min(h.h * 0.7, 720 * u) : 480 * u;
    const py = wide ? h.h * 0.27 : h.h - 40 * u - ph;
    g.save();
    g.globalAlpha = ease(Math.min(1, sec / 0.7));
    rr(g, px, py, pw, ph, 28 * u);
    g.fillStyle = alpha(panel, 0.88);
    g.fill();
    g.lineWidth = 1.5 * u;
    g.strokeStyle = alpha(rampColor(peakNow), 0.7);
    g.stroke();
    g.textBaseline = "alphabetic";
    g.textAlign = "left";
    g.font = `700 ${18 * u}px ${h.font.mono}`;
    g.letterSpacing = `${3 * u}px`;
    g.fillStyle = rampColor(peakNow);
    g.fillText("BIGGEST WAVES IN VIEW", px + 26 * u, py + 42 * u);
    g.textAlign = "right";
    g.fillStyle = alpha(h.ink, 0.7);
    g.fillText(name.toUpperCase(), px + pw - 26 * u, py + 42 * u);
    g.textAlign = "left";
    g.letterSpacing = "0px";

    const size = (wide ? 220 : 160) * u;
    const nx = px + 26 * u;
    const ny = py + (wide ? 270 : 190) * u;
    g.font = `800 ${size}px ${h.font.display}`;
    g.lineJoin = "round";
    g.lineWidth = size * 0.05;
    g.strokeStyle = "rgba(2,4,10,0.85)";
    const txt = label(peakNow);
    g.strokeText(txt, nx, ny);
    g.fillStyle = rampColor(peakNow);
    g.fillText(txt, nx, ny);
    const numW = g.measureText(txt).width;
    g.font = `800 ${size * 0.34}px ${h.font.display}`;
    g.fillStyle = alpha(h.ink, 0.9);
    g.fillText(metric ? "M" : "FT", nx + numW + 14 * u, ny);
    g.font = `700 ${size * 0.16}px ${h.font.mono}`;
    g.fillStyle = alpha(h.ink, 0.6);
    g.fillText(
      metric
        ? `${Math.round(peakNow * M_TO_FT)} FT`
        : `${peakNow.toFixed(1)} M`,
      nx + numW + 14 * u,
      ny - size * 0.42,
    );

    // A column for each forecast time: the biggest wave then. The one the clock is at stands out.
    const nF = built.t.length;
    const top = Math.max(3, ...built.peaks.map((q) => q.v));
    const bx0 = px + 26 * u;
    const bw0 = pw - 52 * u;
    const bh = (wide ? 150 : 100) * u;
    const by0 = py + ph - (wide ? 150 : 130) * u;
    const col = bw0 / nF;
    const cur = Math.round(p * (nF - 1));
    built.peaks.forEach((q, f) => {
      const x = bx0 + col * f + col * 0.15;
      const bw = col * 0.7;
      const hh = Math.max(3 * u, (q.v / top) * bh);
      rr(g, x, by0 - hh, bw, hh, Math.min(5 * u, bw / 2));
      g.fillStyle = alpha(
        rampColor(q.v),
        f === cur && p < 1 ? 1 : f <= cur ? 0.85 : 0.3,
      );
      g.fill();
    });
    g.font = `700 ${12 * u}px ${h.font.mono}`;
    g.textAlign = "center";
    g.fillStyle = alpha(h.ink, 0.6);
    for (const tk of dayTicks(t0m, t1m, tz)) {
      const x = bx0 + bw0 * tk.p;
      g.fillRect(x - 0.75 * u, by0 + 4 * u, 1.5 * u, 8 * u);
      g.fillText(tk.label, x, by0 + 26 * u);
    }
    g.textAlign = "left";

    // The colors.
    const lx = px + 26 * u;
    const lw = pw - 52 * u;
    const ly = py + ph - 82 * u;
    const seg = lw / WAVE_RAMP.length;
    WAVE_RAMP.forEach((_, q) => {
      rr(g, lx + seg * q + 1.5 * u, ly, seg - 3 * u, 14 * u, 7 * u);
      g.fillStyle = tvc(colors, `tv:wave:${q}`);
      g.fill();
    });
    g.font = `700 ${12 * u}px ${h.font.mono}`;
    g.textAlign = "center";
    g.fillStyle = alpha(h.ink, 0.7);
    WAVE_RAMP.forEach(([mm], q) => {
      if (q % 2 === 1 || q === 0) return;
      g.fillText(
        `${metric ? mm : Math.round(unit(mm))}`,
        lx + seg * q,
        ly + 34 * u,
      );
    });
    g.textAlign = "left";
    g.font = `600 ${12 * u}px ${h.font.mono}`;
    g.letterSpacing = `${1.2 * u}px`;
    g.fillStyle = alpha(h.ink, 0.5);
    const unitWord = metric ? "METERS" : "FEET";
    const room = pw - 52 * u;
    const text =
      [
        `SIGNIFICANT WAVE HEIGHT, ${unitWord} · WAVEWATCH III MODEL (UNIV. OF HAWAII, PACIOOS), NOAA GFS WINDS`,
        `SIGNIFICANT WAVE HEIGHT, ${unitWord} · WAVEWATCH III MODEL, UH PACIOOS`,
        `WAVE HEIGHT, ${unitWord} · WAVEWATCH III MODEL`,
      ].find((t) => g.measureText(t).width <= room) ?? `WAVEWATCH III MODEL`;
    g.fillText(text, px + 26 * u, py + ph - 16 * u);
    g.letterSpacing = "0px";
    g.restore();

    // The last picture: the biggest wave of the whole forecast, and when.
    const fin = Math.min(1, Math.max(0, sec - (INTRO + RUN)) / 0.8);
    if (fin > 0) {
      const best = built.peaks.reduce(
        (a, q, f) => (q.v > built.peaks[a].v ? f : a),
        0,
      );
      const text = `PEAK  ${label(built.peaks[best].v)} ${metric ? "M" : "FT"}  ${stamp(built.t[best], tz).day} ${stamp(built.t[best], tz).time}`;
      g.save();
      g.globalAlpha = fin;
      g.font = `800 ${34 * u}px ${h.font.display}`;
      const bw = g.measureText(text).width + 44 * u;
      const bx = wide ? w - 40 * u - bw : (w - bw) / 2;
      const by = wide ? chipY + 160 * u : py - 80 * u;
      rr(g, Math.max(10 * u, bx), by, bw, 62 * u, 31 * u);
      g.fillStyle = alpha(panel, 0.92);
      g.fill();
      g.lineWidth = 2.5 * u;
      g.strokeStyle = total;
      g.stroke();
      g.textBaseline = "middle";
      g.textAlign = "left";
      g.fillStyle = total;
      g.fillText(text, Math.max(10 * u, bx) + 22 * u, by + 33 * u);
      g.restore();
    }
  };

  if (failed)
    return (
      <p className={sc.note}>The wave model isn&apos;t answering right now</p>
    );
  if (!built) return <p className={sc.note}>Reading the wave forecast</p>;
  return <Hud draw={draw} />;
}
