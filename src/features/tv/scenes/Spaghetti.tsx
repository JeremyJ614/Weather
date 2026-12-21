"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { pick } from "@/lib/colors/pick";
import { dataFetch, latest } from "@/lib/data/branch";
import {
  cityOdds,
  consensus,
  km,
  ribbon,
  smooth as spline,
  type Odds,
  type SpagData,
  type TPt,
} from "@/lib/spaghetti/core";
import { spagDef } from "@/lib/spaghetti/style";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useMapScene, useScene } from "../core";
import {
  Hud,
  alpha,
  drawTimeChip,
  rr,
  stamp,
  useClipLoop,
  type HudCtx,
} from "./video/clip";
import { glass, pop, riseText, smooth, sweep } from "./video/wow";
import sc from "./Scenes.module.css";

type Lows = {
  cycle: string;
  storm: TPt[];
  members: { id: string; pts: TPt[] }[];
};
type City = [number, number, number, string, string];

let memo: Promise<Lows | null> | null = null;
function useLows() {
  const [d, setD] = useState<Lows | null | undefined>(undefined);
  useEffect(() => {
    memo ??= latest()
      .then((l) =>
        l?.gefs
          ? dataFetch(l, "gefs/lows.json").then(
              (r) => r.json() as Promise<Lows>,
            )
          : null,
      )
      .catch(() => null);
    let on = true;
    memo.then((x) => on && setD(x));
    return () => {
      on = false;
    };
  }, []);
  return d;
}

const runStart = (cycle: string) =>
  Date.UTC(
    +cycle.slice(0, 4),
    +cycle.slice(4, 6) - 1,
    +cycle.slice(6, 8),
    +cycle.slice(8, 10),
  );
const ET = "America/New_York";
const when = (ms: number) =>
  new Date(ms)
    .toLocaleString("en-US", {
      weekday: "short",
      hour: "numeric",
      timeZone: ET,
    })
    .toUpperCase();
const MI = 0.621371;

/** The beats (seconds, before pace). */
const INTRO = 1.4;
const RACE = 8;
const MEAN = 3;
const FACTS = 5;
const ODDS = 5;
const OUTRO = 3.6;
export const spaghettiLength = (pace: number, odds = true) =>
  INTRO + (RACE + MEAN + FACTS + (odds ? ODDS : 0)) * pace + OUTRO;

/** A smoothed line's point at forecast hour `h` (lines are [lon, lat, hour][]), and how far it got. */
function at(l: [number, number, number][], h: number) {
  if (!l.length) return null;
  if (h <= l[0][2]) return { p: l[0], k: 0 };
  for (let i = 1; i < l.length; i++)
    if (l[i][2] >= h) {
      const a = l[i - 1];
      const b = l[i];
      const f = b[2] === a[2] ? 1 : (h - a[2]) / (b[2] - a[2]);
      return {
        p: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, h] as [
          number,
          number,
          number,
        ],
        k: i,
      };
    }
  return { p: l[l.length - 1], k: l.length, done: true };
}
/** A member's value (mb or kt) at hour `h`, NaN once its track has ended. */
function valueAt(pts: TPt[], h: number) {
  if (!pts.length || h > pts[pts.length - 1][0]) return NaN;
  for (let i = 1; i < pts.length; i++)
    if (pts[i][0] >= h) {
      const a = pts[i - 1];
      const b = pts[i];
      const f = (h - a[0]) / Math.max(1, b[0] - a[0]);
      return a[3] + (b[3] - a[3]) * f;
    }
  return pts[0][3];
}

/**
 * Spaghetti Storm Track (W12D redo, owner 2026-12-21: "barely shows any information, confusing").
 * Every GEFS member races forward together on one forecast clock, so the viewer watches the paths
 * agree and then fan apart, with a live panel of how far apart they are and how strong the storm
 * gets in each. Then the consensus track draws inside its spread cone with day and pressure tags,
 * the facts land (confidence from the day 3 spread, the spread by day, the deepest or strongest
 * point and where), each city's odds of the center passing close with its arrival window, and an
 * end card. Tropical storms come from NHC's a-deck, otherwise the GEFS winter low to watch.
 */
