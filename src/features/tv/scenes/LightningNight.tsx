"use client";

import { useEffect, useMemo } from "react";
import { pick } from "@/lib/colors/registry";
import { activityOf } from "@/lib/lightning/loop";
import { LT_BANDS, ltBand } from "@/lib/lightning/style";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useScene } from "../core";
import { Empty, useDone } from "./PlaceKit";
import { Hud, alpha, lift, rr, stamp, type HudCtx } from "./video/clip";
import {
  drawLand,
  fitFrame,
  into,
  onFrame,
  plate,
  splitStage,
  stage,
  tag,
  title,
  useLand,
  type Box,
  type Frame,
} from "./video/kit";
import { tzForLon } from "./video/zone";

/**
 * Lightning Night (Jay's Social Corner, upgrade list Z2 12): the last few hours of lightning over
 * the lower 48 as a time lapse on a dark map, from NOAA's 15-minute strike density frames. The
 * lit cells glow in the lightning colors (light to extreme), sparks flash where it struck hardest,
 * the area with lightning counts up and charts as the hours play, and the last beat rates the
 * night and marks the worst places.
 */
export const LIGHTNING_NIGHT_CLIP = 16;
const INTRO = 0.6;
const T0 = 1.2;
const T1 = 12.6;
const SPOTS_AT = 11.9;

type Resp = {
  box: [number, number, number, number];
  w: number;
  h: number;
  frames: { t: string; area: number; c: number[] }[];
  hotspots: {
    lat: number;
    lon: number;
    peak: number;
    score: number;
    place: string;
  }[];
};
type Cell = { x: number; y: number; c: number };

const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
const rnd = (s: number) => {
  const v = Math.sin(s * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const bandIdx = (cls: number) =>
  LT_BANDS.findIndex((b) => b.key === ltBand(cls).key);

function sprite(color: string): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 64;
  const q = cv.getContext("2d");
  if (q) {
    const g = q.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, alpha(color, 1));
    g.addColorStop(0.3, alpha(color, 0.6));
    g.addColorStop(1, alpha(color, 0));
    q.fillStyle = g;
    q.fillRect(0, 0, 64, 64);
  }
  return cv;
}

type Built = NonNullable<ReturnType<typeof useBuilt>>;
const layerCache = new WeakMap<
  object,
  { key: string; cv: HTMLCanvasElement[] }
>();

/** One glow picture per frame, made once for the map's size and laid on, two at a time, each tick. */
function layersFor(
  h: HudCtx,
  f: Frame,
  map: Box,
  built: Built,
  bands: string[],
): HTMLCanvasElement[] {
  const key = `${Math.round(map.w)}x${Math.round(map.h)}|${f.k.toFixed(3)}|${bands.join()}`;
  const hit = layerCache.get(built);
  if (hit && hit.key === key) return hit.cv;
  const u = h.u;
  const sprites = bands.map(sprite);
  const cv = built.frames.map((fr) => {
    const c = document.createElement("canvas");
    c.width = Math.ceil(map.w);
    c.height = Math.ceil(map.h);
    const q = c.getContext("2d");
    if (!q) return c;
    q.globalCompositeOperation = "lighter";
    for (const cell of fr.cells) {
      const x = f.x + cell.x * f.k - map.x;
      const y = f.y + cell.y * f.k - map.y;
      const r = (3.6 + cell.c * 0.44) * u;
      q.globalAlpha = Math.min(1, 0.3 + cell.c * 0.045);
      q.drawImage(sprites[bandIdx(cell.c)], x - r, y - r, 2 * r, 2 * r);
      if (cell.c >= 7) {
        q.globalAlpha = 0.55;
        q.fillStyle = "#ffffff";
        q.fillRect(x - 1.2 * u, y - 1.2 * u, 2.4 * u, 2.4 * u);
      }
    }
    return c;
  });
  layerCache.set(built, { key, cv });
  return cv;
}

