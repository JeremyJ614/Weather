"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Recipe } from "@/lib/models/core";
import { MODEL_CITIES } from "@/lib/models/cities";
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
import { pickCallouts, type Rect } from "./video/callouts";
import { hex } from "./video/field";
import {
  blend,
  corners,
  feather,
  cycleMs,
  makeGrid,
  mercHeight,
  projector,
  readNewest,
  sample,
  thin,
  type Grid,
} from "./video/grid";
import { LEVEL_WORD, riskAt, useRiskDays } from "./video/risk";
import sc from "./Scenes.module.css";

/**
 * Gulf Moisture Return (Jay's Social Corner, pick z02-10): the model's 2 m dew points pouring
 * north off the Gulf ahead of a severe setup, the 60 °F line glowing as it climbs, the cities it
 * reaches lighting up with the hour the moisture arrives, and SPC's severe area appearing for the
 * day the clock is in, so the picture says why that day is dangerous. Read from NOAA on this
 * device (the frame worker), painted and contoured here at any second.
 */
type P = Recipe & { key: string; hours?: number[] };
type Run = {
  tpl: string | null;
  cycles: string[];
  hours: number[];
  params: P[];
};
type Seq = {
  hours: number[];
  dew: Float32Array[];
  /** The cities the 60 °F line reaches, with the hour it arrives (fractional picture index). */
  arrive: { n: string; lat: number; lon: number; at: number }[];
  /** How far north the 60 °F line reaches at each picture, central U.S. (latitude). */
  reach: number[];
};

const BOX = makeGrid({ s: 16, n: 49, w: -112, e: -64, d: 0.5 });
const edge = (lat: number, lon: number) => feather(BOX, lat, lon);
const STOPS = [50, 55, 60, 65, 70, 75];
const LINE = 60;
const INTRO = 1;
const RUN = 12.5;
const HOLD = 3;
export const MOIST_CLIP = INTRO + RUN + HOLD;

