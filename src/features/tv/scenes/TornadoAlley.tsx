"use client";

import { useEffect, useMemo, useRef } from "react";
import { pick } from "@/lib/colors/pick";
import RAW from "@/lib/climo/tornado-weeks.json";
import {
  WEEKS,
  decode,
  regionName,
  valueAt,
  weekLabel,
  weekOf,
  type AlleyData,
} from "@/lib/tornado/alley";
import { ALLEY_COLORS, alleyDef } from "@/lib/tornado/alleyStyle";
import { STATE_NAME } from "@/lib/map/areas";
import { unproject } from "@/lib/map/usAlbers";
import { alleyBeats, asPace } from "@/lib/tv/beats";
import { tvc } from "@/lib/tv/colors";
import { useColors, useScene } from "../core";
import { Empty, useDone } from "./PlaceKit";
import { Hud, alpha, rr, type HudCtx } from "./video/clip";
import {
  fitFrame,
  onFrame,
  span,
  splitStage,
  stage,
  useLand,
} from "./video/kit";
import { flash, glass, riseText, smooth, sparks, sweep } from "./video/wow";
import AlleyYear from "./AlleyYear";

/**
 * Tornado Alley Through the Year (W4-30): where tornadoes happen each week of the year, from the
 * app's own tornado database (the last 30 finished years of SPC's record, smoothed in space and
 * time by `scripts/tornado_weeks.py`). The odds glow across the map week by week, the hot zone
 * slides from Dixie Alley in winter to the Plains in spring and the northern tier in summer and
 * back, a strip of 52 bars counts the country's average week, the chosen state's peak week is
 * called out when the year reaches it, and the clip lands on "we are here": this week's average.
 * Always labeled as an average, never a forecast. Drawn on the clip's canvas.
 */

