"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Recipe } from "@/lib/models/core";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useMapScene, useScene } from "../core";
import { LegendCard } from "./kit";
import {
  Hud,
  alpha,
  dayTicks,
  drawTimeChip,
  rr,
  stamp,
  useClipLoop,
  type HudCtx,
} from "./video/clip";
import { hex } from "./video/field";
import {
  blend,
  corners,
  feather,
  cycleMs,
  hash,
  makeGrid,
  mercHeight,
  projector,
  readNewest,
  sample,
  thin,
} from "./video/grid";
import { LEVEL_WORD, riskAt, useRiskDays, type RiskDay } from "./video/risk";
import sc from "./Scenes.module.css";

/**
 * Jet Stream Ribbon (Jay's Social Corner, pick z02-09): the GFS 250 mb jet over North America as a
 * glowing ribbon that moves through the coming days, thousands of streaks racing along it, the jet
 * core's speed riding with it, and "storms ride here" where the jet digs over one of SPC's Day 1
 * to 3 severe areas while the clock is inside that day. The wind is read from NOAA on this device
 * (the frame worker, one degree points), so every picture is drawn fresh at any second.
 */
type Run = { tpl: string | null; cycles: string[]; hours: number[] };
type Seq = {
  hours: number[];
  u: Float32Array[];
  v: Float32Array[];
  spd: Float32Array[];
  /** The fastest point of each hour (a weighted middle of the core around it). */
  core: { lat: number; lon: number; kt: number }[];
};

const BOX = makeGrid({ s: 16, n: 62, w: -138, e: -52, d: 1 });
const edge = (lat: number, lon: number) => feather(BOX, lat, lon);
const KT = 1.943844;
const INTRO = 1;
const RUN = 12.5;
const HOLD = 2.5;
export const JET_CLIP = INTRO + RUN + HOLD;
/** Speeds on the ribbon's color ramp (kt). */
export const JET_STOPS = [60, 80, 100, 120, 140, 160, 180];
const U: Recipe = { key: "jetu", match: ":UGRD:250 mb:" } as Recipe;
const V: Recipe = { key: "jetv", match: ":VGRD:250 mb:" } as Recipe;
/** Degrees a streak travels per knot per second of video. */
const FLOW = 0.032;
const LIFE = 1.7;
const DT = 1 / 30;
const TRAIL = 10;