function useBuilt(data: Resp | null, ready: boolean) {
  return useMemo(() => {
    if (!data || !ready) return null;
    const unit: Frame = { x: 0, y: 0, k: 1 };
    const [bw, bs, , bn] = data.box;
    const dLon = (data.box[2] - bw) / data.w;
    const dLat = (bn - bs) / data.h;
    const frames = data.frames.map((fr) => {
      const cells: Cell[] = [];
      for (let i = 0; i + 1 < fr.c.length; i += 2) {
        const idx = fr.c[i];
        const lon = bw + ((idx % data.w) + 0.5) * dLon;
        const lat = bn - (Math.floor(idx / data.w) + 0.5) * dLat;
        const [x, y] = onFrame(unit, lon, lat);
        cells.push({ x, y, c: fr.c[i + 1] });
      }
      // Where the sparks fly: the strongest cells, or the strongest few there are.
      const strong = cells.filter((c) => c.c >= 5);
      const hot = strong.length
        ? strong
        : [...cells].sort((a, b) => b.c - a.c).slice(0, 30);
      return { t: Date.parse(fr.t), area: fr.area, cells, hot };
    });
    let peakArea = 0;
    let peakAt = 0;
    let peakClass = -1;
    frames.forEach((fr, i) => {
      if (fr.area > peakArea) {
        peakArea = fr.area;
        peakAt = i;
      }
      for (const c of fr.cells) if (c.c > peakClass) peakClass = c.c;
    });
    const spots = data.hotspots.map((s) => ({
      ...s,
      p: onFrame(unit, s.lon, s.lat),
    }));
    return {
      frames,
      peakArea,
      peakAt,
      peakClass,
      spots,
      tz: tzForLon(spots.length ? spots[0].lon : -95),
    };
  }, [data, ready]);
}