const D = RAW as unknown as AlleyData;
const RW = 260;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const hex = (s: string): [number, number, number] => {
  const m = /^#?([0-9a-f]{6})$/i.exec(s.trim());
  const n = m ? parseInt(m[1], 16) : 0x888888;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const MONTH_AT = [0, 4, 8, 13, 17, 21, 26, 30, 34, 39, 43, 47];
const MONTH_L = "JFMAMJJASOND";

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

/** The average year (option 1), or this year's confirmed tornadoes or warnings (fix list 17). */
export default function TornadoAlley() {
  const mode = useScene().opt.mode;
  if (mode === "tornadoes" || mode === "warnings")
    return <AlleyYear kind={mode} />;
  return <Climo />;
}

function Climo() {
  const ctx = useScene();
  const colors = useColors();
  const { land, failed } = useLand();
  const B = useMemo(() => alleyBeats(asPace(ctx.opt.speed)), [ctx.opt.speed]);
  const st =
    typeof ctx.opt.state === "string" && D.states[ctx.opt.state]
      ? ctx.opt.state
      : "OK";
  const fromToday = ctx.opt.start === "today";
  const showZone = ctx.opt.zone !== "off";
  const c = (k: string) => pick(colors, k, alleyDef(k));
  const ramp = ALLEY_COLORS.slice(0, 6).map((x) => c(x.key));
  const rampKey = ramp.join();
  const hereRef = useRef<number | null>(null);
  useDone(!!land || failed);

  useEffect(() => {
    ctx.title({
      kick: "Tornado climatology",
      title: "Tornado Alley|Through the Year",
      sub: `Where tornadoes happen each week, on average · ${D.years[0]} to ${D.years[1]}`,
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** The raster (in the Albers picture's units) and each week's odds on it, built as needed. */
  const prep = useMemo(() => {
    if (!land) return null;
    const vals = decode(D);
    const [x0, y0, x1, y1] = land.box;
    const RH = Math.round((RW * (y1 - y0)) / (x1 - x0));
    const ll = new Float32Array(RW * RH * 2);
    for (let j = 0; j < RH; j++)
      for (let i = 0; i < RW; i++) {
        const p = unproject(
          x0 + ((i + 0.5) / RW) * (x1 - x0),
          y0 + ((j + 0.5) / RH) * (y1 - y0),
        );
        ll[(j * RW + i) * 2] = p.lat;
        ll[(j * RW + i) * 2 + 1] = p.lon;
      }
    const weeks = new Map<number, Uint8Array>();
    const week = (w: number) => {
      const k = ((w % WEEKS) + WEEKS) % WEEKS;
      let q = weeks.get(k);
      if (!q) {
        q = new Uint8Array(RW * RH);
        for (let n = 0; n < RW * RH; n++) {
          const v = valueAt(D, vals, k, ll[n * 2], ll[n * 2 + 1]);
          q[n] = Math.min(255, Math.round(255 * Math.sqrt(v / D.top)));
        }
        weeks.set(k, q);
      }
      return q;
    };
    return { RH, week, max: Math.max(...D.us) };
  }, [land]);

  /** The ramp as 256 colors, with low odds fading out. */
  const lut = useMemo(() => {
    const stops = rampKey.split(",").map(hex);
    const out = new Uint8ClampedArray(256 * 4);
    for (let i = 0; i < 256; i++) {
      const q = i / 255;
      const at = q * (stops.length - 1);
      const a = Math.min(stops.length - 2, Math.floor(at));
      const f = at - a;
      for (let ch = 0; ch < 3; ch++)
        out[i * 4 + ch] = stops[a][ch] + (stops[a + 1][ch] - stops[a][ch]) * f;
      out[i * 4 + 3] = Math.round(255 * clamp01((q - 0.05) / 0.3) ** 0.8);
    }
    return out;
  }, [rampKey]);
  /** The blended week, painted at the raster's size and laid over the map each frame. */
  const paint = useRef<{
    cv: HTMLCanvasElement;
    img: ImageData;
    key: string;
  } | null>(null);

  if (!land && failed)
    return (
      <Empty
        title="The map is unavailable"
        text="The state outlines did not load just now."
      />
    );

  const draw = (h: HudCtx) => {
    const { g, w, h: H, u } = h;
    const edge = tvc(colors, "tv:vid:edge");
    const ink = h.ink;
    const zc = c("talley:zone");
    const sc = c("talley:state");
    const hc = c("talley:here");
    stage(h, zc);
    if (!land || !prep) return;
    if (hereRef.current == null) hereRef.current = weekOf(Date.now());
    const here = hereRef.current;
    if (!paint.current || paint.current.img.height !== prep.RH) {
      const cv = document.createElement("canvas");
      cv.width = RW;
      cv.height = prep.RH;
      paint.current = { cv, img: new ImageData(RW, prep.RH), key: "" };
    }
    const pt = paint.current;
    const t = h.sec % (B.total + 1);
    const at = (ev: number) => h.sec - (t - ev);
    const [bx0, by0, bx1, by1] = land.box;
    const aspect = (bx1 - bx0) / (by1 - by0);
    const { map, side } = splitStage(h, aspect, {
      mapShare: 0.64,
      top: h.portrait ? 0.2 : 0.27,
    });

    // Where the year is (in weeks, may run past 52 and wrap).
    const start = fromToday ? here : 0;
    let wp: number;
    if (t < B.year.at) wp = start;
    else if (t < B.here.at)
      wp = start + WEEKS * 0.9999 * span(t, B.year.at, B.year.len);
    else if (!fromToday) {
      // Rewind from the end of December to this week.
      const k = smooth(clamp01((t - B.here.at) / 1.3));
      wp = WEEKS - 0.001 + (here - (WEEKS - 0.001)) * k;
    } else wp = here + WEEKS;
    const wk = ((Math.floor(wp) % WEEKS) + WEEKS) % WEEKS;
    const wk2 = (wk + 1) % WEEKS;
    const fr = wp - Math.floor(wp);
    const wRound = ((Math.round(wp) % WEEKS) + WEEKS) % WEEKS;

    /* ---------- The map */
    const f = fitFrame(map, land.box);
    const inK = smooth(clamp01(span(t, 0.1, 0.9)));
    g.save();
    g.globalAlpha = inK;
    rr(
      g,
      map.x - 14 * u,
      map.y - 14 * u,
      map.w + 28 * u,
      map.h + 28 * u,
      30 * u,
    );
    const sea = g.createLinearGradient(0, map.y, 0, map.y + map.h);
    sea.addColorStop(0, "#03060d");
    sea.addColorStop(1, "#070c18");
    g.fillStyle = sea;
    g.fill();
    g.strokeStyle = alpha(edge, 0.25);
    g.lineWidth = 1.5 * u;
    g.stroke();
    g.save();
    g.translate(f.x, f.y);
    g.scale(f.k, f.k);
    g.fillStyle = "#0b1322";
    g.fill(land.path);
    // This week's odds, blended toward next week's.
    const key = `${Math.round(wp * 40)}|${rampKey}`;
    if (pt.key !== key) {
      const qa = prep.week(wk);
      const qb = prep.week(wk2);
      const px = pt.img.data;
      for (let n = 0; n < qa.length; n++) {
        const q = Math.round(qa[n] + (qb[n] - qa[n]) * fr);
        px[n * 4] = lut[q * 4];
        px[n * 4 + 1] = lut[q * 4 + 1];
        px[n * 4 + 2] = lut[q * 4 + 2];
        px[n * 4 + 3] = lut[q * 4 + 3];
      }
      pt.cv.getContext("2d")?.putImageData(pt.img, 0, 0);
      pt.key = key;
    }
    g.save();
    g.clip(land.path);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "high";
    g.globalAlpha = inK;
    g.drawImage(pt.cv, bx0, by0, bx1 - bx0, by1 - by0);
    g.globalCompositeOperation = "lighter";
    g.globalAlpha = 0.35 * inK;
    g.drawImage(pt.cv, bx0, by0, bx1 - bx0, by1 - by0);
    g.restore();
    g.lineJoin = "round";
    g.lineWidth = (1.1 * u) / f.k;
    g.strokeStyle = "rgba(160,190,255,0.22)";
    g.stroke(land.path);
    // Your state: always outlined, lit when the year reaches its peak week.
    const sh = land.shapes.get(st);
    const pk = D.states[st][0];
    const pkT = fromToday
      ? B.year.at + (((pk - here + WEEKS) % WEEKS) / WEEKS) * B.year.len
      : B.year.at + (pk / WEEKS) * B.year.len;
    const lit =
      t >= pkT && t < pkT + 2.6 ? 1 - clamp01((t - pkT - 1.6) / 1) : 0;
    if (sh) {
      g.lineWidth = ((2 + 2 * lit) * u) / f.k;
      g.strokeStyle = alpha(sc, 0.55 + 0.45 * lit);
      g.shadowColor = sc;
      g.shadowBlur = (6 + 24 * lit) * u;
      g.stroke(sh.path);
      if (lit > 0) {
        g.fillStyle = alpha(sc, 0.14 * lit);
        g.fill(sh.path);
      }
      g.shadowBlur = 0;
    }
    g.restore();

    // The hot zone, sliding between weeks.
    if (showZone && t >= B.year.at - 0.4) {
      const za = D.zone[wk];
      const zb = D.zone[wk2];
      const lat = za[0] + (zb[0] - za[0]) * fr;
      const lon = za[1] + (zb[1] - za[1]) * fr;
      const [zx, zy] = onFrame(f, lon, lat);
      const zk = clamp01((t - B.year.at + 0.4) / 0.6);
      const pulse = (h.sec * 0.9) % 1;
      g.save();
      g.globalAlpha = zk;
      for (const ph of [pulse, (pulse + 0.5) % 1]) {
        g.strokeStyle = alpha(zc, 0.8 * (1 - ph));
        g.lineWidth = 3 * u;
        g.beginPath();
        g.arc(zx, zy, (18 + 70 * ph) * u, 0, Math.PI * 2);
        g.stroke();
      }
      g.fillStyle = zc;
      g.shadowColor = zc;
      g.shadowBlur = 20 * u;
      g.beginPath();
      g.arc(zx, zy, 8 * u, 0, Math.PI * 2);
      g.fill();
      g.shadowBlur = 0;
      const za0 = D.zone[wRound];
      const name = regionName(za0[0], za0[1]).toUpperCase();
      g.font = `800 ${24 * u}px ${h.font.display}`;
      g.letterSpacing = `${2 * u}px`;
      const tw = g.measureText(name).width + 34 * u;
      const lx = Math.min(map.x + map.w - tw, Math.max(map.x, zx - tw / 2));
      const ly = Math.max(map.y + 8 * u, zy - 92 * u);
      rr(g, lx, ly, tw, 44 * u, 22 * u);
      g.fillStyle = "rgba(5,7,15,0.82)";
      g.fill();
      g.strokeStyle = zc;
      g.lineWidth = 2 * u;
      g.stroke();
      g.fillStyle = ink;
      g.textBaseline = "middle";
      g.fillText(name, lx + 17 * u, ly + 23 * u);
      g.restore();
    }
    g.restore();

    /* ---------- The side: the week, the count, the strip, your state */
    const sK = smooth(clamp01(span(t, 0.5, 0.8)));
    g.save();
    g.globalAlpha = sK;
    const tall = h.portrait;
    const sx = side.x;
    let y = side.y + (tall ? 10 : 30) * u;
    const usNow = D.us[wk] + (D.us[wk2] - D.us[wk]) * fr;
    text(h, "THE WEEK OF", sx, y + 18 * u, {
      size: 18,
      color: alpha(ink, 0.6),
      face: "mono",
      weight: 700,
      track: 3,
    });
    y += 18 * u;
    text(h, weekLabel(wRound).toUpperCase(), sx, y + 64 * u, {
      size: tall ? 58 : 64,
      color: ink,
      glow: alpha(zc, 0.55),
    });
    y += (tall ? 84 : 92) * u;
    const nw = text(h, `≈ ${Math.round(usNow)}`, sx, y + 50 * u, {
      size: 56,
      color: zc,
      glow: alpha(zc, 0.6),
    });
    text(h, "tornadoes", sx + nw + 14 * u, y + 32 * u, {
      size: 22,
      color: ink,
      face: "body",
      weight: 700,
    });
    text(h, "in an average week, U.S.", sx + nw + 14 * u, y + 56 * u, {
      size: 18,
      color: alpha(ink, 0.65),
      face: "body",
      weight: 600,
    });
    y += (tall ? 82 : 96) * u;

    // The 52 week strip.
    const stripH = (tall ? 120 : 150) * u;
    const sw = side.w;
    const bw = sw / WEEKS;
    const base = y + stripH;
    for (let i = 0; i < WEEKS; i++) {
      const v = D.us[i] / prep.max;
      const bh = Math.max(3 * u, v * (stripH - 10 * u));
      const passed = fromToday
        ? (i - here + WEEKS) % WEEKS <= wp - here
        : i <= wp;
      const q = Math.min(5, Math.floor(v * 5.99));
      g.fillStyle = passed ? ramp[Math.max(1, q)] : alpha(ink, 0.14);
      if (i === wk) {
        g.shadowColor = zc;
        g.shadowBlur = 16 * u;
      }
      rr(
        g,
        sx + i * bw + bw * 0.15,
        base - bh,
        bw * 0.7,
        bh,
        Math.min(3 * u, bw * 0.3),
      );
      g.fill();
      g.shadowBlur = 0;
    }
    for (let m = 0; m < 12; m++)
      text(h, MONTH_L[m], sx + MONTH_AT[m] * bw + bw / 2, base + 24 * u, {
        size: 15,
        color: alpha(ink, 0.5),
        face: "mono",
        weight: 700,
        align: "center",
      });
    // The playhead.
    const phx = sx + ((((wp % WEEKS) + WEEKS) % WEEKS) + 0.5) * bw;
    g.strokeStyle = ink;
    g.lineWidth = 2 * u;
    g.beginPath();
    g.moveTo(phx, y - 6 * u);
    g.lineTo(phx, base + 4 * u);
    g.stroke();
    // "We are here".
    const hx = sx + (here + 0.5) * bw;
    const hp = 0.6 + 0.4 * Math.sin(h.sec * 4);
    g.fillStyle = hc;
    g.shadowColor = hc;
    g.shadowBlur = 14 * u * hp;
    g.beginPath();
    g.moveTo(hx, y - 4 * u);
    g.lineTo(hx - 9 * u, y - 18 * u);
    g.lineTo(hx + 9 * u, y - 18 * u);
    g.closePath();
    g.fill();
    g.shadowBlur = 0;
    text(
      h,
      "WE ARE HERE",
      Math.min(sx + sw - 4 * u, Math.max(sx + 60 * u, hx)),
      y - 26 * u,
      {
        size: 14,
        color: hc,
        face: "mono",
        weight: 800,
        align: "center",
        track: 1.5,
      },
    );
    // Your state's peak on the strip.
    const px = sx + (pk + 0.5) * bw;
    g.save();
    g.translate(px, base + 42 * u);
    g.rotate(Math.PI / 4);
    g.fillStyle = sc;
    g.fillRect(-6 * u, -6 * u, 12 * u, 12 * u);
    g.restore();
    y = base + (tall ? 64 : 76) * u;

    // Your state's card.
    const [, pkAvg, perYear] = D.states[st];
    const cardH = (tall ? 120 : 132) * u;
    if (y + cardH < side.y + side.h - 30 * u) {
      glass(h, sx, y, sw, cardH, {
        edge: alpha(sc, 0.4 + 0.6 * lit),
        a: 0.55,
        glow: 0.15 + 0.85 * lit,
      });
      if (lit > 0)
        sweep(h, sx, y, sw, cardH, clamp01((t - pkT) / 1.1), {
          color: sc,
          a: 0.45,
        });
      text(h, (STATE_NAME[st] ?? st).toUpperCase(), sx + 22 * u, y + 40 * u, {
        size: 28,
        color: sc,
        track: 1,
      });
      text(
        h,
        `PEAK WEEK: ${weekLabel(pk).toUpperCase()}`,
        sx + 22 * u,
        y + 78 * u,
        {
          size: 24,
          color: ink,
        },
      );
      text(
        h,
        `${pkAvg.toFixed(1)} a year that week · ${Math.round(perYear)} a year in all`,
        sx + 22 * u,
        y + 108 * u,
        { size: 18, color: alpha(ink, 0.7), face: "body", weight: 600 },
      );
      if (lit > 0 && t - pkT < 1.2)
        sparks(h, sx + sw - 60 * u, y + cardH / 2, t - pkT, {
          seed: 41,
          color: sc,
          n: 22,
          reach: 180,
        });
      y += cardH + 18 * u;
    }
    if (y < side.y + side.h)
      text(
        h,
        `A ${D.years[1] - D.years[0] + 1} year average (${D.years[0]} to ${D.years[1]}, SPC tornado database). Not a forecast.`,
        sx,
        Math.min(side.y + side.h - 6 * u, y + 24 * u),
        { size: 15, color: alpha(ink, 0.5), face: "body", weight: 600 },
      );
    g.restore();
    if (lit > 0 && t - pkT < 0.5) flash(h, at(pkT), sc, 0.45, 0.12);

    /* ---------- We are here */
    if (t >= B.here.at + (fromToday ? 0 : 1.2) && t < B.end.at + 0.4) {
      const t0 = B.here.at + (fromToday ? 0 : 1.2);
      const lt = t - t0;
      const out = t >= B.end.at ? 1 - clamp01((t - B.end.at) / 0.4) : 1;
      const k = smooth(clamp01(lt / 0.5)) * out;
      const cw = Math.min(map.w * 0.86, 760 * u);
      const ch = 168 * u;
      const cx = map.x + (map.w - cw) / 2;
      const cy = map.y + map.h - ch - 20 * u;
      g.save();
      g.globalAlpha = k;
      g.translate(0, (1 - k) * 30 * u);
      glass(h, cx, cy, cw, ch, { edge: alpha(hc, 0.9), a: 0.85, glow: 0.9 });
      sweep(h, cx, cy, cw, ch, clamp01(lt / 1.1), { color: hc, a: 0.4 });
      text(
        h,
        `WE ARE HERE · ${weekLabel(here).toUpperCase()}`,
        cx + 28 * u,
        cy + 42 * u,
        {
          size: 20,
          color: hc,
          face: "mono",
          weight: 800,
          track: 2.5,
        },
      );
      riseText(
        h,
        `≈ ${Math.round(D.us[here])} TORNADOES`,
        cx + 28 * u,
        cy + 104 * u,
        clamp01(span(lt, 0.15, 0.7)),
        {
          size: 54,
          color: ink,
          align: "left",
          glow: alpha(hc, 0.6),
        },
      );
      const z = D.zone[here];
      text(
        h,
        `in an average week like this one · hot zone: ${regionName(z[0], z[1])}`,
        cx + 28 * u,
        cy + 142 * u,
        { size: 20, color: alpha(ink, 0.75), face: "body", weight: 600 },
      );
      g.restore();
      if (lt < 0.5) flash(h, at(t0), hc, 0.45, 0.14);
    }

    /* ---------- The end card */
    if (t >= B.end.at) {
      const lt = t - B.end.at;
      const k = smooth(clamp01(lt / 0.5));
      g.save();
      g.globalAlpha = k;
      g.fillStyle = "rgba(2,3,8,0.72)";
      g.fillRect(0, 0, w, H);
      riseText(
        h,
        "THE TORNADO DATABASE",
        w / 2,
        H * 0.48,
        clamp01(span(lt, 0.1, 0.8)),
        {
          size: h.portrait ? 64 : 80,
          color: ink,
          align: "center",
          glow: alpha(zc, 0.7),
        },
      );
      text(
        h,
        "WEATHER.SSWX.SPACE/SEVERE-WEATHER-HISTORY",
        w / 2,
        H * 0.48 + 64 * u,
        {
          size: h.portrait ? 20 : 26,
          color: edge,
          face: "mono",
          weight: 700,
          align: "center",
          track: 2,
        },
      );
      g.restore();
      flash(h, at(B.end.at), edge, 0.5, 0.2);
    }
  };

  return <Hud draw={draw} />;
}