export default function Spaghetti() {
  const ctx = useScene();
  const colors = useColors();
  const pace = Math.max(0.5, Number(ctx.opt.pace ?? 1) || 1);
  const want = String(ctx.opt.kind ?? "auto");
  const { data: trop } = useFeed<{ storm: SpagData | null }>(
    "/api/tv/spaghetti",
    1_800_000,
  );
  const lows = useLows();
  const [cities, setCities] = useState<City[] | null>(null);
  useEffect(() => {
    let on = true;
    import("@/data/us-cities.json").then(
      (m) => on && setCities((m.default as City[]).slice(0, 400)),
    );
    return () => {
      on = false;
    };
  }, []);

  const data = useMemo<SpagData | null>(() => {
    const winter: SpagData | null =
      lows && lows.members.length
        ? {
            kind: "winter",
            name: "The storm to watch",
            cycle: lows.cycle,
            members: lows.members,
          }
        : null;
    if (want === "winter") return winter;
    if (want === "tropical") return trop?.storm ?? null;
    return trop?.storm ?? winter;
  }, [lows, trop, want]);

  const tropical = data?.kind === "tropical";
  const unit = tropical ? "kt" : "mb";
  const pal = useMemo(
    () =>
      Array.from({ length: 6 }, (_, i) =>
        pick(colors, `spag:${i}`, spagDef(`spag:${i}`)),
      ),
    [colors],
  );
  const meanC = pick(colors, "spag:mean", spagDef("spag:mean"));
  const ribC = pick(colors, "spag:ribbon", spagDef("spag:ribbon"));
  const panel = tvc(colors, "tv:vid:panel");

  // Everything the clip needs, worked out once per storm.
  const S = useMemo(() => {
    if (!data) return null;
    const { mean, spread } = consensus(data.members);
    if (mean.length < 2) return null;
    const n = ctx.tier === "low" ? 4 : 8;
    const lines = data.members.map((m) => spline(m.pts, n));
    const meanLine = spline(mean, n);
    const hMax = mean[mean.length - 1][0];
    const t0 = runStart(data.cycle);
    const near = (lat: number, lon: number) => {
      let best: City | null = null;
      let d = Infinity;
      for (const c of cities ?? []) {
        const k = km([lat, lon], [c[0], c[1]]);
        if (k < d) {
          d = k;
          best = c;
        }
      }
      return best && d < 400
        ? { name: best[3], st: best[4], mi: d * MI }
        : null;
    };
    // The deepest (winter) or strongest (tropical) point on the consensus track.
    let ex = mean[0];
    for (const p of mean) if (tropical ? p[3] > ex[3] : p[3] < ex[3]) ex = p;
    // The spread each day, and the day 3 spread for confidence.
    const byDay: { day: number; mi: number }[] = [];
    for (let d = 1; d * 24 <= hMax; d++) {
      const i = mean.findIndex((p) => p[0] >= d * 24);
      if (i >= 0) byDay.push({ day: d, mi: spread[i] * MI });
    }
    const d3 = byDay.find((b) => b.day === 3) ?? byDay[byDay.length - 1];
    const lim = tropical ? [110, 220] : [180, 360];
    const conf = !d3
      ? "—"
      : d3.mi < lim[0]
        ? "HIGH"
        : d3.mi < lim[1]
          ? "MEDIUM"
          : "LOW";
    const ticks = mean.filter((p) => p[0] > 0 && p[0] % 24 === 0);
    let w = 180;
    let so = 90;
    let e = -180;
    let no = -90;
    for (const l of lines)
      for (const [lon, lat] of l) {
        w = Math.min(w, lon);
        e = Math.max(e, lon);
        so = Math.min(so, lat);
        no = Math.max(no, lat);
      }
    return {
      mean,
      spread,
      lines,
      meanLine,
      hMax,
      t0,
      ex,
      exNear: near(ex[1], ex[2]),
      start: near(mean[0][1], mean[0][2]),
      byDay,
      d3,
      conf,
      ticks,
      box: [w, so, e, no] as [number, number, number, number],
      rib: ribbon(mean, spread, tropical ? 40 : 80),
    };
  }, [data, cities, ctx.tier, tropical]);

  // The likeliest cities, then the ones on the edge (15 to 85%), the most useful mix to show.
  const odds = useMemo<Odds[]>(() => {
    if (!data || !cities) return [];
    const all = cityOdds(data.members, cities, tropical ? 120 : 320, 400);
    const top = all.slice(0, 3);
    const edge = all.filter(
      (o) => o.pct >= 15 && o.pct <= 85 && !top.includes(o),
    );
    return [...top, ...edge.slice(0, 3)].slice(0, 6);
  }, [data, cities, tropical]);
  const LEN = spaghettiLength(pace, odds.length > 0);
  const T = useMemo(() => {
    const race = INTRO;
    const mean = race + RACE * pace;
    const facts = mean + MEAN * pace;
    const oddsAt = facts + FACTS * pace;
    const end = oddsAt + (odds.length ? ODDS * pace : 0);
    return { race, mean, facts, odds: oddsAt, end };
  }, [pace, odds.length]);

  const cam = useRef<{ center: [number, number]; zoom: number } | null>(null);
  const tNow = useRef(0);
  useMapScene(
    (kit) => {
      if (!S) return;
      const [w, s, e, n] = S.box;
      const padX = Math.max(1.5, (e - w) * 0.14);
      const padY = Math.max(1, (n - s) * 0.14);
      // Fitted on Web Mercator by hand (the kit's fit came out a continent wide here).
      const cv = (
        kit.m as unknown as { getCanvas: () => HTMLCanvasElement }
      ).getCanvas();
      const cw = cv.clientWidth || 1280;
      const ch = cv.clientHeight || 720;
      const pad = ctx.portrait
        ? { t: 0.24, b: 0.46, l: 0.06, r: 0.06 }
        : { t: 0.17, b: 0.1, l: 0.04, r: 0.36 };
      const my = (lat: number) =>
        Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
      const x0 = w - padX;
      const x1 = e + padX;
      const y0 = my(s - padY);
      const y1 = my(n + padY);
      const aw = cw * (1 - pad.l - pad.r);
      const ah = ch * (1 - pad.t - pad.b);
      const zoom = Math.min(
        Math.log2((aw * 360) / (512 * (x1 - x0))),
        Math.log2((ah * 2 * Math.PI) / (512 * (y1 - y0))),
      );
      const scale = (512 * 2 ** zoom) / 360;
      const cx = (x0 + x1) / 2 + ((pad.r - pad.l) * cw) / 2 / scale;
      const cyM =
        (y0 + y1) / 2 +
        ((pad.t - pad.b) * ch) / 2 / ((512 * 2 ** zoom) / (2 * Math.PI));
      const cy = (Math.atan(Math.exp(cyM)) * 360) / Math.PI - 90;
      cam.current = { center: [cx, cy], zoom };
      kit.shot({ ...cam.current, zoom: cam.current.zoom - 0.15 });
      ctx.done();
      return () => {
        cam.current = null;
      };
    },
    [S],
  );
  useEffect(() => {
    if (lows !== undefined && !data) ctx.done();
    // ctx.done is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lows, data]);

  useClipLoop((sec) => {
    const t = Math.min(LEN, sec % (LEN + 1.2));
    tNow.current = t;
    const m = ctx.map as unknown as { jumpTo: (o: object) => void } | null;
    const c = cam.current;
    if (!m || !c || ctx.editing || ctx.calm) return;
    const k = smooth(t / LEN);
    m.jumpTo({
      center: c.center,
      zoom: c.zoom - 0.15 + 0.3 * k,
      pitch: 0,
      bearing: 0,
    });
  }, !!S);

  useEffect(() => {
    if (!data) return;
    ctx.title({
      kick: tropical ? "Tropics" : "Models",
      title: `Spaghetti|${tropical ? data.name : "Storm Track"}`,
      sub: `${data.members.length} GEFS forecasts of the same storm · ${data.cycle.slice(8, 10)}Z run ${new Date(
        runStart(data.cycle),
      ).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      })}`,
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, tropical]);

  const draw = (h: HudCtx) => {
    const m = ctx.map as unknown as {
      project: (l: [number, number]) => { x: number; y: number };
    } | null;
    if (!S || !data || !m) return;
    const { g, w, u } = h;
    const t = tNow.current;
    const P = (lon: number, lat: number) => m.project([lon, lat]);
    // The forecast hour the race has reached.
    const race = smooth((t - T.race) / (RACE * pace));
    const hr = S.hMax * race;
    const dimAll = 1 - 0.68 * smooth((t - T.mean) / 0.8);
    const fadeOut = 1 - smooth((t - T.end) / 0.6);

    // The start: where the storm is now (or forms).
    const st0 = P(S.mean[0][2], S.mean[0][1]);
    const beat = (t * 1.1) % 1;
    g.save();
    g.strokeStyle = alpha(meanC, 0.8 * (1 - beat));
    g.lineWidth = 3 * u;
    g.beginPath();
    g.arc(st0.x, st0.y, (10 + 40 * beat) * u, 0, Math.PI * 2);
    g.stroke();
    g.restore();

    // The consensus cone, under the members once it arrives.
    const meanK = smooth((t - T.mean) / (MEAN * pace * 0.8));
    if (meanK > 0) {
      const ring = S.rib.map(([lon, lat]) => P(lon, lat));
      g.save();
      g.globalAlpha = 0.85 * meanK * fadeOut;
      g.beginPath();
      ring.forEach((q, i) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)));
      g.closePath();
      g.fillStyle = alpha(ribC, 0.22);
      g.fill();
      g.strokeStyle = alpha(ribC, 0.7);
      g.lineWidth = 1.5 * u;
      g.setLineDash([8 * u, 6 * u]);
      g.stroke();
      g.restore();
    }

    // Every member, drawn to the race's hour, its head sized by how strong it is there.
    const vals: number[] = [];
    const heads: { x: number; y: number; c: string }[] = [];
    g.save();
    g.lineCap = "round";
    g.lineJoin = "round";
    S.lines.forEach((l, i) => {
      if (race <= 0) return;
      const a = at(l, hr);
      if (!a) return;
      const c = pal[i % pal.length];
      g.beginPath();
      for (let q = 0; q < Math.min(a.k, l.length); q++) {
        const s = P(l[q][0], l[q][1]);
        if (q) g.lineTo(s.x, s.y);
        else g.moveTo(s.x, s.y);
      }
      const hd = P(a.p[0], a.p[1]);
      g.lineTo(hd.x, hd.y);
      g.globalAlpha = 0.28 * dimAll * fadeOut;
      g.strokeStyle = c;
      g.lineWidth = 7 * u;
      g.stroke();
      g.globalAlpha = 0.9 * dimAll * fadeOut;
      g.lineWidth = 2.2 * u;
      g.stroke();
      if (!a.done) {
        heads.push({ ...hd, c });
        const v = valueAt(data.members[i].pts, hr);
        if (Number.isFinite(v)) vals.push(v);
      }
    });
    if (t < T.mean + 0.8)
      for (const hd of heads) {
        g.globalAlpha = dimAll * fadeOut;
        g.beginPath();
        g.arc(hd.x, hd.y, 4.5 * u, 0, Math.PI * 2);
        g.fillStyle = "#ffffff";
        g.shadowColor = hd.c;
        g.shadowBlur = 12 * u;
        g.fill();
        g.shadowBlur = 0;
      }
    g.restore();

    // The consensus track and its day tags.
    if (meanK > 0) {
      const ml = S.meanLine;
      const k = Math.max(2, Math.ceil(ml.length * meanK));
      g.save();
      g.globalAlpha = fadeOut;
      g.lineCap = "round";
      g.lineJoin = "round";
      g.beginPath();
      for (let q = 0; q < k; q++) {
        const s = P(ml[q][0], ml[q][1]);
        if (q) g.lineTo(s.x, s.y);
        else g.moveTo(s.x, s.y);
      }
      g.strokeStyle = alpha(ribC, 0.75);
      g.lineWidth = 14 * u;
      g.shadowColor = ribC;
      g.shadowBlur = 18 * u;
      g.stroke();
      g.shadowBlur = 0;
      g.strokeStyle = meanC;
      g.lineWidth = 5 * u;
      g.stroke();
      const reach = ml[k - 1][2];
      S.ticks.forEach((p, i) => {
        if (p[0] > reach) return;
        const s = P(p[2], p[1]);
        const kk = pop(Math.min(1, (reach - p[0]) / 18));
        g.beginPath();
        g.arc(s.x, s.y, 7 * u * kk, 0, Math.PI * 2);
        g.fillStyle = meanC;
        g.fill();
        g.lineWidth = 2.5 * u;
        g.strokeStyle = "#05080f";
        g.stroke();
        if (h.portrait && i % 2) return;
        const l1 = when(S.t0 + p[0] * 3600_000);
        const l2 = `${Math.round(p[3])} ${unit}`;
        g.font = `800 ${20 * u}px ${h.font.display}`;
        const tw = Math.max(g.measureText(l1).width, 70 * u) + 22 * u;
        const up = i % 2 === 0;
        const bx = s.x - tw / 2;
        const by = up ? s.y - 70 * u : s.y + 16 * u;
        g.globalAlpha = kk * fadeOut;
        rr(g, bx, by, tw, 54 * u, 12 * u);
        g.fillStyle = alpha(panel, 0.88);
        g.fill();
        g.strokeStyle = alpha(meanC, 0.5);
        g.lineWidth = 1.2 * u;
        g.stroke();
        g.textAlign = "center";
        g.fillStyle = "#ffffff";
        g.fillText(l1, s.x, by + 24 * u);
        g.font = `700 ${14 * u}px ${h.font.mono}`;
        g.fillStyle = alpha("#ffffff", 0.75);
        g.fillText(l2, s.x, by + 44 * u);
        g.globalAlpha = fadeOut;
      });
      g.restore();
    }

    // The side panel (right in landscape, bottom in portrait).
    const pw = h.portrait ? w - 64 * u : 380 * u;
    const px = h.portrait ? 32 * u : w - pw - 40 * u;
    const py = h.portrait ? h.h * 0.6 : 200 * u;
    const inK = smooth((t - 0.3) / 0.6) * fadeOut;

    // The forecast clock.
    if (t < T.facts) {
      g.save();
      g.globalAlpha = inK;
      drawTimeChip(h, {
        x: h.portrait ? px : w - (380 + 40) * u,
        y: h.portrait ? h.h * 0.205 : 40 * u,
        w: 380,
        stamp: stamp(S.t0 + hr * 3600_000, ET),
        p: race,
        ticks: [],
        accent: meanC,
        panel,
        tag: `HOUR ${Math.round(hr)}`,
      });
      g.restore();
    }

    if (t < T.facts) {
      // Live: how far apart the members are now and how strong the storm is in them.
      const si = S.mean.findIndex((p) => p[0] >= hr);
      const spr =
        (si < 0 ? S.spread[S.spread.length - 1] : S.spread[Math.max(0, si)]) *
        MI;
      const ph = 250 * u;
      g.save();
      g.globalAlpha = inK;
      glass(h, px, py, pw, ph, { edge: ribC, r: 22, a: 0.86 });
      g.textAlign = "left";
      g.font = `700 ${14 * u}px ${h.font.mono}`;
      g.letterSpacing = `${2 * u}px`;
      g.fillStyle = alpha("#ffffff", 0.75);
      g.fillText(
        `${heads.length || data.members.length} OF ${data.members.length} MEMBERS STILL TRACKING`,
        px + 22 * u,
        py + 34 * u,
      );
      g.fillText("SPREAD (TYPICAL MISS)", px + 22 * u, py + 74 * u);
      g.letterSpacing = "0px";
      g.font = `800 ${60 * u}px ${h.font.display}`;
      g.fillStyle = "#ffffff";
      g.shadowColor = ribC;
      g.shadowBlur = 14 * u;
      g.fillText(
        `${Math.round(race > 0 ? spr : 0)} mi`,
        px + 20 * u,
        py + 132 * u,
      );
      g.shadowBlur = 0;
      // A bar that fills as the spread grows (to 600 miles).
      rr(g, px + 22 * u, py + 146 * u, pw - 44 * u, 10 * u, 5 * u);
      g.fillStyle = alpha("#ffffff", 0.1);
      g.fill();
      rr(
        g,
        px + 22 * u,
        py + 146 * u,
        (pw - 44 * u) * Math.min(1, spr / 600) * (race > 0 ? 1 : 0),
        10 * u,
        5 * u,
      );
      g.fillStyle = ribC;
      g.fill();
      g.font = `700 ${14 * u}px ${h.font.mono}`;
      g.letterSpacing = `${2 * u}px`;
      g.fillStyle = alpha("#ffffff", 0.75);
      g.fillText(
        tropical ? "WINDS ACROSS THE MEMBERS" : "PRESSURE ACROSS THE MEMBERS",
        px + 22 * u,
        py + 192 * u,
      );
      g.letterSpacing = "0px";
      g.font = `800 ${34 * u}px ${h.font.display}`;
      g.fillStyle = "#ffffff";
      const lo = vals.length ? Math.round(Math.min(...vals)) : null;
      const hi = vals.length ? Math.round(Math.max(...vals)) : null;
      g.fillText(
        lo == null ? "—" : `${lo} to ${hi} ${unit}`,
        px + 22 * u,
        py + 232 * u,
      );
      g.restore();
    }

    // The facts: confidence, the spread by day and the extreme point.
    if (t >= T.facts && t < T.end + 0.6) {
      const k = smooth((t - T.facts) / 0.6) * (1 - smooth((t - T.odds) / 0.5));
      if (k > 0.01) {
        const ph = 430 * u;
        g.save();
        g.globalAlpha = k * fadeOut;
        g.translate((1 - k) * 30 * u, 0);
        const cc =
          S.conf === "HIGH" ? pal[1] : S.conf === "MEDIUM" ? pal[2] : ribC;
        glass(h, px, py - 60 * u, pw, ph, {
          edge: cc,
          r: 24,
          a: 0.88,
          glow: 22,
        });
        let y = py - 20 * u;
        g.textAlign = "left";
        g.font = `700 ${14 * u}px ${h.font.mono}`;
        g.letterSpacing = `${2 * u}px`;
        g.fillStyle = alpha("#ffffff", 0.75);
        g.fillText("FORECAST CONFIDENCE", px + 22 * u, y);
        g.letterSpacing = "0px";
        y += 54 * u;
        g.font = `800 ${56 * u}px ${h.font.display}`;
        g.fillStyle = cc;
        g.fillText(S.conf, px + 20 * u, y);
        g.font = `500 ${16 * u}px ${h.font.body}`;
        g.fillStyle = alpha("#ffffff", 0.82);
        y += 28 * u;
        g.fillText(
          S.d3
            ? `Members ${Math.round(S.d3.mi)} miles apart by day ${S.d3.day}`
            : "",
          px + 22 * u,
          y,
        );
        // Spread by day, as bars.
        y += 30 * u;
        g.font = `700 ${13 * u}px ${h.font.mono}`;
        g.letterSpacing = `${2 * u}px`;
        g.fillStyle = alpha("#ffffff", 0.7);
        g.fillText("SPREAD BY DAY (MILES)", px + 22 * u, y);
        g.letterSpacing = "0px";
        const days = S.byDay.slice(0, 7);
        const bw = (pw - 44 * u) / Math.max(1, days.length);
        const top = Math.max(200, ...days.map((d) => d.mi));
        const base = y + 104 * u;
        days.forEach((d, i) => {
          const kk = smooth((t - T.facts - 0.4 - i * 0.12) / 0.5);
          const hh = (d.mi / top) * 80 * u * kk;
          const x = px + 22 * u + i * bw;
          rr(g, x + 4 * u, base - hh, bw - 8 * u, hh, 4 * u);
          g.fillStyle =
            d.mi < (tropical ? 110 : 180)
              ? pal[1]
              : d.mi < (tropical ? 220 : 360)
                ? pal[2]
                : ribC;
          g.fill();
          g.textAlign = "center";
          g.font = `700 ${12 * u}px ${h.font.mono}`;
          g.fillStyle = alpha("#ffffff", 0.75);
          g.fillText(`D${d.day}`, x + bw / 2, base + 18 * u);
          g.fillStyle = "#ffffff";
          if (kk > 0.9)
            g.fillText(`${Math.round(d.mi)}`, x + bw / 2, base - hh - 6 * u);
          g.textAlign = "left";
        });
        // The extreme point.
        y = base + 54 * u;
        g.font = `700 ${13 * u}px ${h.font.mono}`;
        g.letterSpacing = `${2 * u}px`;
        g.fillStyle = alpha("#ffffff", 0.7);
        g.fillText(
          tropical ? "STRONGEST (CONSENSUS)" : "DEEPEST (CONSENSUS)",
          px + 22 * u,
          y,
        );
        g.letterSpacing = "0px";
        g.font = `800 ${34 * u}px ${h.font.display}`;
        g.fillStyle = "#ffffff";
        g.fillText(
          `${Math.round(S.ex[3])} ${unit} · ${when(S.t0 + S.ex[0] * 3600_000)}`,
          px + 22 * u,
          y + 38 * u,
        );
        if (S.exNear) {
          g.font = `500 ${15 * u}px ${h.font.body}`;
          g.fillStyle = alpha("#ffffff", 0.8);
          g.fillText(
            `About ${Math.round(S.exNear.mi)} miles from ${S.exNear.name}, ${S.exNear.st}`,
            px + 22 * u,
            y + 64 * u,
          );
        }
        g.restore();
        // A ring on the extreme point on the map.
        const e = P(S.ex[2], S.ex[1]);
        const b2 = (t * 1.3) % 1;
        g.save();
        g.globalAlpha = k * fadeOut;
        g.strokeStyle = alpha(cc, 1 - b2);
        g.lineWidth = 3 * u;
        g.beginPath();
        g.arc(e.x, e.y, (12 + 36 * b2) * u, 0, Math.PI * 2);
        g.stroke();
        g.restore();
      }
    }

    // Each city's odds of the center passing close, with when.
    if (odds.length && t >= T.odds && t < T.end + 0.6) {
      const k = smooth((t - T.odds) / 0.6) * fadeOut;
      const rowH = 66 * u;
      const ph = 96 * u + odds.length * rowH;
      g.save();
      g.globalAlpha = k;
      glass(h, px, py - 60 * u, pw, ph, { edge: meanC, r: 24, a: 0.88 });
      g.textAlign = "left";
      g.font = `700 ${14 * u}px ${h.font.mono}`;
      g.letterSpacing = `${2 * u}px`;
      g.fillStyle = alpha("#ffffff", 0.75);
      g.fillText(
        `ODDS THE CENTER PASSES WITHIN ${tropical ? 75 : 200} MI`,
        px + 22 * u,
        py - 22 * u,
      );
      g.letterSpacing = "0px";
      odds.forEach((o, i) => {
        const y = py + 10 * u + i * rowH;
        const kk = smooth((t - T.odds - 0.3 - i * 0.15) / 0.5);
        g.font = `800 ${24 * u}px ${h.font.display}`;
        g.fillStyle = "#ffffff";
        g.fillText(`${o.name}, ${o.st}`, px + 22 * u, y + 22 * u);
        g.textAlign = "right";
        g.fillStyle = o.pct >= 50 ? ribC : "#ffffff";
        g.fillText(`${Math.round(o.pct * kk)}%`, px + pw - 22 * u, y + 22 * u);
        g.textAlign = "left";
        rr(g, px + 22 * u, y + 32 * u, pw - 44 * u, 8 * u, 4 * u);
        g.fillStyle = alpha("#ffffff", 0.1);
        g.fill();
        rr(
          g,
          px + 22 * u,
          y + 32 * u,
          (pw - 44 * u) * (o.pct / 100) * kk,
          8 * u,
          4 * u,
        );
        g.fillStyle = o.pct >= 50 ? ribC : meanC;
        g.fill();
        g.font = `600 ${12 * u}px ${h.font.mono}`;
        g.fillStyle = alpha("#ffffff", 0.7);
        g.fillText(
          o.first === o.last
            ? when(S.t0 + o.first * 3600_000)
            : `${when(S.t0 + o.first * 3600_000)} TO ${when(S.t0 + o.last * 3600_000)} ET`,
          px + 22 * u,
          y + 58 * u,
        );
        // The city on the map.
        const c = cities?.find((x) => x[3] === o.name && x[4] === o.st);
        if (c && i < 3) {
          const s = P(c[1], c[0]);
          g.beginPath();
          g.arc(s.x, s.y, 6 * u * kk, 0, Math.PI * 2);
          g.fillStyle = o.pct >= 50 ? ribC : meanC;
          g.fill();
          g.font = `800 ${18 * u}px ${h.font.display}`;
          g.fillStyle = "#ffffff";
          g.fillText(`${o.name} ${o.pct}%`, s.x + 10 * u, s.y - 8 * u);
        }
      });
      g.restore();
    }

    // The end card.
    if (t >= T.end) {
      const e = smooth((t - T.end) / 0.8);
      g.save();
      g.fillStyle = `rgba(2,5,12,${0.55 * e})`;
      g.fillRect(0, 0, w, h.h);
      const bw = Math.min(w - 48 * u, 880 * u);
      const bh = 320 * u;
      const bx = (w - bw) / 2;
      const by = (h.h - bh) / 2;
      g.globalAlpha = e;
      glass(h, bx, by, bw, bh, { edge: meanC, glow: 36, r: 30, a: 0.9 });
      riseText(
        h,
        `${data.members.length} PATHS`,
        w / 2,
        by + 128 * u,
        Math.min(1, (t - T.end) / 1.1),
        {
          size: 100,
          color: "#ffffff",
          align: "center",
          glow: ribC,
        },
      );
      sweep(h, bx, by, bw, bh, (t - T.end - 0.9) / 1.4, {
        color: meanC,
        a: 0.22,
        r: 30,
      });
      g.textAlign = "center";
      g.font = `700 ${28 * u}px ${h.font.display}`;
      g.fillStyle = "#ffffff";
      g.fillText(
        `${S.conf === "—" ? "" : `${S.conf[0]}${S.conf.slice(1).toLowerCase()} confidence · `}${tropical ? "peak" : "deepest"} ${Math.round(S.ex[3])} ${unit}${odds[0] ? ` · ${odds[0].name} ${odds[0].pct}%` : ""}`,
        w / 2,
        by + 190 * u,
      );
      g.font = `700 ${17 * u}px ${h.font.mono}`;
      g.letterSpacing = `${3 * u}px`;
      g.fillStyle = "#ffffff";
      g.fillText("STORMSYNC · WEATHER.SSWX.SPACE", w / 2, by + 246 * u);
      g.letterSpacing = `${1.4 * u}px`;
      g.font = `600 ${13 * u}px ${h.font.mono}`;
      g.fillStyle = alpha("#ffffff", 0.7);
      g.fillText(
        `NOAA GEFS ${data.cycle.slice(8, 10)}Z RUN · EACH LINE IS ONE ENSEMBLE MEMBER${tropical ? " · NHC A-DECK" : ""}`,
        w / 2,
        by + 282 * u,
      );
      g.restore();
    }
  };

  if (lows === undefined && !trop) return null;
  if (!data || !S)
    return (
      <p className={sc.note}>
        No storm to track right now: the ensemble has no well defined low over
        the US and the tropics are quiet.
      </p>
    );
  return <Hud draw={draw} />;
}