export default function GulfMoisture() {
  const ctx = useScene();
  const colors = useColors();
  const model = ctx.opt.model === "hrrr" ? "hrrr" : "gfs";
  const span = Math.min(
    model === "hrrr" ? 48 : 120,
    Math.max(12, Number(ctx.opt.span) || (model === "hrrr" ? 18 : 72)),
  );
  const { data: run, failed: noRun } = useFeed<Run>(
    `/api/models/run?model=${model}`,
    900_000,
  );
  const risk = useRiskDays();
  const p = run?.params.find((x) => x.key === "dpt2m");
  const cycle = run?.cycles[0] ?? "";
  const [seq, setSeq] = useState<Seq | null>(null);
  const [note, setNote] = useState("Reading the moisture forecast");
  const [failed, setFailed] = useState(false);
  const [used, setUsed] = useState("");

  useEffect(() => {
    if (!run?.tpl || !p || !cycle) return;
    let live = true;
    (async () => {
      if (typeof Worker !== "function") return setFailed(true);
      const hours = thin(
        (p.hours ?? run.hours).filter((h) => h <= span),
        25,
      );
      if (hours.length < 4) return setFailed(true);
      const got = await readNewest({
        tpl: model === "gfs" ? run.tpl!.replace("0p25", "0p50") : run.tpl!,
        cycles: run.cycles,
        hours,
        recipes: [p],
        grid: BOX,
        live: () => live,
        note: (s) => setNote(s),
      });
      if (!live) return;
      if (got.hours.length < 4) return setFailed(true);
      const dew = got.fields.map((f) => f[0]);
      setUsed(got.cycle);
      setSeq({
        hours: got.hours,
        dew,
        arrive: arrivals(dew),
        reach: dew.map(reachOf),
      });
    })().catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
    // One read per run, model and span.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cycle, model, span, !!p]);

  const ramp = useMemo(
    () => STOPS.map((_, q) => hex(tvc(colors, `tv:moist:${q}`))),
    [colors],
  );
  const start = used ? cycleMs(used) : 0;
  const tz = "America/Chicago";

  const at = (sec: number) => {
    const t = sec % MOIST_CLIP;
    const q = Math.min(1, Math.max(0, (t - INTRO) / RUN));
    const n = seq?.hours.length ?? 1;
    const f = q * (n - 1);
    const i = Math.min(Math.floor(f), Math.max(0, n - 2));
    const k = f - i;
    const j = Math.min(i + 1, n - 1);
    const fh = seq ? seq.hours[i] + (seq.hours[j] - seq.hours[i]) * k : 0;
    return { i, j, k, f, fh, ms: start + fh * 3_600_000, end: t - INTRO - RUN };
  };

  const dc = useRef<HTMLCanvasElement | null>(null);
  const work = useRef<{
    small: HTMLCanvasElement;
    img: ImageData;
    px: Float32Array;
    D: Float32Array;
    /** The box's soft edge, laid over each picture so nothing ends in a hard line. */
    mask: HTMLCanvasElement;
  } | null>(null);

  useClipLoop((sec) => {
    const c = dc.current;
    const w = work.current;
    if (!c || !w || !seq) return;
    const { i, j, k, ms } = at(sec);
    blend(seq.dew[i], seq.dew[j], k, w.D);
    const g = c.getContext("2d")!;
    const W = c.width;
    const H = c.height;
    const to = projector(BOX, W, H);
    g.clearRect(0, 0, W, H);

    // The dew points, painted small and laid smooth.
    const { small, img, px } = w;
    const d = img.data;
    for (let q = 0, o = 0; q < px.length; q += 2, o += 4) {
      const v = sample(BOX, w.D, px[q], px[q + 1]);
      if (!(v > 46)) {
        d[o + 3] = 0;
        continue;
      }
      const f = Math.min(STOPS.length - 1.001, Math.max(0, (v - STOPS[0]) / 5));
      const a0 = Math.floor(f);
      const t = f - a0;
      const A = ramp[a0];
      const B = ramp[a0 + 1];
      d[o] = A[0] + (B[0] - A[0]) * t;
      d[o + 1] = A[1] + (B[1] - A[1]) * t;
      d[o + 2] = A[2] + (B[2] - A[2]) * t;
      d[o + 3] =
        255 *
        Math.min(0.82, Math.max(0, (v - 46) / 14) ** 1.2) *
        edge(px[q], px[q + 1]);
    }
    small.getContext("2d")!.putImageData(img, 0, 0);
    g.save();
    g.imageSmoothingQuality = "high";
    g.drawImage(small, 0, 0, W, H);
    g.restore();

    // SPC's severe area for the day on the clock, over the moisture.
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
        g.fillStyle = alpha(a.fill, 0.16 * fade);
        g.fill("evenodd");
        g.setLineDash([W / 160, W / 260]);
        g.lineWidth = W / 600;
        g.strokeStyle = alpha(a.fill, 0.95 * fade);
        g.stroke();
        g.setLineDash([]);
      }
    }

    // The 60 °F line: a wide glow, then a bright core.
    const line = tvc(colors, "tv:moist:line");
    const segs = contour(BOX, w.D, LINE);
    const path = new Path2D();
    for (let q = 0; q < segs.length; q += 4) {
      const [x0, y0] = to(segs[q], segs[q + 1]);
      const [x1, y1] = to(segs[q + 2], segs[q + 3]);
      path.moveTo(x0, y0);
      path.lineTo(x1, y1);
    }
    g.save();
    g.lineCap = "round";
    g.lineJoin = "round";
    g.globalCompositeOperation = "lighter";
    g.filter = `blur(${Math.round(W / 220)}px)`;
    g.strokeStyle = alpha(line, 0.85);
    g.lineWidth = W / 140;
    g.stroke(path);
    g.filter = "none";
    g.globalCompositeOperation = "source-over";
    g.strokeStyle = line;
    g.lineWidth = W / 520;
    g.stroke(path);
    g.globalCompositeOperation = "destination-in";
    g.drawImage(w.mask, 0, 0, W, H);
    g.restore();
  }, !!seq);

  useMapScene(
    (kit) => {
      if (!seq) return;
      const W = ctx.tier === "low" ? 1000 : 1600;
      const H = mercHeight(BOX, W);
      const c = document.createElement("canvas");
      c.width = W;
      c.height = H;
      dc.current = c;
      const small = document.createElement("canvas");
      small.width = Math.round(W / 4);
      small.height = Math.round(H / 4);
      const px = new Float32Array(small.width * small.height * 2);
      const mTop = Math.log(Math.tan(Math.PI / 4 + (BOX.n * Math.PI) / 360));
      const mBot = Math.log(Math.tan(Math.PI / 4 + (BOX.s * Math.PI) / 360));
      for (let y = 0; y < small.height; y++) {
        const m = mTop + ((y + 0.5) / small.height) * (mBot - mTop);
        const lat = (Math.atan(Math.sinh(m)) * 180) / Math.PI;
        for (let x = 0; x < small.width; x++) {
          const o = (y * small.width + x) * 2;
          px[o] = lat;
          px[o + 1] = BOX.w + ((x + 0.5) / small.width) * (BOX.e - BOX.w);
        }
      }
      const mask = document.createElement("canvas");
      mask.width = small.width;
      mask.height = small.height;
      const mg = mask.getContext("2d")!;
      const mi = mg.createImageData(mask.width, mask.height);
      for (let q = 0; q < px.length; q += 2)
        mi.data[q * 2 + 3] = 255 * edge(px[q], px[q + 1]);
      mg.putImageData(mi, 0, 0);
      work.current = {
        mask,
        small,
        img: new ImageData(small.width, small.height),
        px,
        D: new Float32Array(BOX.nx * BOX.ny),
      };
      kit.src("moist-data", {
        type: "canvas",
        canvas: c,
        animate: true,
        coordinates: corners(BOX),
      });
      kit.layer({
        id: "moist-data",
        type: "raster",
        source: "moist-data",
        paint: {
          "raster-opacity": 1,
          "raster-fade-duration": 0,
          "raster-resampling": "linear",
        },
      });
      const cam = kit.fit(
        ctx.portrait ? [-99, 20, -73, 40] : [-108, 22, -70, 45],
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

  const gain = seq
    ? Math.round((Math.max(...seq.reach) - seq.reach[0]) * 69)
    : 0;
  useEffect(() => {
    ctx.title({
      kick: "Severe weather fuel",
      title: "Gulf Moisture|Return",
      sub: seq
        ? gain >= 60
          ? `${model === "hrrr" ? "HRRR" : "GFS"} model dew points · the 60° line climbs about ${gain} miles north`
          : `${model === "hrrr" ? "HRRR" : "GFS"} model dew points, the next ${seq.hours[seq.hours.length - 1]} hours`
        : "Model dew points",
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seq, gain, model]);
  useEffect(() => {
    if (noRun || failed) ctx.done();
    // ctx.done is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noRun, failed]);

  const cityShow = useRef<{ ci: number; box: Rect }[] | null>(null);
  const cityKey = useRef("");
  const draw = (h: HudCtx) => {
    if (!seq) return;
    const { g, w, u } = h;
    const { i, j, k, f, fh, ms, end } = at(h.sec);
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
      stamp: stamp(ms, tz),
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
    const D = blend(seq.dew[i], seq.dew[j], k);
    const arrive = tvc(colors, "tv:moist:arrive");

    // The cities the 60 °F line reaches: a dew point that climbs, and a burst when it arrives.
    const sizeKey = `${Math.round(w)}x${Math.round(h.h)}`;
    if (!cityShow.current || cityKey.current !== sizeKey) {
      cityKey.current = sizeKey;
      cityShow.current = pickCallouts(
        h,
        seq.arrive,
        (l) => m.project(l),
        (c) => `${c.n.toUpperCase()} · 60° BY SAT 12 AM`,
        [
          [0, 0, w * (h.portrait ? 0.8 : 0.7), h.h * (h.portrait ? 0.2 : 0.22)],
          [chipX, chipY, w, chipY + 240 * u],
          h.portrait ? [0, h.h * 0.7, w, h.h] : [w * 0.5, h.h * 0.72, w, h.h],
          h.portrait
            ? [w * 0.06, h.h * 0.7 - 130 * u, w * 0.94, h.h * 0.7]
            : [0, h.h * 0.72, w * 0.5, h.h],
        ],
        6,
      );
    }
    for (const { ci, box } of cityShow.current) {
      const c = seq.arrive[ci];
      const v = sample(BOX, D, c.lat, c.lon);
      const s = m.project([c.lon, c.lat]);
      const wet = f >= c.at;
      const col = wet ? arrive : alpha(h.ink, 0.6);
      // The burst as the line crosses.
      const since = f - c.at;
      if (since >= 0 && since < 1.4) {
        const q = since / 1.4;
        g.save();
        g.strokeStyle = alpha(arrive, 0.9 * (1 - q));
        g.lineWidth = 4 * u * (1 - q) + 1;
        g.beginPath();
        g.arc(s.x, s.y, (10 + q * 70) * u, 0, Math.PI * 2);
        g.stroke();
        g.restore();
      }
      g.save();
      g.beginPath();
      g.arc(s.x, s.y, 6 * u, 0, Math.PI * 2);
      g.fillStyle = "#fff";
      g.shadowColor = col;
      g.shadowBlur = wet ? 16 * u : 6 * u;
      g.fill();
      g.restore();
      const [x0, y0, x1, y1] = box;
      g.strokeStyle = alpha(col, 0.8);
      g.lineWidth = 2 * u;
      g.beginPath();
      g.moveTo(s.x, s.y);
      g.lineTo(
        Math.min(Math.max(s.x, x0 + 14 * u), x1 - 14 * u),
        s.y < y0 ? y0 + 6 * u : y1 - 6 * u,
      );
      g.stroke();
      rr(g, x0, y0, x1 - x0, y1 - y0, 14 * u);
      g.fillStyle = alpha(panel, 0.88);
      g.fill();
      g.lineWidth = 1.5 * u;
      g.strokeStyle = alpha(col, 0.9);
      g.stroke();
      g.textAlign = "left";
      g.textBaseline = "alphabetic";
      g.font = `700 ${15 * u}px ${h.font.mono}`;
      g.letterSpacing = `${1.6 * u}px`;
      g.fillStyle = alpha(h.ink, 0.78);
      const when = stamp(start + hourAt(seq.hours, c.at) * 3_600_000, tz);
      g.fillText(
        wet
          ? `${c.n.toUpperCase()} · 60° BY ${when.day} ${when.time}`
          : c.n.toUpperCase(),
        x0 + 12 * u,
        y0 + 26 * u,
      );
      g.letterSpacing = "0px";
      if (Number.isFinite(v)) {
        g.font = `800 ${40 * u}px ${h.font.display}`;
        const t = Math.min(
          STOPS.length - 1,
          Math.max(0, Math.floor((v - 50) / 5)),
        );
        g.fillStyle =
          v >= 50 ? `rgb(${lighten(ramp[t]).join(",")})` : alpha(h.ink, 0.7);
        const num = `${Math.round(v)}°`;
        g.fillText(num, x0 + 12 * u, y1 - 14 * u);
        const nw = g.measureText(num).width;
        g.font = `700 ${13 * u}px ${h.font.mono}`;
        g.fillStyle = alpha(h.ink, 0.6);
        g.fillText("DEW POINT", x0 + 22 * u + nw, y1 - 18 * u);
      }
    }

    // The 60° line's own label, riding its northern edge over the middle of the country.
    const reach = seq.reach[i] + (seq.reach[j] - seq.reach[i]) * k;
    if (Number.isFinite(reach)) {
      const s = m.project([-95, reach]);
      const line = tvc(colors, "tv:moist:line");
      g.save();
      g.font = `800 ${22 * u}px ${h.font.display}`;
      g.letterSpacing = `${1.5 * u}px`;
      const txt = "60° DEW POINT LINE";
      const tw = g.measureText(txt).width + 26 * u;
      rr(g, s.x - tw / 2, s.y - 52 * u, tw, 36 * u, 18 * u);
      g.fillStyle = alpha(panel, 0.85);
      g.fill();
      g.strokeStyle = alpha(line, 0.9);
      g.lineWidth = 1.5 * u;
      g.stroke();
      g.fillStyle = line;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(txt, s.x, s.y - 33 * u);
      // An arrow pointing north, beating with the climb.
      const b = (h.sec * 1.4) % 1;
      g.globalAlpha = 1 - b;
      g.beginPath();
      g.moveTo(s.x - 12 * u, s.y - 62 * u - b * 16 * u);
      g.lineTo(s.x, s.y - 76 * u - b * 16 * u);
      g.lineTo(s.x + 12 * u, s.y - 62 * u - b * 16 * u);
      g.strokeStyle = line;
      g.lineWidth = 3 * u;
      g.stroke();
      g.restore();
    }

    // Why it matters: the severe day the moisture feeds, held at the end.
    const r = riskAt(risk, ms) ?? (end > 0 ? biggest(risk) : null);
    if (r && end > -2) {
      const fade = Math.min(1, (end + 2) / 0.8);
      const d = r.d;
      const day = d.day === 1 ? "TODAY" : d.day === 2 ? "TOMORROW" : "DAY 3";
      const head =
        gain >= 60 ? "MOISTURE IS STORM FUEL" : "SEVERE WEATHER FUEL";
      const sub =
        gain >= 60
          ? `${day}: LEVEL ${d.top} ${LEVEL_WORD[d.top].toUpperCase()} SEVERE RISK WHERE IT ARRIVES`
          : `${day}: LEVEL ${d.top} ${LEVEL_WORD[d.top].toUpperCase()} SEVERE RISK ALONG THE MOISTURE`;
      g.save();
      g.globalAlpha = fade;
      g.font = `700 ${15 * u}px ${h.font.mono}`;
      g.letterSpacing = `${1.3 * u}px`;
      const w2 = g.measureText(sub).width;
      g.letterSpacing = "0px";
      g.font = `800 ${40 * u}px ${h.font.display}`;
      const w1 = g.measureText(head).width;
      const bw = Math.min(w - 32 * u, Math.max(w1, w2) + 44 * u);
      const bx = h.portrait ? (w - bw) / 2 : 40 * u;
      const by = h.portrait ? h.h * 0.7 - 118 * u : h.h * 0.72 + 20 * u;
      rr(g, bx, by, bw, 92 * u, 20 * u);
      g.fillStyle = alpha(panel, 0.93);
      g.fill();
      g.lineWidth = 2.5 * u;
      g.strokeStyle = d.color;
      g.shadowColor = d.color;
      g.shadowBlur = 18 * u;
      g.stroke();
      g.shadowBlur = 0;
      g.textAlign = "left";
      g.textBaseline = "alphabetic";
      g.fillStyle = h.ink;
      g.fillText(head, bx + 22 * u, by + 46 * u);
      g.font = `700 ${15 * u}px ${h.font.mono}`;
      g.letterSpacing = `${1.3 * u}px`;
      g.fillStyle = `rgb(${lighten(hex(d.color)).join(",")})`;
      g.fillText(sub, bx + 22 * u, by + 76 * u);
      g.restore();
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
        title="Dew point, °F (model forecast)"
        items={Array.from({ length: 11 }, (_, q) => {
          const a = ramp[Math.floor(q / 2)];
          const b = ramp[Math.min(ramp.length - 1, Math.ceil(q / 2))];
          return {
            label: `${Math.round(50 + q * 2.5)}°`,
            color: `rgb(${a.map((x, c) => Math.round((x + b[c]) / 2)).join(",")})`,
          };
        })}
        foot={`${model === "hrrr" ? "HRRR" : "GFS"} ${run0} run · through hour ${seq.hours[seq.hours.length - 1]} · 60° and up feeds severe storms${risk.length ? " · severe areas are SPC's" : ""}`}
      />
    </>
  );
}

/** The hour of a fractional picture index. */
function hourAt(hours: number[], f: number) {
  const i = Math.min(hours.length - 2, Math.max(0, Math.floor(f)));
  return hours[i] + (hours[i + 1] - hours[i]) * (f - i);
}

/** A brighter shade for text on a dark plate. */
const lighten = (c: number[]) =>
  c.map((x) => Math.min(255, Math.round(x + (255 - x) * 0.35)));

/** SPC's highest day, for the end card once the clock has run past every day. */
function biggest(days: ReturnType<typeof useRiskDays>) {
  let best = days[0];
  for (const d of days) if (d.top > best.top) best = d;
  return best ? { d: best, k: 0.5 } : null;
}

/** The northernmost latitude the 60 °F line reaches between 100 and 88 degrees west. */
function reachOf(D: Float32Array) {
  let best = -Infinity;
  for (let lon = -100; lon <= -88; lon += 1) {
    for (let lat = BOX.n; lat >= BOX.s; lat -= BOX.d)
      if (sample(BOX, D, lat, lon) >= LINE) {
        if (lat > best) best = lat;
        break;
      }
  }
  return best;
}

/**
 * The cities inland that the 60 °F line reaches during the forecast, with the picture it arrives
 * in (fractional), biggest moves first; the coast that is humid all along is left out.
 */
function arrivals(dew: Float32Array[]) {
  const out: {
    n: string;
    lat: number;
    lon: number;
    at: number;
    tier: number;
  }[] = [];
  for (const [n, lat, lon, tier] of MODEL_CITIES) {
    if (
      lat < BOX.s + 1 ||
      lat > BOX.n - 1 ||
      lon < BOX.w + 1 ||
      lon > BOX.e - 1
    )
      continue;
    const v = dew.map((d) => sample(BOX, d, lat, lon));
    if (!(v[0] < LINE - 2)) continue;
    const q = v.findIndex((x) => x >= LINE);
    if (q < 1) continue;
    const at = q - 1 + (LINE - v[q - 1]) / (v[q] - v[q - 1] || 1);
    out.push({ n, lat, lon, at, tier });
  }
  // Tier one first, then the farthest north (the story is how far it gets).
  return out
    .sort((a, b) => a.tier - b.tier || b.lat - a.lat)
    .map(({ n, lat, lon, at }) => ({ n, lat, lon, at }));
}

/** Marching squares: line pieces [lat0, lon0, lat1, lon1, ...] where the field crosses `t`. */
function contour(g: Grid, v: Float32Array, t: number) {
  const out: number[] = [];
  const pt = (i0: number, j0: number, i1: number, j1: number) => {
    const a = v[j0 * g.nx + i0];
    const b = v[j1 * g.nx + i1];
    const k = (t - a) / (b - a);
    return [g.s + (j0 + (j1 - j0) * k) * g.d, g.w + (i0 + (i1 - i0) * k) * g.d];
  };
  for (let j = 0; j < g.ny - 1; j++)
    for (let i = 0; i < g.nx - 1; i++) {
      const a = v[j * g.nx + i];
      const b = v[j * g.nx + i + 1];
      const c = v[(j + 1) * g.nx + i + 1];
      const d = v[(j + 1) * g.nx + i];
      if (!(a === a && b === b && c === c && d === d)) continue;
      const m =
        (a >= t ? 1 : 0) |
        (b >= t ? 2 : 0) |
        (c >= t ? 4 : 0) |
        (d >= t ? 8 : 0);
      if (m === 0 || m === 15) continue;
      const e: number[][] = [];
      if ((m & 1) !== (m & 2) >> 1) e.push(pt(i, j, i + 1, j));
      if ((m & 2) >> 1 !== (m & 4) >> 2) e.push(pt(i + 1, j, i + 1, j + 1));
      if ((m & 4) >> 2 !== (m & 8) >> 3) e.push(pt(i, j + 1, i + 1, j + 1));
      if ((m & 8) >> 3 !== (m & 1)) e.push(pt(i, j, i, j + 1));
      for (let q = 0; q + 1 < e.length; q += 2)
        out.push(e[q][0], e[q][1], e[q + 1][0], e[q + 1][1]);
    }
  return out;
}
