"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { pick } from "@/lib/colors/pick";
import { ALLEY_COLORS, alleyDef } from "@/lib/tornado/alleyStyle";
import { STATE_NAME } from "@/lib/map/areas";
import { projectIn, unproject } from "@/lib/map/usAlbers";
import { regionName } from "@/lib/tornado/alley";
import { alleyBeats, asPace } from "@/lib/tv/beats";
import { tvc } from "@/lib/tv/colors";
import { useColors, useScene } from "../core";
import { Empty, useDone } from "./PlaceKit";
import { Hud, alpha, rr, type HudCtx } from "./video/clip";
import { fitFrame, span, splitStage, stage, useLand } from "./video/kit";
import { flash, glass, riseText, smooth, sparks, sweep } from "./video/wow";

/**
 * Tornado Alley Through the Years, this year (fix list 17): option 2 is every tornado the Weather
 * Service has confirmed by damage survey this year, option 3 every tornado warning issued this
 * year. The year plays from January 1 to today: each one lands as a spark and builds a glowing
 * heatmap, a strip of the year's weeks counts them, your state keeps its own tally, and the clip
 * lands on "so far this year". The year is the calendar year in Central time, so the map starts
 * over, empty, when a new year begins.
 */

type Ev = { t: number; x: number; y: number; st: string };
const RW = 260;
const WEEK = 7 * 86_400_000;
/** The weekly view's time window: events count fully near the date, fading over about ten days. */
const SIGMA = 5 * 86_400_000;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const hex = (s: string): [number, number, number] => {
  const m = /^#?([0-9a-f]{6})$/i.exec(s.trim());
  const n = m ? parseInt(m[1], 16) : 0x888888;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const MONTHS = "JFMAMJJASOND";

/** This calendar year in Central time, and its first moment (UTC ms). */
function yearNow(now = Date.now()) {
  const y = Number(
    new Date(now).toLocaleString("en-US", {
      timeZone: "America/Chicago",
      year: "numeric",
    }),
  );
  return { y, t0: Date.UTC(y, 0, 1, 6) };
}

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

/** The year's events: confirmed tornadoes (damage surveys) or tornado warnings, oldest first. */
function useYear(kind: "tornadoes" | "warnings") {
  const [ev, setEv] = useState<Ev[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    const { y, t0 } = yearNow();
    const done = (list: Ev[]) => {
      if (!live) return;
      setEv(list.filter((e) => e.t >= t0).sort((a, b) => a.t - b.t));
    };
    if (kind === "tornadoes")
      fetch(`/api/history/tornadoes?year=${y}`)
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((d: { tracks: { d: string; date: string; st: string }[] }) =>
          done(
            d.tracks.flatMap((tr) => {
              const m = /^M\s*(-?[\d.]+)[ ,](-?[\d.]+)/.exec(tr.d);
              if (!m) return [];
              return [
                {
                  t: Date.parse(`${tr.date}T18:00:00Z`),
                  x: Number(m[1]),
                  y: Number(m[2]),
                  st: tr.st,
                },
              ];
            }),
          ),
        )
        .catch(() => live && setFailed(true));
    else {
      const months = new Date().getUTCMonth() + 1;
      Promise.all(
        Array.from({ length: months }, (_, i) =>
          fetch(
            `/api/history/warnlog?kind=TO&month=${y}-${String(i + 1).padStart(2, "0")}`,
          ).then((r) =>
            r.ok
              ? (r.json() as Promise<{
                  events: { t: number; x: number; y: number; st: string }[];
                }>)
              : { events: [] },
          ),
        ),
      )
        .then((all) =>
          done(
            all.flatMap((m) =>
              m.events.map((e) => {
                const p = projectIn(0, e.x, e.y);
                return { t: e.t, x: p.x, y: p.y, st: e.st };
              }),
            ),
          ),
        )
        .catch(() => live && setFailed(true));
    }
    return () => {
      live = false;
    };
  }, [kind]);
  return { ev, failed };
}