export default function JetRibbon() {
  const ctx = useScene();
  const colors = useColors();
  const span = Math.min(168, Math.max(48, Number(ctx.opt.span) || 120));
  const { data: run, failed: noRun } = useFeed<Run>(
    "/api/models/run?model=gfs",
    900_000,
  );
  const risk = useRiskDays();
  const cycle = run?.cycles[0] ?? "";
  const [seq, setSeq] = useState<Seq | null>(null);
  const [note, setNote] = useState("Reading the jet stream");
  const [failed, setFailed] = useState(false);
  const [used, setUsed] = useState("");

  useEffect(() => {
    if (!run?.tpl || !cycle) return;
    let live = true;
    (async () => {
      if (typeof Worker !== "function") return setFailed(true);
      const hours = thin(
        run.hours.filter((h) => h % 6 === 0 && h <= span),
        span / 6 + 1,
      );
      const got = await readNewest({
        tpl: run.tpl!.replace("0p25", "0p50"),
        cycles: run.cycles,
        hours,
        recipes: [U, V],
        grid: BOX,
        live: () => live,
        note: (s) => setNote(s),
      });
      if (!live) return;
      if (got.hours.length < 4) return setFailed(true);
      const u = got.fields.map((f) => f[0].map((x) => x * KT));
      const v = got.fields.map((f) => f[1].map((x) => x * KT));
      const spd = u.map((a, k) => a.map((x, i) => Math.hypot(x, v[k][i])));
      setUsed(got.cycle);
      setSeq({ hours: got.hours, u, v, spd, core: spd.map(coreOf) });
    })().catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
    // One read per run and span.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cycle, span]);

  const ramp = useMemo(
    () => JET_STOPS.map((_, q) => hex(tvc(colors, `tv:jet:${q}`))),
    [colors],
  );
  const start = used ? cycleMs(used) : 0;
  const tz = "America/Chicago";

  // Which two hours the picture sits between at second `sec`.
  const at = (sec: number) => {
    const t = sec % JET_CLIP;
    const q = Math.min(1, Math.max(0, (t - INTRO) / RUN));
    const n = seq?.hours.length ?? 1;
    const f = q * (n - 1);
    const i = Math.min(Math.floor(f), Math.max(0, n - 2));
    const k = f - i;
    const j = Math.min(i + 1, n - 1);
    const fh = seq ? seq.hours[i] + (seq.hours[j] - seq.hours[i]) * k : 0;
    return { i, j, k, fh, ms: start + fh * 3_600_000 };
  };

  const dc = useRef<HTMLCanvasElement | null>(null);
  const work = useRef<{
    rib: HTMLCanvasElement;
    img: ImageData;
    px: Float32Array;
    U: Float32Array;
    V: Float32Array;
    S: Float32Array;
  } | null>(null);

  useClipLoop((sec) => {
    const c = dc.current;
    const w = work.current;
    if (!c || !w || !seq) return;
    const { i, j, k, ms } = at(sec);
    blend(seq.u[i], seq.u[j], k, w.U);
    blend(seq.v[i], seq.v[j], k, w.V);
    blend(seq.spd[i], seq.spd[j], k, w.S);
    const g = c.getContext("2d")!;
    const W = c.width;
    const H = c.height;
    const to = projector(BOX, W, H);
    g.clearRect(0, 0, W, H);

    // SPC's severe area for the day the clock is in, under the ribbon.
    const r = riskAt(risk, ms);
    if (r) {
      const fade = Math.min(1, r.k / 0.08, (1 - r.k) / 0.06);
      for (const a of r.d.areas) {
        g.beginPath();
        for (const ring of a.rings)
          ring.forEach(([lon, lat], n) => {
            const [x, y] = to(lat, lon);
            if (n) g.lineTo(x, y);
            else g.moveTo(x, y);
          });
        g.fillStyle = alpha(a.fill, 0.2 * fade);
        g.fill("evenodd");
        g.lineWidth = W / 700;
        g.strokeStyle = alpha(a.fill, 0.75 * fade);
        g.stroke();
      }
    }

    // The ribbon: speed painted small, laid twice (a wide blur for the glow, then the core).
    const { rib, img, px } = w;
    const d = img.data;
    for (let p = 0, o = 0; p < px.length; p += 2, o += 4) {
      const s = sample(BOX, w.S, px[p], px[p + 1]);
      if (!(s > 50)) {
        d[o + 3] = 0;
        continue;
      }
      const f = Math.min(
        JET_STOPS.length - 1.001,
        Math.max(0, (s - JET_STOPS[0]) / 20),
      );
      const a0 = Math.floor(f);
      const t = f - a0;
      const A = ramp[a0];
      const B = ramp[a0 + 1];
      d[o] = A[0] + (B[0] - A[0]) * t;
      d[o + 1] = A[1] + (B[1] - A[1]) * t;
      d[o + 2] = A[2] + (B[2] - A[2]) * t;
      d[o + 3] =
        255 * Math.min(0.92, ((s - 50) / 60) ** 1.4) * edge(px[p], px[p + 1]);
    }
    rib.getContext("2d")!.putImageData(img, 0, 0);
    g.save();
    g.imageSmoothingQuality = "high";
    g.globalCompositeOperation = "lighter";
    g.filter = `blur(${Math.round(W / 90)}px)`;
    g.globalAlpha = 0.75;
    g.drawImage(rib, 0, 0, W, H);
    g.filter = "none";
    g.globalCompositeOperation = "source-over";
    g.globalAlpha = 0.62;
    g.drawImage(rib, 0, 0, W, H);
    g.restore();

    // Streaks racing along the jet: each one is born, flows and fades on its own clock, so any
    // second draws the same (a video made in parts lines up).
    const N = ctx.tier === "low" ? 450 : 1100;
    g.save();
    g.globalCompositeOperation = "lighter";
    g.lineCap = "round";
    g.lineWidth = W / 760;
    const xs = new Float32Array(TRAIL);
    const ys = new Float32Array(TRAIL);
    for (let p = 0; p < N; p++) {
      const t = sec + hash(p, 7) * LIFE;
      const gen = Math.floor(t / LIFE);
      const age = t - gen * LIFE;
      let lat = 0;
      let lon = 0;
      let ok = false;
      for (let tr = 0; tr < 8 && !ok; tr++) {
        lat = BOX.s + hash(p * 13 + tr, gen) * (BOX.n - BOX.s);
        lon = BOX.w + hash(p * 29 + tr, gen + 977) * (BOX.e - BOX.w);
        ok = sample(BOX, w.S, lat, lon) > 72;
      }
      if (!ok) continue;
      const steps = Math.floor(age / DT);
      let n = 0;
      let s = 0;
      for (let st = 0; st <= steps; st++) {
        const [x, y] = to(lat, lon);
        xs[n % TRAIL] = x;
        ys[n % TRAIL] = y;
        n++;
        const uu = sample(BOX, w.U, lat, lon);
        const vv = sample(BOX, w.V, lat, lon);
        if (!Number.isFinite(uu) || !Number.isFinite(vv)) break;
        s = Math.hypot(uu, vv);
        lon +=
          (uu * FLOW * DT) / Math.max(0.3, Math.cos((lat * Math.PI) / 180));
        lat += vv * FLOW * DT;
      }
      if (n < 2) continue;
      const life = Math.min(1, age / 0.25, (LIFE - age) / 0.35);
      const a = life * Math.min(1, Math.max(0, (s - 55) / 45)) * edge(lat, lon);
      if (a <= 0.02) continue;
      const f = Math.min(
        JET_STOPS.length - 1,
        Math.max(0, Math.round((s - 60) / 20)),
      );
      const col = ramp[f];
      const m = Math.min(n, TRAIL);
      g.strokeStyle = `rgba(${Math.min(255, col[0] + 60)},${Math.min(255, col[1] + 60)},${Math.min(255, col[2] + 60)},${(0.85 * a).toFixed(3)})`;
      g.beginPath();
      for (let q = 0; q < m; q++) {
        const z = (n - m + q) % TRAIL;
        if (q) g.lineTo(xs[z], ys[z]);
        else g.moveTo(xs[z], ys[z]);
      }
      g.stroke();
    }
    g.restore();
  }, !!seq);

  useMapScene(
    (kit) => {
      if (!seq) return;
      const W = ctx.tier === "low" ? 900 : 1500;
      const H = mercHeight(BOX, W);
      const c = document.createElement("canvas");
      c.width = W;
      c.height = H;
      dc.current = c;
      const rib = document.createElement("canvas");
      rib.width = Math.round(W / 4);
      rib.height = Math.round(H / 4);
      // Each small pixel's lat/lon, worked out once (the rows are Mercator rows).
      const px = new Float32Array(rib.width * rib.height * 2);
      const mTop = Math.log(Math.tan(Math.PI / 4 + (BOX.n * Math.PI) / 360));
      const mBot = Math.log(Math.tan(Math.PI / 4 + (BOX.s * Math.PI) / 360));
      for (let y = 0; y < rib.height; y++) {
        const m = mTop + ((y + 0.5) / rib.height) * (mBot - mTop);
        const lat = (Math.atan(Math.sinh(m)) * 180) / Math.PI;
        for (let x = 0; x < rib.width; x++) {
          const o = (y * rib.width + x) * 2;
          px[o] = lat;
          px[o + 1] = BOX.w + ((x + 0.5) / rib.width) * (BOX.e - BOX.w);
        }
      }
      const n = BOX.nx * BOX.ny;
      work.current = {
        rib,
        img: new ImageData(rib.width, rib.height),
        px,
        U: new Float32Array(n),
        V: new Float32Array(n),
        S: new Float32Array(n),
      };
      kit.src("jet-data", {
        type: "canvas",
        canvas: c,
        animate: true,
        coordinates: corners(BOX),
      });
      kit.layer({
        id: "jet-data",
        type: "raster",
        source: "jet-data",
        paint: {
          "raster-opacity": 1,
          "raster-fade-duration": 0,
          "raster-resampling": "linear",
        },
      });
      const cam = kit.fit(
        ctx.portrait ? [-128, 22, -64, 54] : [-130, 20, -60, 56],
      );
      kit.shot(cam, { ...cam, zoom: cam.zoom + 0.12 });
      ctx.done();
      return () => {
        dc.current = null;
        work.current = null;
      };
    },
    [seq],
  );

  const peak = useMemo(
    () => (seq ? Math.max(...seq.core.map((c) => c.kt)) : 0),
    [seq],
  );
  useEffect(() => {
    ctx.title({
      kick: "Jet stream",
      title: "Jet Stream|Ribbon",
      sub: seq
        ? `GFS model 250 mb winds, the next ${Math.round(seq.hours[seq.hours.length - 1] / 24)} days · peak ${Math.round(peak)} kt`
        : "GFS model 250 mb winds",
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seq, peak]);
  useEffect(() => {
    if (noRun || failed) ctx.done();
    // ctx.done is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noRun, failed]);

  const draw = (h: HudCtx) => {
    if (!seq) return;
    const { g, w, u } = h;
    const { i, j, k, fh, ms } = at(h.sec);
    const last = seq.hours[seq.hours.length - 1];
    const accent = tvc(colors, "tv:vid:edge");
    const panel = tvc(colors, "tv:vid:panel");
    const chipW = 340;
    const chipX = w - (chipW + (h.portrait ? 32 : 40)) * u;
    const chipY = h.portrait ? h.h * 0.205 : 40 * u;
    drawTimeChip(h, {
      x: chipX,
      y: chipY,
      w: chipW,
      stamp: stamp(start + fh * 3_600_000, tz),
      p: last ? fh / last : 0,
      ticks: dayTicks(start, start + last * 3_600_000, tz),
      accent,
      panel,
      tag: "FORECAST",
    });
    const m = ctx.map as unknown as {
      project: (l: [number, number]) => { x: number; y: number };
    } | null;
    if (!m) return;

    // The jet core, riding with the fastest air (it fades across a jump to another core).
    const a = seq.core[i];
    const b = seq.core[j];
    const far = Math.hypot(a.lat - b.lat, a.lon - b.lon) > 12;
    const cores = far
      ? [
          { c: a, o: 1 - Math.min(1, k * 2) },
          { c: b, o: Math.max(0, k * 2 - 1) },
        ]
      : [
          {
            c: {
              lat: a.lat + (b.lat - a.lat) * k,
              lon: a.lon + (b.lon - a.lon) * k,
              kt: a.kt + (b.kt - a.kt) * k,
            },
            o: 1,
          },
        ];
    const hot = `rgb(${ramp[Math.min(ramp.length - 1, 5)].join(",")})`;
    for (const { c, o } of cores) {
      if (o <= 0.02) continue;
      const s = m.project([c.lon, c.lat]);
      const pulse = (h.sec * 0.9) % 1;
      g.save();
      g.globalAlpha = o;
      g.strokeStyle = alpha(hot, 0.9 * (1 - pulse));
      g.lineWidth = 3 * u;
      g.beginPath();
      g.arc(s.x, s.y, (10 + pulse * 34) * u, 0, Math.PI * 2);
      g.stroke();
      g.beginPath();
      g.arc(s.x, s.y, 7 * u, 0, Math.PI * 2);
      g.fillStyle = "#fff";
      g.shadowColor = hot;
      g.shadowBlur = 18 * u;
      g.fill();
      g.shadowBlur = 0;
      const txt = `${Math.round(c.kt)} KT`;
      g.font = `800 ${38 * u}px ${h.font.display}`;
      const tw = g.measureText(txt).width;
      const bw = Math.max(tw, 150 * u) + 28 * u;
      const bx = Math.min(w - bw - 16 * u, Math.max(16 * u, s.x + 22 * u));
      // Above the dot, unless that runs into the clock chip.
      const up = s.y - 92 * u;
      const by =
        up < chipY + 170 * u && bx + bw > chipX - 10 * u ? s.y + 24 * u : up;
      rr(g, bx, by, bw, 74 * u, 16 * u);
      g.fillStyle = alpha(panel, 0.9);
      g.fill();
      g.lineWidth = 2 * u;
      g.strokeStyle = alpha(hot, 0.9);
      g.stroke();
      g.textAlign = "left";
      g.textBaseline = "alphabetic";
      g.font = `700 ${14 * u}px ${h.font.mono}`;
      g.letterSpacing = `${1.8 * u}px`;
      g.fillStyle = alpha(h.ink, 0.75);
      g.fillText("JET CORE", bx + 14 * u, by + 24 * u);
      g.letterSpacing = "0px";
      g.font = `800 ${38 * u}px ${h.font.display}`;
      g.fillStyle = hot;
      g.fillText(txt, bx + 14 * u, by + 62 * u);
      g.restore();
    }

    // "Storms ride here": the jet over SPC's severe area for the day on the clock.
    const r = riskAt(risk, ms);
    if (r?.d.at) {
      const S = blend(seq.spd[i], seq.spd[j], k);
      const over = jetOver(S, r.d);
      if (over >= 50) {
        const fade = Math.min(1, r.k / 0.1, (1 - r.k) / 0.08);
        ride(h, m.project(r.d.at), r.d, over, fade, colors);
      }
    }
  };

  if (noRun || failed)
    return (
      <p className={sc.note}>This model run isn&apos;t answering right now</p>
    );
  if (!seq) return <p className={sc.note}>{note}</p>;
  const run0 = used ? `${used.slice(8)}Z` : "";
  return (
    <>
      <Hud draw={draw} />
      <LegendCard
        title="Jet stream wind, knots (model forecast)"
        items={Array.from({ length: 13 }, (_, q) => {
          const a = ramp[Math.floor(q / 2)];
          const b = ramp[Math.min(ramp.length - 1, Math.ceil(q / 2))];
          return {
            label: String(60 + q * 10),
            color: `rgb(${a.map((x, c) => Math.round((x + b[c]) / 2)).join(",")})`,
          };
        })}
        foot={`GFS ${run0} run · 250 mb, about 34,000 feet · through hour ${seq.hours[seq.hours.length - 1]}${risk.length ? " · severe areas are SPC's" : ""}`}
      />
    </>
  );
}

/** A grid point far enough inside the box for its tag to sit over the map. */
const inside = (i: number) => {
  const x = i % BOX.nx;
  const y = Math.floor(i / BOX.nx);
  return x >= 8 && x < BOX.nx - 10 && y >= 6 && y < BOX.ny - 6;
};

/** The fastest point of an hour, nudged to the weighted middle of the core around it. */
function coreOf(s: Float32Array) {
  let best = 0;
  let at = 0;
  for (let i = 0; i < s.length; i++)
    if (s[i] > best && inside(i)) {
      best = s[i];
      at = i;
    }
  const ax = at % BOX.nx;
  const ay = Math.floor(at / BOX.nx);
  let wx = 0;
  let wy = 0;
  let sw = 0;
  for (let dy = -4; dy <= 4; dy++)
    for (let dx = -4; dx <= 4; dx++) {
      const x = ax + dx;
      const y = ay + dy;
      if (x < 0 || y < 0 || x >= BOX.nx || y >= BOX.ny) continue;
      const v = s[y * BOX.nx + x];
      if (!(v > best * 0.85)) continue;
      const q = (v - best * 0.85) ** 2;
      wx += x * q;
      wy += y * q;
      sw += q;
    }
  const x = sw ? wx / sw : ax;
  const y = sw ? wy / sw : ay;
  return { lat: BOX.s + y * BOX.d, lon: BOX.w + x * BOX.d, kt: best };
}

/** The strongest jet wind over (or within 3 degrees of) the day's severe area. */
function jetOver(S: Float32Array, d: RiskDay) {
  if (!d.box) return 0;
  const [w, s, e, n] = d.box;
  let best = 0;
  for (let lat = s - 3; lat <= n + 3; lat += 1)
    for (let lon = w - 3; lon <= e + 3; lon += 1) {
      const v = sample(BOX, S, lat, lon);
      if (v > best) best = v;
    }
  return best;
}

/** The "storms ride here" call-out tied to the middle of the day's highest level. */
function ride(
  h: HudCtx,
  s: { x: number; y: number },
  d: RiskDay,
  kt: number,
  fade: number,
  colors: Record<string, string>,
) {
  const { g, w, u } = h;
  const col = tvc(colors, "tv:jet:ride");
  const panel = tvc(colors, "tv:vid:panel");
  const day = d.day === 1 ? "TODAY" : d.day === 2 ? "TOMORROW" : "DAY 3";
  const line2 = `${day} · LEVEL ${d.top} ${LEVEL_WORD[d.top].toUpperCase()} · JET ${Math.round(kt)} KT`;
  g.save();
  g.globalAlpha = Math.max(0, Math.min(1, fade));
  g.font = `700 ${15 * u}px ${h.font.mono}`;
  const w2 = g.measureText(line2).width;
  g.font = `800 ${44 * u}px ${h.font.display}`;
  const w1 = g.measureText("STORMS RIDE HERE").width;
  const bw = Math.max(w1, w2) + 40 * u;
  const bh = 98 * u;
  const below = s.y < h.h * 0.55;
  const bx = Math.min(w - bw - 16 * u, Math.max(16 * u, s.x - bw / 2));
  const by = below ? s.y + 54 * u : s.y - 54 * u - bh;
  // A beating marker on the severe area, tied to the card.
  const beat = (h.sec * 1.2) % 1;
  g.strokeStyle = alpha(col, 0.85 * (1 - beat));
  g.lineWidth = 3 * u;
  g.beginPath();
  g.arc(s.x, s.y, (12 + beat * 40) * u, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  g.arc(s.x, s.y, 8 * u, 0, Math.PI * 2);
  g.fillStyle = col;
  g.shadowColor = col;
  g.shadowBlur = 20 * u;
  g.fill();
  g.shadowBlur = 0;
  g.beginPath();
  g.moveTo(s.x, s.y + (below ? 10 : -10) * u);
  g.lineTo(s.x, below ? by : by + bh);
  g.strokeStyle = alpha(col, 0.9);
  g.lineWidth = 2.5 * u;
  g.stroke();
  rr(g, bx, by, bw, bh, 18 * u);
  g.fillStyle = alpha(panel, 0.92);
  g.fill();
  g.lineWidth = 2.5 * u;
  g.strokeStyle = col;
  g.stroke();
  g.textAlign = "left";
  g.textBaseline = "alphabetic";
  g.font = `800 ${44 * u}px ${h.font.display}`;
  g.fillStyle = col;
  g.fillText("STORMS RIDE HERE", bx + 20 * u, by + 50 * u);
  g.font = `700 ${15 * u}px ${h.font.mono}`;
  g.letterSpacing = `${1.4 * u}px`;
  g.fillStyle = alpha(h.ink, 0.85);
  g.fillText(line2, bx + 20 * u, by + 80 * u);
  g.restore();
}