export default function LightningNight() {
  const ctx = useScene();
  const colors = useColors();
  const { land, failed: noLand } = useLand();
  const feed = useFeed<Resp>("/api/lightning/loop", 600_000);
  const data = feed.data;
  const built = useBuilt(data, !!land);
  const bad = feed.failed || noLand;
  useDone(!!built || bad);

  useEffect(() => {
    if (!built) return;
    ctx.title({
      kick: "NOAA lightning detection",
      title: "Lightning|Night",
      sub: "The last few hours of lightning over the lower 48, in 15 minute frames",
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [built]);

  if (!land || !built)
    return bad ? (
      <Empty
        title="No lightning picture"
        text="NOAA's lightning detection frames could not be read just now."
      />
    ) : null;

  const accent = tvc(colors, "tv:vid:edge");
  const panel = tvc(colors, "tv:vid:panel");
  const flash = tvc(colors, "tv:vl:flash");
  const bandCol = LT_BANDS.map((b) => pick(colors, `lt:${b.key}`, b.color));
  const toneCol = {
    quiet: tvc(colors, "tv:vl:quiet"),
    active: tvc(colors, "tv:vl:active"),
    busy: tvc(colors, "tv:vl:busy"),
    electric: tvc(colors, "tv:vl:electric"),
  };
  const fr = built.frames;
  const n = fr.length;
  const rating = activityOf(built.peakArea);
  const spanMin = Math.round((fr[n - 1].t - fr[0].t) / 60_000) + 15;
  const spanText = `${Math.floor(spanMin / 60)}H ${spanMin % 60}M`.replace(
    " 0M",
    "",
  );
  const peakBand = built.peakClass >= 0 ? ltBand(built.peakClass) : null;
  const areaMax = Math.max(1, built.peakArea);

  const draw = (h: HudCtx) => {
    const { g, u, sec } = h;
    stage(h, accent);
    const { map, side } = splitStage(h, 1.6);
    const f = fitFrame(map, land.box);
    const intro = into(sec, 0, INTRO + 0.3);

    // Where we are in the hours.
    const p = Math.min(1, Math.max(0, (sec - T0) / (T1 - T0)));
    const fi = n < 2 ? 0 : p * (n - 1);
    const i0 = Math.floor(fi);
    const i1 = Math.min(n - 1, i0 + 1);
    const k = fi - i0;
    const nowMs = fr[i0].t + (fr[i1].t - fr[i0].t) * k;
    const areaNow = fr[i0].area + (fr[i1].area - fr[i0].area) * k;

    // ----- the night map
    g.save();
    g.globalAlpha = intro;
    rr(g, map.x, map.y, map.w, map.h, 26 * u);
    const bg = g.createLinearGradient(0, map.y, 0, map.y + map.h);
    bg.addColorStop(0, "rgba(5,9,20,0.96)");
    bg.addColorStop(1, "rgba(2,4,10,0.96)");
    g.fillStyle = bg;
    g.fill();
    g.save();
    g.clip();
    drawLand(h, f, land, {
      fill: "rgba(120,150,200,0.08)",
      line: "rgba(190,215,255,0.26)",
    });

    const layers = layersFor(h, f, map, built, bandCol);
    const vis = into(sec, 0.8, 0.8);
    g.save();
    g.globalCompositeOperation = "lighter";
    g.globalAlpha = intro * vis * (1 - k);
    g.drawImage(layers[i0], map.x, map.y, map.w, map.h);
    if (i1 !== i0) {
      g.globalAlpha = intro * vis * k;
      g.drawImage(layers[i1], map.x, map.y, map.w, map.h);
    }
    g.restore();

    // Sparks: short flashes where it struck hardest, each on its own beat so the picture never strobes.
    const pool = fr[Math.round(fi)].hot;
    if (pool.length && vis > 0) {
      const rate = 8;
      const tick = sec * rate;
      const base = Math.floor(tick);
      const ph = tick - base;
      const sparks = Math.min(42, pool.length * 2);
      g.save();
      g.globalCompositeOperation = "lighter";
      g.lineJoin = "round";
      for (let q = 0; q < sparks; q++) {
        const slot = base * 37.31 + q * 11.17;
        const c = pool[Math.floor(rnd(slot) * pool.length)];
        const life = (1 - Math.min(1, ph + rnd(slot + 5) * 0.35)) ** 1.6;
        if (life <= 0.02) continue;
        const x = f.x + c.x * f.k + (rnd(slot + 1) - 0.5) * 6 * u;
        const y = f.y + c.y * f.k + (rnd(slot + 2) - 0.5) * 6 * u;
        const r = (7 + c.c * 0.9) * u;
        g.globalAlpha = intro * vis * life * 0.9;
        g.drawImage(flashSprite(flash), x - r, y - r, 2 * r, 2 * r);
        // A short forked bolt from the flash.
        g.strokeStyle = flash;
        g.lineWidth = 1.4 * u;
        g.beginPath();
        let bx = x;
        let by = y;
        g.moveTo(bx, by);
        const dir = rnd(slot + 3) < 0.5 ? -1 : 1;
        for (let s = 0; s < 4; s++) {
          bx += (rnd(slot + 10 + s) - 0.5 + dir * 0.25) * 12 * u;
          by += (6 + rnd(slot + 20 + s) * 6) * u;
          g.lineTo(bx, by);
        }
        g.stroke();
      }
      g.restore();
    }

    // The worst places, marked at the end.
    const sa = into(sec, SPOTS_AT, 0.7);
    if (sa > 0)
      built.spots.slice(0, 3).forEach((s, i) => {
        const a = into(sec, SPOTS_AT + i * 0.3, 0.6);
        if (a <= 0) return;
        const x = f.x + s.p[0] * f.k;
        const y = f.y + s.p[1] * f.k;
        const col = bandCol[bandIdx(s.peak)];
        const pulse = (sec * 0.9 + i * 0.3) % 1;
        g.save();
        g.globalAlpha = a * (1 - pulse) * 0.8;
        g.lineWidth = 2.2 * u;
        g.strokeStyle = col;
        g.beginPath();
        g.arc(x, y, (18 + pulse * 26) * u, 0, Math.PI * 2);
        g.stroke();
        g.restore();
        g.save();
        g.globalAlpha = a;
        g.beginPath();
        g.arc(x, y, 14 * u, 0, Math.PI * 2);
        g.fillStyle = "rgba(3,6,12,0.9)";
        g.fill();
        g.lineWidth = 2.4 * u;
        g.strokeStyle = col;
        g.stroke();
        g.fillStyle = "#fff";
        g.font = `800 ${16 * u}px ${h.font.display}`;
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(String(i + 1), x, y + 1 * u);
        g.restore();
      });
    g.restore(); // the map clip

    // The clock, top left of the map.
    const chipW = Math.min(map.w * 0.62, 430 * u);
    const cx = map.x + 22 * u;
    const cy = map.y + 22 * u;
    plate(h, cx, cy, chipW, 88 * u, {
      panel,
      edge: alpha(accent, 0.6),
      a: 0.88,
      r: 20,
    });
    tag(h, "LIGHTNING DETECTED", cx + 22 * u, cy + 34 * u, {
      size: 14,
      color: accent,
    });
    const s = stamp(nowMs, built.tz);
    g.textAlign = "left";
    g.textBaseline = "alphabetic";
    g.font = `800 ${34 * u}px ${h.font.display}`;
    g.fillStyle = h.ink;
    g.fillText(
      `${s.day} ${s.time} ${s.zone}`,
      cx + 22 * u,
      cy + 70 * u,
      chipW - 44 * u,
    );
    rr(g, cx + 22 * u, cy + 78 * u, chipW - 44 * u, 3 * u, 1.5 * u);
    g.fillStyle = alpha(h.ink, 0.16);
    g.fill();
    rr(
      g,
      cx + 22 * u,
      cy + 78 * u,
      Math.max(3 * u, (chipW - 44 * u) * p),
      3 * u,
      1.5 * u,
    );
    g.fillStyle = accent;
    g.fill();

    rr(g, map.x, map.y, map.w, map.h, 26 * u);
    g.lineWidth = 2 * u;
    g.strokeStyle = alpha(accent, 0.55);
    g.shadowColor = accent;
    g.shadowBlur = 14 * u;
    g.stroke();
    g.restore(); // the intro fade

    // ----- the side
    const px = side.x;
    const pw = side.w;
    let y = side.y;
    g.save();
    g.globalAlpha = intro;
    tag(h, "LIGHTNING NIGHT", px, y + 14 * u, { size: 14, a: 0.7 });
    title(h, `LAST ${spanText}`, px, y + (h.portrait ? 92 : 80) * u, {
      size: h.portrait ? 84 : 70,
      glow: accent,
    });
    y += (h.portrait ? 124 : 112) * u;

    // The area with lightning, and the night's rating at the end.
    const ah = (h.portrait ? 150 : 140) * u;
    const ra = into(sec, T1 - 0.3, 0.7);
    const toneC = toneCol[rating.tone];
    plate(h, px, y, pw, ah, {
      panel,
      edge: ra > 0 ? toneC : alpha(accent, 0.55),
      a: 0.92,
      glow: ra > 0 && rating.tone !== "quiet",
      r: 24,
    });
    tag(h, "AREA WITH LIGHTNING", px + 26 * u, y + 36 * u, {
      size: 13,
      a: 0.7,
    });
    g.textAlign = "left";
    g.textBaseline = "alphabetic";
    g.font = `800 ${(h.portrait ? 72 : 64) * u}px ${h.font.display}`;
    g.fillStyle = h.ink;
    g.fillText(fmt(areaNow), px + 26 * u, y + ah - 30 * u, pw * 0.5);
    const nw = g.measureText(fmt(areaNow)).width;
    tag(
      h,
      "SQ MI",
      px + 26 * u + Math.min(nw, pw * 0.5) + 14 * u,
      y + ah - 34 * u,
      {
        size: 14,
        a: 0.7,
      },
    );
    if (ra > 0) {
      g.save();
      g.globalAlpha = intro * ra;
      g.textAlign = "right";
      g.font = `800 ${(h.portrait ? 58 : 50) * u}px ${h.font.display}`;
      g.fillStyle = toneC;
      g.shadowColor = toneC;
      g.shadowBlur = 20 * u;
      g.fillText(rating.word, px + pw - 26 * u, y + ah - 30 * u);
      g.restore();
      g.save();
      g.globalAlpha = intro * ra;
      tag(h, "THE NIGHT", px + pw - 26 * u, y + 36 * u, {
        size: 13,
        align: "right",
        a: 0.7,
      });
      g.restore();
    }
    y += ah + 20 * u;

    // The area, every 15 minutes, with the playhead.
    const sh = (h.portrait ? 230 : 210) * u;
    plate(h, px, y, pw, sh, { panel, edge: alpha(h.ink, 0.22), a: 0.9, r: 24 });
    tag(h, "AREA EVERY 15 MINUTES", px + 26 * u, y + 36 * u, {
      size: 13,
      a: 0.7,
    });
    const x0 = px + 26 * u;
    const x1 = px + pw - 26 * u;
    const y1 = y + sh - 46 * u;
    const y0 = y + 62 * u;
    const X = (i: number) => x0 + (n < 2 ? 0 : (i / (n - 1)) * (x1 - x0));
    const Y = (a: number) => y1 - (a / areaMax) * (y1 - y0);
    g.fillStyle = alpha(h.ink, 0.2);
    g.fillRect(x0, y1, x1 - x0, 1.5 * u);
    // Drawn as far as the clock has played.
    g.save();
    g.beginPath();
    g.rect(x0 - 4 * u, y0 - 20 * u, X(fi) - x0 + 4 * u, y1 - y0 + 40 * u);
    g.clip();
    const grad = g.createLinearGradient(0, y0, 0, y1);
    grad.addColorStop(0, alpha(accent, 0.5));
    grad.addColorStop(1, alpha(accent, 0.02));
    g.beginPath();
    g.moveTo(X(0), y1);
    fr.forEach((q, i) => g.lineTo(X(i), Y(q.area)));
    g.lineTo(X(n - 1), y1);
    g.closePath();
    g.fillStyle = grad;
    g.fill();
    g.beginPath();
    fr.forEach((q, i) =>
      i ? g.lineTo(X(i), Y(q.area)) : g.moveTo(X(i), Y(q.area)),
    );
    g.lineJoin = "round";
    g.lineWidth = 3 * u;
    g.strokeStyle = lift(accent, 0.7);
    g.shadowColor = accent;
    g.shadowBlur = 10 * u;
    g.stroke();
    g.restore();
    // The playhead.
    const hx = X(fi);
    g.fillStyle = alpha(h.ink, 0.5);
    g.fillRect(hx - 1 * u, y0 - 6 * u, 2 * u, y1 - y0 + 6 * u);
    g.beginPath();
    g.arc(hx, Y(areaNow), 6 * u, 0, Math.PI * 2);
    g.fillStyle = "#fff";
    g.fill();
    // The peak, named once the clock has passed it.
    if (fi >= built.peakAt) {
      const pk = X(built.peakAt);
      const label = `PEAK ${fmt(built.peakArea)} SQ MI`;
      tag(
        h,
        label,
        Math.min(x1, Math.max(x0 + 150 * u, pk)),
        Math.max(y0 - 10 * u, Y(built.peakArea) - 14 * u),
        {
          size: 12,
          align: pk > (x0 + x1) / 2 ? "right" : "left",
          color: lift(accent, 0.8),
        },
      );
    }
    for (const [i, al] of [
      [0, "left"],
      [n - 1, "right"],
    ] as const) {
      const st = stamp(fr[i].t, built.tz);
      tag(h, `${st.time} ${st.zone}`, X(i), y1 + 30 * u, {
        size: 12,
        align: al,
        a: 0.62,
      });
    }
    y += sh + 20 * u;

    // How hard it struck, then where it struck hardest.
    const bh = side.y + side.h - y;
    const spotK = into(sec, SPOTS_AT - 0.2, 0.7);
    if (bh > 80 * u) {
      plate(h, px, y, pw, bh, {
        panel,
        edge: alpha(h.ink, 0.22),
        a: 0.9,
        r: 24,
      });
      g.save();
      g.globalAlpha = intro * (1 - spotK);
      tag(h, "HOW HARD IT STRUCK", px + 26 * u, y + 36 * u, {
        size: 13,
        a: 0.7,
      });
      const sw = (pw - 52 * u - 4 * 8 * u) / 5;
      LT_BANDS.forEach((b, i) => {
        const reached = built.peakClass >= b.min && p > 0.02;
        const x = px + 26 * u + i * (sw + 8 * u);
        g.save();
        if (reached) {
          g.shadowColor = bandCol[i];
          g.shadowBlur = 16 * u;
        }
        rr(g, x, y + 62 * u, sw, 44 * u, 10 * u);
        g.fillStyle = alpha(bandCol[i], reached ? 0.95 : 0.22);
        g.fill();
        g.restore();
        tag(h, b.label.toUpperCase(), x + sw / 2, y + 134 * u, {
          size: 11,
          align: "center",
          a: reached ? 0.9 : 0.4,
        });
      });
      if (peakBand && ra > 0) {
        tag(
          h,
          `STRONGEST: ${peakBand.label.toUpperCase()}`,
          px + 26 * u,
          y + bh - 22 * u,
          {
            size: 13,
            color: bandCol[bandIdx(built.peakClass)],
          },
        );
      }
      g.restore();
      if (spotK > 0) {
        g.save();
        g.globalAlpha = intro * spotK;
        tag(h, "WHERE IT WAS WORST", px + 26 * u, y + 36 * u, {
          size: 13,
          a: 0.7,
        });
        const rowH = Math.min(62 * u, (bh - 56 * u) / 3);
        built.spots.slice(0, 3).forEach((sp, i) => {
          const a = into(sec, SPOTS_AT + i * 0.3, 0.6);
          if (a <= 0) return;
          const ry = y + 56 * u + i * rowH;
          const col = bandCol[bandIdx(sp.peak)];
          g.save();
          g.globalAlpha = intro * spotK * a;
          g.beginPath();
          g.arc(px + 44 * u, ry + rowH / 2, 15 * u, 0, Math.PI * 2);
          g.fillStyle = "rgba(3,6,12,0.9)";
          g.fill();
          g.lineWidth = 2.4 * u;
          g.strokeStyle = col;
          g.stroke();
          g.fillStyle = "#fff";
          g.font = `800 ${17 * u}px ${h.font.display}`;
          g.textAlign = "center";
          g.textBaseline = "middle";
          g.fillText(String(i + 1), px + 44 * u, ry + rowH / 2 + 1 * u);
          g.textAlign = "left";
          g.textBaseline = "alphabetic";
          g.font = `600 ${(h.portrait ? 25 : 22) * u}px ${h.font.body}`;
          g.fillStyle = h.ink;
          g.fillText(
            sp.place,
            px + 74 * u,
            ry + rowH / 2 + 8 * u,
            pw - 74 * u - 150 * u,
          );
          g.textAlign = "right";
          g.font = `800 ${20 * u}px ${h.font.display}`;
          g.fillStyle = col;
          g.fillText(
            ltBand(sp.peak).label.toUpperCase(),
            px + pw - 26 * u,
            ry + rowH / 2 + 7 * u,
          );
          g.restore();
        });
        g.restore();
      }
    }
    g.restore();
  };

  return <Hud draw={draw} />;
}

const flashSprites = new Map<string, HTMLCanvasElement>();
function flashSprite(color: string) {
  let s = flashSprites.get(color);
  if (!s) {
    s = sprite(color);
    flashSprites.set(color, s);
  }
  return s;
}