export default function AlleyYear({
  kind,
}: {
  kind: "tornadoes" | "warnings";
}) {
  const ctx = useScene();
  const colors = useColors();
  const { land, failed: noLand } = useLand();
  const { ev, failed } = useYear(kind);
  const B = useMemo(() => alleyBeats(asPace(ctx.opt.speed)), [ctx.opt.speed]);
  const st = typeof ctx.opt.state === "string" ? ctx.opt.state : "OK";
  // "weeks": like the average year video, only the heat of the weeks around each date and the
  // most active region, sliding through the year.
  const weekly = ctx.opt.view === "weeks";
  const c = (k: string) => pick(colors, k, alleyDef(k));
  const ramp = ALLEY_COLORS.slice(0, 6).map((x) => c(x.key));
  const rampKey = ramp.join();
  const { y: year, t0: yStart } = useMemo(() => yearNow(), []);
  const [now] = useState(() => Date.now());
  const noun =
    kind === "tornadoes" ? "confirmed tornadoes" : "tornado warnings";
  useDone(!!(land && ev) || noLand || failed);

  useEffect(() => {
    ctx.title({
      kick: kind === "tornadoes" ? "Confirmed tornadoes" : "Tornado warnings",
      title: `Tornado Alley|In ${year}`,
      sub: weekly
        ? kind === "tornadoes"
          ? `Where tornadoes touched down week by week in ${year}, and the most active region`
          : `Where tornado warnings were issued week by week in ${year}, and the most active region`
        : kind === "tornadoes"
          ? `Every tornado confirmed by a Weather Service damage survey in ${year}`
          : `Every tornado warning issued in ${year}`,
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, year, weekly]);

  /** The heat raster's size, each event's cell, and the year's final peak (a steady color scale). */
  const prep = useMemo(() => {
    if (!land || !ev) return null;
    const [x0, y0, x1, y1] = land.box;
    const RH = Math.round((RW * (y1 - y0)) / (x1 - x0));
    const cell = ev.map((e) => [
      ((e.x - x0) / (x1 - x0)) * RW,
      ((e.y - y0) / (y1 - y0)) * RH,
    ]);
    const R = kind === "tornadoes" ? 4.2 : 3.4;
    const ker: [number, number, number][] = [];
    for (let dy = -Math.ceil(R * 2); dy <= Math.ceil(R * 2); dy++)
      for (let dx = -Math.ceil(R * 2); dx <= Math.ceil(R * 2); dx++) {
        const w = Math.exp(-(dx * dx + dy * dy) / (2 * R * R));
        if (w > 0.02) ker.push([dx, dy, w]);
      }
    const splat = (heat: Float32Array, i: number, k = 1) => {
      const [cx, cy] = cell[i];
      const ix = Math.round(cx);
      const iy = Math.round(cy);
      for (const [dx, dy, w] of ker) {
        const x = ix + dx;
        const y = iy + dy;
        if (x >= 0 && y >= 0 && x < RW && y < RH) heat[y * RW + x] += w * k;
      }
    };
    /** The heat of the weeks around a moment: each event weighted by how near in time it is. */
    const around = (heat: Float32Array, at: number) => {
      heat.fill(0);
      let lo = 0;
      let hi = ev.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (ev[mid].t < at - 3 * SIGMA) lo = mid + 1;
        else hi = mid;
      }
      let n = 0;
      for (let i = lo; i < ev.length && ev[i].t <= at + 3 * SIGMA; i++) {
        const d = (ev[i].t - at) / SIGMA;
        splat(heat, i, Math.exp(-0.5 * d * d));
        if (Math.abs(ev[i].t - at) <= WEEK) n++;
      }
      return n;
    };
    // A steady color scale for the weekly view: the hottest any week gets this year.
    let wTop = 0;
    if (weekly) {
      const tmp = new Float32Array(RW * RH);
      for (let at = yStart; at <= now; at += WEEK / 2) {
        around(tmp, at);
        for (const v of tmp) if (v > wTop) wTop = v;
      }
    }
    const fin = new Float32Array(RW * RH);
    for (let i = 0; i < ev.length; i++) splat(fin, i);
    let top = 0;
    for (const v of fin) top = Math.max(top, v);
    // Weekly counts, the state's tally and its busiest month.
    const weeks = Math.max(1, Math.ceil((now - yStart) / WEEK));
    const perWeek = new Array<number>(weeks).fill(0);
    const byMonth = new Array<number>(12).fill(0);
    let mine = 0;
    for (const e of ev) {
      perWeek[Math.min(weeks - 1, Math.floor((e.t - yStart) / WEEK))]++;
      if (e.st === st) {
        mine++;
        byMonth[new Date(e.t).getUTCMonth()]++;
      }
    }
    const peakM = byMonth.indexOf(Math.max(...byMonth));
    return {
      RH,
      splat,
      around,
      wTop: Math.max(1, wTop),
      box: [x0, y0, x1, y1] as const,
      top: Math.max(1, top),
      perWeek,
      weekTop: Math.max(1, ...perWeek),
      mine,
      peakM: mine ? peakM : -1,
    };
  }, [land, ev, kind, now, yStart, st, weekly]);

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
      out[i * 4 + 3] = Math.round(255 * clamp01((q - 0.03) / 0.25) ** 0.8);
    }
    return out;
  }, [rampKey]);

  /** The heat built so far, and how many events it holds. */
  const run = useRef<{
    heat: Float32Array;
    n: number;
    /** Weekly view: when the heat was last laid, its count, and the glowing marker's place. */
    wAt: number;
    wN: number;
    tx: number;
    ty: number;
    mx: number;
    my: number;
    hot: number;
    region: string;
    cv: HTMLCanvasElement;
    img: ImageData;
  } | null>(null);

  const began = useRef<number | null>(null);

  if ((!land && noLand) || failed)
    return (
      <Empty
        title="The year's data is unavailable"
        text={
          kind === "tornadoes"
            ? "The Weather Service damage survey service did not answer just now."
            : "The warning archive did not answer just now."
        }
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
    if (!land || !prep || !ev) return;
    if (!run.current || run.current.img.height !== prep.RH) {
      const cv = document.createElement("canvas");
      cv.width = RW;
      cv.height = prep.RH;
      run.current = {
        heat: new Float32Array(RW * prep.RH),
        n: 0,
        wAt: -Infinity,
        tx: NaN,
        ty: NaN,
        wN: 0,
        mx: NaN,
        my: NaN,
        hot: 0,
        region: "",
        cv,
        img: new ImageData(RW, prep.RH),
      };
    }
    const R = run.current;
    // The clip starts when the year's data has arrived, not when the screen opened.
    if (began.current == null) began.current = h.sec;
    const t = (h.sec - began.current) % (B.total + 1);
    const at = (e: number) => h.sec - (t - e);
    const [bx0, by0, bx1, by1] = land.box;
    const { map, side } = splitStage(h, (bx1 - bx0) / (by1 - by0), {
      mapShare: 0.64,
      top: h.portrait ? 0.2 : 0.27,
    });

    // The year's clock: January 1 to now across the year beat.
    const yf = t < B.year.at ? 0 : smooth(span(t, B.year.at, B.year.len));
    const tNow = yStart + (now - yStart) * yf;
    let n = 0;
    while (n < ev.length && ev[n].t <= tNow) n++;
    let fresh0 = false;
    if (weekly) {
      if (Math.abs(tNow - R.wAt) > 43_200_000) {
        R.wAt = tNow;
        R.wN = prep.around(R.heat, tNow);
        let best = 0;
        let bi = -1;
        for (let k = 0; k < R.heat.length; k++)
          if (R.heat[k] > best) {
            best = R.heat[k];
            bi = k;
          }
        R.hot = best / prep.wTop;
        if (bi >= 0 && R.hot > 0.06) {
          const [x0, y0, x1, y1] = prep.box;
          const ax = x0 + (((bi % RW) + 0.5) / RW) * (x1 - x0);
          const ay = y0 + ((Math.floor(bi / RW) + 0.5) / prep.RH) * (y1 - y0);
          const ll = unproject(ax, ay);
          R.region = regionName(ll.lat, ll.lon);
          R.mx = Number.isNaN(R.mx) ? ax : R.mx;
          R.my = Number.isNaN(R.my) ? ay : R.my;
          R.tx = ax;
          R.ty = ay;
        } else R.region = "";
        fresh0 = true;
      }
      // The marker glides toward the hottest spot instead of jumping.
      if (R.region && Number.isFinite(R.tx)) {
        R.mx += (R.tx - R.mx) * 0.12;
        R.my += (R.ty - R.my) * 0.12;
      }
    } else {
      if (n < R.n) {
        R.heat.fill(0);
        R.n = 0;
      }
      if (n > R.n) {
        for (let i = R.n; i < n; i++) prep.splat(R.heat, i);
        R.n = n;
        fresh0 = true;
      }
    }
    if (fresh0) {
      const top = weekly ? prep.wTop : prep.top;
      const px = R.img.data;
      for (let k = 0; k < R.heat.length; k++) {
        const q = Math.min(255, Math.round(255 * Math.sqrt(R.heat[k] / top)));
        px[k * 4] = lut[q * 4];
        px[k * 4 + 1] = lut[q * 4 + 1];
        px[k * 4 + 2] = lut[q * 4 + 2];
        px[k * 4 + 3] = lut[q * 4 + 3];
      }
      R.cv.getContext("2d")?.putImageData(R.img, 0, 0);
    }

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
    g.save();
    g.clip(land.path);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "high";
    g.drawImage(R.cv, bx0, by0, bx1 - bx0, by1 - by0);
    g.globalCompositeOperation = "lighter";
    g.globalAlpha = 0.4 * inK;
    g.drawImage(R.cv, bx0, by0, bx1 - bx0, by1 - by0);
    g.restore();
    g.lineJoin = "round";
    g.lineWidth = (1.1 * u) / f.k;
    g.strokeStyle = "rgba(160,190,255,0.22)";
    g.stroke(land.path);
    const sh = weekly ? undefined : land.shapes.get(st);
    if (sh) {
      g.lineWidth = (2.4 * u) / f.k;
      g.strokeStyle = alpha(sc, 0.8);
      g.shadowColor = sc;
      g.shadowBlur = 10 * u;
      g.stroke(sh.path);
      g.shadowBlur = 0;
    }
    g.restore();
    // Weekly view: a glowing ring on the most active spot, with its region's name.
    if (weekly && R.region && Number.isFinite(R.mx)) {
      const x = f.x + R.mx * f.k;
      const y = f.y + R.my * f.k;
      const pulse = 0.5 + 0.5 * Math.sin(h.sec * 3);
      g.save();
      g.globalAlpha = inK * clamp01(R.hot * 3);
      g.strokeStyle = hc;
      g.shadowColor = hc;
      g.shadowBlur = 18 * u;
      g.lineWidth = 3 * u;
      g.beginPath();
      g.arc(x, y, (26 + 6 * pulse) * u, 0, Math.PI * 2);
      g.stroke();
      g.shadowBlur = 0;
      const lw = text(h, R.region.toUpperCase(), -1e4, -1e4, {
        size: 22,
        color: ink,
      });
      const lx = Math.min(
        map.x + map.w - lw - 10 * u,
        Math.max(map.x + 10 * u, x - lw / 2),
      );
      const ly = y - 44 * u;
      g.fillStyle = "rgba(3,6,13,0.72)";
      rr(g, lx - 12 * u, ly - 26 * u, lw + 24 * u, 36 * u, 10 * u);
      g.fill();
      text(h, R.region.toUpperCase(), lx, ly, {
        size: 22,
        color: ink,
        glow: alpha(hc, 0.6),
      });
      g.restore();
    }
    // Each new one lands as a spark: the last day or so of the year's clock.
    const fresh = weekly ? 0 : (now - yStart) / B.year.len / 1.6;
    g.globalCompositeOperation = "lighter";
    for (let i = n - 1; i >= 0 && tNow - ev[i].t < fresh; i--) {
      const age = (tNow - ev[i].t) / fresh;
      const x = f.x + ev[i].x * f.k;
      const y = f.y + ev[i].y * f.k;
      g.fillStyle = alpha(hc, 0.9 * (1 - age));
      g.beginPath();
      g.arc(x, y, (2 + 9 * age) * u, 0, Math.PI * 2);
      g.fill();
    }
    g.globalCompositeOperation = "source-over";
    g.restore();

    /* ---------- The side: the date, the count, the weeks, your state */
    const sK = smooth(clamp01(span(t, 0.5, 0.8)));
    g.save();
    g.globalAlpha = sK;
    const tall = h.portrait;
    const sx = side.x;
    const sw = side.w;
    let y = side.y + (tall ? 10 : 30) * u;
    text(h, `${year} SO FAR`, sx, y + 18 * u, {
      size: 18,
      color: alpha(ink, 0.6),
      face: "mono",
      weight: 700,
      track: 3,
    });
    y += 18 * u;
    const day = new Date(tNow).toLocaleDateString("en-US", {
      month: "long",
      day: "numeric",
      timeZone: "America/Chicago",
    });
    text(h, day.toUpperCase(), sx, y + 64 * u, {
      size: tall ? 58 : 64,
      color: ink,
      glow: alpha(zc, 0.55),
    });
    y += (tall ? 84 : 92) * u;
    if (weekly) {
      text(h, "MOST ACTIVE NOW", sx, y + 22 * u, {
        size: 18,
        color: alpha(ink, 0.6),
        face: "mono",
        weight: 700,
        track: 3,
      });
      y += 30 * u;
      text(h, (R.region || "Quiet everywhere").toUpperCase(), sx, y + 46 * u, {
        size: tall ? 40 : 46,
        color: R.region ? hc : alpha(ink, 0.7),
        glow: R.region ? alpha(hc, 0.6) : undefined,
      });
      y += (tall ? 70 : 78) * u;
      const nw = text(h, R.wN.toLocaleString("en-US"), sx, y + 50 * u, {
        size: 56,
        color: zc,
        glow: alpha(zc, 0.6),
      });
      text(h, noun, sx + nw + 14 * u, y + 32 * u, {
        size: 22,
        color: ink,
        face: "body",
        weight: 700,
      });
      text(
        h,
        "within a week of this date, U.S.",
        sx + nw + 14 * u,
        y + 56 * u,
        {
          size: 18,
          color: alpha(ink, 0.65),
          face: "body",
          weight: 600,
        },
      );
      y += (tall ? 82 : 96) * u;
    } else {
      const nw = text(h, n.toLocaleString("en-US"), sx, y + 50 * u, {
        size: 56,
        color: zc,
        glow: alpha(zc, 0.6),
      });
      text(h, noun, sx + nw + 14 * u, y + 32 * u, {
        size: 22,
        color: ink,
        face: "body",
        weight: 700,
      });
      text(
        h,
        kind === "tornadoes" ? "by damage survey, U.S." : "issued, U.S.",
        sx + nw + 14 * u,
        y + 56 * u,
        { size: 18, color: alpha(ink, 0.65), face: "body", weight: 600 },
      );
      y += (tall ? 82 : 96) * u;

      // The weeks of this year so far, on a 52 week strip.
      const stripH = (tall ? 120 : 150) * u;
      const bw = sw / 52;
      const base = y + stripH;
      const wNow = (tNow - yStart) / WEEK;
      prep.perWeek.forEach((v, i) => {
        if (i > wNow) return;
        const q = v / prep.weekTop;
        const bh = Math.max(3 * u, q * (stripH - 10 * u));
        g.fillStyle = ramp[Math.max(1, Math.min(5, Math.floor(q * 5.99)))];
        if (i === Math.floor(wNow)) {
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
      });
      g.strokeStyle = alpha(ink, 0.14);
      g.lineWidth = 1 * u;
      g.beginPath();
      g.moveTo(sx, base + 1 * u);
      g.lineTo(sx + sw, base + 1 * u);
      g.stroke();
      for (let m = 0; m < 12; m++)
        text(h, MONTHS[m], sx + ((m * 52) / 12 + 2) * bw, base + 24 * u, {
          size: 15,
          color: alpha(ink, 0.5),
          face: "mono",
          weight: 700,
          align: "center",
        });
      y = base + (tall ? 48 : 60) * u;

      // Your state's tally.
      const cardH = (tall ? 120 : 132) * u;
      if (y + cardH < side.y + side.h - 30 * u) {
        let mineNow = 0;
        for (let i = 0; i < n; i++) if (ev[i].st === st) mineNow++;
        glass(h, sx, y, sw, cardH, {
          edge: alpha(sc, 0.7),
          a: 0.55,
          glow: 0.3,
        });
        text(h, (STATE_NAME[st] ?? st).toUpperCase(), sx + 22 * u, y + 40 * u, {
          size: 28,
          color: sc,
          track: 1,
        });
        text(
          h,
          `${mineNow.toLocaleString("en-US")} ${noun.toUpperCase()}`,
          sx + 22 * u,
          y + 78 * u,
          {
            size: 24,
            color: ink,
          },
        );
        text(
          h,
          prep.peakM >= 0
            ? `Busiest month this year: ${new Date(Date.UTC(year, prep.peakM, 15)).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" })}`
            : "None yet this year",
          sx + 22 * u,
          y + 108 * u,
          { size: 18, color: alpha(ink, 0.7), face: "body", weight: 600 },
        );
        y += cardH + 18 * u;
      }
    }
    if (y < side.y + side.h)
      text(
        h,
        kind === "tornadoes"
          ? "NWS Damage Assessment Toolkit. Surveys can take days, so the newest may be missing."
          : "Iowa Environmental Mesonet's archive of NWS warnings. Starts over each January 1.",
        sx,
        Math.min(side.y + side.h - 6 * u, y + 24 * u),
        { size: 15, color: alpha(ink, 0.5), face: "body", weight: 600 },
      );
    g.restore();

    /* ---------- So far this year */
    if (t >= B.here.at && t < B.end.at + 0.4) {
      const lt = t - B.here.at;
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
      text(h, `SO FAR IN ${year}`, cx + 28 * u, cy + 42 * u, {
        size: 20,
        color: hc,
        face: "mono",
        weight: 800,
        track: 2.5,
      });
      riseText(
        h,
        `${ev.length.toLocaleString("en-US")} ${kind === "tornadoes" ? "TORNADOES" : "WARNINGS"}`,
        cx + 28 * u,
        cy + 104 * u,
        clamp01(span(lt, 0.15, 0.7)),
        { size: 54, color: ink, align: "left", glow: alpha(hc, 0.6) },
      );
      text(
        h,
        ev.length
          ? `${prep.mine.toLocaleString("en-US")} in ${STATE_NAME[st] ?? st} · the map starts over January 1`
          : `None yet: the ${year} map fills in with the first one`,
        cx + 28 * u,
        cy + 142 * u,
        { size: 20, color: alpha(ink, 0.75), face: "body", weight: 600 },
      );
      g.restore();
      if (lt < 0.5) flash(h, at(B.here.at), hc, 0.45, 0.14);
      if (lt < 1.2)
        sparks(h, cx + cw - 70 * u, cy + ch / 2, lt, {
          seed: 17,
          color: hc,
          n: 24,
          reach: 200,
        });
    }

    /* ---------- The end card */
    if (t >= B.end.at) {
      const lt = t - B.end.at;
      g.save();
      g.globalAlpha = smooth(clamp01(lt / 0.5));
      g.fillStyle = "rgba(2,3,8,0.72)";
      g.fillRect(0, 0, w, H);
      riseText(
        h,
        `${year} IN TORNADOES`,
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
