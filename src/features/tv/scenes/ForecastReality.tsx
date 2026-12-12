"use client";

import { useEffect, useMemo } from "react";
import { tvc } from "@/lib/tv/colors";
import {
  KINDS,
  type Kind,
  type Placed,
  type Verdict,
} from "@/lib/verify/severe";
import { useColors, useFeed, useScene } from "../core";
import { Empty, useDone } from "./PlaceKit";
import { Hud, alpha, ease, lift, rr, stamp, type HudCtx } from "./video/clip";
import {
  drawLand,
  fitFrame,
  inFrame,
  into,
  onFrame,
  ping,
  plate,
  span,
  splitStage,
  stage,
  tag,
  title,
  useLand,
  type Frame,
} from "./video/kit";

/**
 * Forecast vs Reality (Jay's Social Corner, upgrade list Z2 23): the Storm Prediction Center's
 * Day 1 outlook for a recent severe weather day, then what actually happened. The risk areas
 * sweep on across the country, the camera pushes in on where the action was, every tornado, wind
 * and hail report lands on the map at the minute it happened, and a verdict says how well the
 * outlook caught the day (the share of reports that fell inside a risk area), with each hazard's
 * forecast probability set against its report count.
 */
export const FORECAST_REALITY_CLIP = 18;
const INTRO = 0.6;
const SWEEP_AT = 0.9;
const SWEEP_LEN = 2.6;
const ZOOM_AT = 4.7;
const ZOOM_LEN = 1.5;
const REPORTS_AT = 5.9;
const REPORTS_END = 13.2;
const VERDICT_AT = 13.7;
/** Bars in the "when they came in" chart. */
const NB = 24;

type Resp = {
  day: string;
  label: string;
  issued: number;
  legend: { label: string; color: string }[];
  polys: { c: string; d: string; rank: number }[];
  top: string | null;
  reports: Placed[];
  verdict: Verdict;
  focus: number[][];
};

const NAME: Record<Kind, string> = {
  tornado: "TORNADO",
  wind: "WIND",
  hail: "HAIL",
};
const FLOOR: Record<Kind, string> = {
  tornado: "<2%",
  wind: "<5%",
  hail: "<5%",
};
const TONE = {
  great: "tv:vf:great",
  good: "tv:vf:good",
  mixed: "tv:vf:mixed",
  bad: "tv:vf:bad",
  quiet: "tv:vf:quiet",
} as const;

/** The time zone the reports sit in, by the middle of where they fell. */
const tzFor = (lon: number) =>
  lon > -85
    ? "America/New_York"
    : lon > -102
      ? "America/Chicago"
      : lon > -114
        ? "America/Denver"
        : "America/Los_Angeles";

type Box4 = [number, number, number, number];

/** The part of the country to push in on: the action and the areas that matter, with room round it. */
function zoomBox(pts: [number, number][], land: Box4, aspect: number): Box4 {
  if (!pts.length) return land;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  const lw = land[2] - land[0];
  let w = x1 - x0;
  let hh = y1 - y0;
  const pad = Math.max(w, hh) * 0.14 + lw * 0.02;
  w = Math.max(w + 2 * pad, lw * 0.26);
  hh = Math.max(hh + 2 * pad, (lw * 0.26) / aspect);
  if (w / hh < aspect) w = hh * aspect;
  else hh = w / aspect;
  if (w >= lw) return land;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  return [cx - w / 2, cy - hh / 2, cx + w / 2, cy + hh / 2];
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpFrame = (a: Frame, b: Frame, t: number): Frame => ({
  x: lerp(a.x, b.x, t),
  y: lerp(a.y, b.y, t),
  k: lerp(a.k, b.k, t),
});

function wrap(
  g: CanvasRenderingContext2D,
  text: string,
  maxW: number,
  maxLines: number,
): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const t = line ? `${line} ${word}` : word;
    if (line && g.measureText(t).width > maxW) {
      out.push(line);
      line = word;
    } else line = t;
  }
  if (line) out.push(line);
  return out.slice(0, maxLines);
}

export default function ForecastReality() {
  const ctx = useScene();
  const colors = useColors();
  const { land, failed: noLand } = useLand();
  const mode =
    String(ctx.opt.mode ?? "busiest") === "latest" ? "latest" : "busiest";
  const feed = useFeed<Resp>(`/api/verify/severe?mode=${mode}`, 1_800_000);
  const data = feed.data;

  const built = useMemo(() => {
    if (!land || !data) return null;
    const polys = data.polys.map((p) => ({ ...p, path: new Path2D(p.d) }));
    const unit: Frame = { x: 0, y: 0, k: 1 };
    const focus = data.focus.map(([lon, lat]) => onFrame(unit, lon, lat));
    const box = zoomBox(focus, land.box, 1.6);
    const rs = data.reports;
    const lons = rs.map((r) => r.lon).sort((a, b) => a - b);
    const midLon = lons.length ? lons[Math.floor(lons.length / 2)] : -95;
    // The span of the day the reports cover, with a little before and after, and never under 3 hours.
    let w0 = rs.length ? rs[0].t : Date.parse(`${data.day}T12:00:00Z`);
    let w1 = rs.length ? rs[rs.length - 1].t : w0 + 24 * 3_600_000;
    w0 -= 30 * 60_000;
    w1 += 30 * 60_000;
    if (w1 - w0 < 3 * 3_600_000) {
      const mid = (w0 + w1) / 2;
      w0 = mid - 1.5 * 3_600_000;
      w1 = mid + 1.5 * 3_600_000;
    }
    // Tornadoes last, so they sit on top of the rest.
    const rank = { hail: 0, wind: 1, tornado: 2 } as const;
    const ordered = [...rs].sort((a, b) => rank[a.k] - rank[b.k] || a.t - b.t);
    // How many reports fall in each slice of the day, for the "when they came in" chart.
    const sliceOf = (t: number) =>
      Math.min(NB - 1, Math.floor(((t - w0) / (w1 - w0)) * NB));
    const slices = Array.from({ length: NB }, () => 0);
    for (const r of rs) slices[sliceOf(r.t)]++;
    return {
      sliceOf,
      sliceMax: Math.max(1, ...slices),
      polys,
      box,
      tz: tzFor(midLon),
      w0,
      w1,
      ordered,
      outside: rs.filter((r) => r.cat < 1).length,
      topRank: Math.max(-1, ...data.polys.map((p) => p.rank)),
    };
  }, [land, data]);
  const bad = feed.failed || noLand;
  useDone(!!built || bad);

  useEffect(() => {
    if (!data) return;
    ctx.title({
      kick: "Severe weather check",
      title: "Forecast|vs Reality",
      sub: `${data.label} · the outlook against the storm reports`,
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  if (!land || !data || !built)
    return bad ? (
      <Empty
        title="No severe weather check"
        text="The Storm Prediction Center's outlook archive or its storm report list could not be read just now."
      />
    ) : null;

  const accent = tvc(colors, "tv:vid:edge");
  const panel = tvc(colors, "tv:vid:panel");
  const outCol = tvc(colors, "tv:vf:outside");
  const kcol = (k: Kind) => tvc(colors, `tv:vr:${k}`);
  const v = data.verdict;
  const tone = tvc(colors, TONE[v.tone]);
  const topColor =
    built.topRank >= 0 ? (data.legend[built.topRank]?.color ?? "#fff") : "#fff";
  const dayText = new Date(`${data.day}T12:00:00Z`)
    .toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    })
    .replace(",", " ·")
    .toUpperCase();
  const issued = stamp(data.issued, built.tz);

  const draw = (h: HudCtx) => {
    const { g, u, sec } = h;
    stage(h, accent);
    const { map, side } = splitStage(h, 1.6);
    const intro = into(sec, 0, INTRO + 0.3);
    const cam = ease(span(sec, ZOOM_AT, ZOOM_LEN));
    const fWide = fitFrame(map, land.box);
    const fZoom = fitFrame(map, built.box);
    const f =
      cam <= 0 ? fWide : cam >= 1 ? fZoom : lerpFrame(fWide, fZoom, cam);

    // ----- the map
    g.save();
    g.globalAlpha = intro;
    rr(g, map.x, map.y, map.w, map.h, 26 * u);
    const bg = g.createLinearGradient(0, map.y, 0, map.y + map.h);
    bg.addColorStop(0, "rgba(10,18,32,0.9)");
    bg.addColorStop(1, "rgba(4,8,15,0.9)");
    g.fillStyle = bg;
    g.fill();
    g.save();
    g.clip();
    if (cam > 0 && cam < 1) {
      // Moving: draw the land straight, since the laid-down copy is made for one scale.
      inFrame(g, f, () => {
        g.fillStyle = "rgba(120,150,200,0.1)";
        g.fill(land.path);
        g.lineJoin = "round";
        g.lineWidth = (1.4 * u) / f.k;
        g.strokeStyle = "rgba(190,215,255,0.34)";
        g.stroke(land.path);
      });
    } else {
      drawLand(h, f, land, {
        fill: "rgba(120,150,200,0.1)",
        line: "rgba(190,215,255,0.34)",
        glow: alpha(accent, 0.12),
      });
    }

    // The risk areas sweep on from the west.
    const sweep = ease(span(sec, SWEEP_AT, SWEEP_LEN));
    if (sweep > 0) {
      g.save();
      g.beginPath();
      g.rect(map.x, map.y, map.w * sweep + 6 * u, map.h);
      g.clip();
      inFrame(g, f, () => {
        for (const p of built.polys) {
          g.globalAlpha = intro * (p.rank === 0 ? 0.5 : 0.8);
          g.fillStyle = p.c;
          g.fill(p.path);
          g.lineWidth = (1.6 * u) / f.k;
          g.strokeStyle = alpha("#ffffff", p.rank === 0 ? 0.16 : 0.55);
          g.stroke(p.path);
        }
      });
      g.restore();
    }

    // The reports, each at the minute it happened.
    const spanSec = (built.w1 - built.w0) / (REPORTS_END - REPORTS_AT);
    const sOf = (t: number) => REPORTS_AT + (t - built.w0) / spanSec;
    const dense = built.ordered.length > 120;
    const counts: Record<Kind, number> = { tornado: 0, wind: 0, hail: 0 };
    const live: Record<Kind, number>[] = Array.from({ length: NB }, () => ({
      tornado: 0,
      wind: 0,
      hail: 0,
    }));
    for (const r of built.ordered) {
      const age = sec - sOf(r.t);
      if (age < 0) continue;
      counts[r.k]++;
      live[built.sliceOf(r.t)][r.k]++;
      const [x, y] = onFrame(f, r.lon, r.lat);
      const big = r.k === "tornado";
      if (r.cat < 1 && built.outside <= 30 && age > 0.8) {
        // A report that came from outside every risk area wears a dashed ring.
        g.save();
        g.globalAlpha = Math.min(1, (age - 0.8) * 2) * 0.85;
        g.setLineDash([4 * u, 4 * u]);
        g.lineWidth = 1.8 * u;
        g.strokeStyle = outCol;
        g.beginPath();
        g.arc(x, y, (big ? 17 : 12) * u, 0, Math.PI * 2);
        g.stroke();
        g.restore();
      }
      ping(h, x, y, age, kcol(r.k), {
        r: (big ? 8 : dense ? 3.4 : 4.4) * (cam > 0.5 ? 1.15 : 1),
        ring: big ? 1.5 : 0.9,
        keep: big ? 0.95 : dense ? 0.5 : 0.65,
      });
    }
    g.restore(); // the map clip

    // The phase and the clock, top left of the map.
    const phase = sec < REPORTS_AT - 0.4 ? 0 : sec < VERDICT_AT - 0.2 ? 1 : 2;
    const prog = Math.min(
      1,
      Math.max(0, (sec - REPORTS_AT) / (REPORTS_END - REPORTS_AT)),
    );
    const headMs = built.w0 + (built.w1 - built.w0) * prog;
    const chipW = Math.min(map.w * 0.62, 430 * u);
    const cx = map.x + 22 * u;
    const cy = map.y + 22 * u;
    plate(h, cx, cy, chipW, 88 * u, {
      panel,
      edge: alpha(accent, 0.6),
      a: 0.88,
      r: 20,
    });
    const words = ["THE FORECAST", "WHAT HAPPENED", "THE VERDICT"];
    tag(h, words[phase], cx + 22 * u, cy + 34 * u, {
      size: 14,
      color: phase === 2 ? tone : accent,
    });
    g.textAlign = "left";
    g.textBaseline = "alphabetic";
    g.font = `800 ${34 * u}px ${h.font.display}`;
    g.fillStyle = h.ink;
    const s = stamp(headMs, built.tz);
    const line =
      phase === 0
        ? `ISSUED ${issued.time} ${issued.zone}`
        : phase === 1
          ? `${s.day} ${s.time} ${s.zone}`
          : `${v.total} REPORTS IN ALL`;
    g.fillText(line, cx + 22 * u, cy + 70 * u, chipW - 44 * u);
    if (phase === 1) {
      rr(g, cx + 22 * u, cy + 78 * u, chipW - 44 * u, 3 * u, 1.5 * u);
      g.fillStyle = alpha(h.ink, 0.16);
      g.fill();
      rr(
        g,
        cx + 22 * u,
        cy + 78 * u,
        Math.max(3 * u, (chipW - 44 * u) * prog),
        3 * u,
        1.5 * u,
      );
      g.fillStyle = accent;
      g.fill();
    }

    rr(g, map.x, map.y, map.w, map.h, 26 * u);
    g.lineWidth = 2 * u;
    g.strokeStyle = alpha(accent, 0.55);
    g.shadowColor = accent;
    g.shadowBlur = 14 * u;
    g.stroke();
    g.restore(); // the intro fade

    // ----- the side: the forecast, then the reports, then the verdict
    const px = side.x;
    const pw = side.w;
    let y = side.y;
    g.save();
    g.globalAlpha = intro;
    tag(h, "SEVERE WEATHER CHECK", px, y + 14 * u, { size: 14, a: 0.7 });
    title(h, dayText, px, y + (h.portrait ? 92 : 80) * u, {
      size: h.portrait ? 84 : 70,
      glow: accent,
    });
    y += (h.portrait ? 124 : 112) * u;

    // What the outlook said.
    const ph = 96 * u;
    const pa = into(sec, SWEEP_AT + 0.8, 0.6);
    g.save();
    g.globalAlpha = intro * pa;
    plate(h, px, y, pw, ph, {
      panel,
      edge: built.topRank >= 0 ? topColor : alpha(h.ink, 0.3),
      a: 0.92,
      glow: built.topRank >= 2,
      r: 24,
    });
    tag(h, "THE OUTLOOK'S HIGHEST RISK", px + 26 * u, y + 34 * u, {
      size: 13,
      a: 0.7,
    });
    g.textAlign = "left";
    g.textBaseline = "alphabetic";
    g.font = `800 ${44 * u}px ${h.font.display}`;
    g.fillStyle =
      built.topRank >= 1 ? lift(topColor, 0.55) : alpha(h.ink, 0.75);
    g.fillText(
      (built.topRank >= 1
        ? (data.top ?? "")
        : "GENERAL THUNDER ONLY"
      ).toUpperCase(),
      px + 26 * u,
      y + 78 * u,
      pw * 0.58,
    );
    // The five levels, the highest in play lit.
    const sw = 22 * u;
    const gap = 7 * u;
    const lx = px + pw - 26 * u - (5 * sw + 4 * gap);
    data.legend.slice(1).forEach((l, i) => {
      const hot = i + 1 === built.topRank;
      g.save();
      if (hot) {
        g.shadowColor = l.color;
        g.shadowBlur = 18 * u;
      }
      rr(g, lx + i * (sw + gap), y + 30 * u, sw, 38 * u, 7 * u);
      g.fillStyle = alpha(l.color, hot ? 1 : 0.3);
      g.fill();
      g.restore();
    });
    g.restore();
    y += ph + 22 * u;

    // The three hazards: forecast above, reports below.
    const cg = 14 * u;
    const cw = (pw - 2 * cg) / 3;
    const ch = (h.portrait ? 276 : 252) * u;
    const showReports = into(sec, REPORTS_AT - 0.3, 0.5);
    const verdictK = span(sec, VERDICT_AT, 0.7);
    KINDS.forEach((k, i) => {
      const a = into(sec, SWEEP_AT + 1.6 + i * 0.25, 0.6);
      if (a <= 0) return;
      const x = px + i * (cw + cg);
      const c = kcol(k);
      const hz = v.hazards[k];
      g.save();
      g.globalAlpha = intro * a;
      g.translate(0, (1 - a) * 14 * u);
      plate(h, x, y, cw, ch, { panel, edge: alpha(c, 0.7), a: 0.9, r: 22 });
      g.beginPath();
      g.arc(x + 24 * u, y + 34 * u, 7 * u, 0, Math.PI * 2);
      g.fillStyle = c;
      g.shadowColor = c;
      g.shadowBlur = 12 * u;
      g.fill();
      g.shadowBlur = 0;
      tag(h, NAME[k], x + 42 * u, y + 40 * u, { size: 15, color: h.ink });
      tag(h, "FORECAST", x + 22 * u, y + 74 * u, { size: 12, a: 0.6 });
      g.textAlign = "left";
      g.textBaseline = "alphabetic";
      g.font = `800 ${Math.min(62, (cw / u) * 0.3) * u}px ${h.font.display}`;
      g.fillStyle = hz.max > 0 ? lift(c, 0.6) : alpha(h.ink, 0.55);
      g.fillText(
        hz.max > 0 ? `${hz.max}%` : FLOOR[k],
        x + 22 * u,
        y + 130 * u,
        cw - 36 * u,
      );
      g.fillStyle = alpha(h.ink, 0.14);
      g.fillRect(x + 22 * u, y + 150 * u, cw - 44 * u, 1.5 * u);
      // The reports, counting up as they land.
      g.globalAlpha = intro * a * showReports;
      tag(h, "REPORTS", x + 22 * u, y + 182 * u, { size: 12, a: 0.6 });
      g.font = `800 ${Math.min(62, (cw / u) * 0.3) * u}px ${h.font.display}`;
      g.textAlign = "left";
      g.fillStyle = counts[k] > 0 ? lift(c, 0.65) : alpha(h.ink, 0.55);
      g.fillText(String(counts[k]), x + 22 * u, y + 238 * u, cw - 36 * u);
      if (verdictK > 0 && hz.n > 0) {
        // How many of them fell inside the hazard's own outlook, beside the count.
        g.globalAlpha = intro * a * verdictK;
        g.textAlign = "right";
        g.textBaseline = "alphabetic";
        g.font = `800 ${34 * u}px ${h.font.display}`;
        g.fillStyle = hz.inside === hz.n ? lift(c, 0.7) : "#ffd166";
        g.fillText(String(hz.inside), x + cw - 22 * u, y + 222 * u);
        tag(h, "INSIDE", x + cw - 22 * u, y + 238 * u, {
          size: 11,
          align: "right",
          a: 0.7,
        });
      }
      g.restore();
    });
    y += ch + 22 * u;

    // While the reports come in, when they came in: a bar for each slice of the day.
    const rest = side.y + side.h - y;
    const chartA = showReports * (1 - verdictK);
    if (chartA > 0 && rest > 120 * u) {
      g.save();
      g.globalAlpha = intro * chartA;
      plate(h, px, y, pw, rest, {
        panel,
        edge: alpha(h.ink, 0.22),
        a: 0.9,
        r: 24,
      });
      tag(h, "WHEN THEY CAME IN", px + 26 * u, y + 38 * u, {
        size: 13,
        a: 0.7,
      });
      const bx0 = px + 26 * u;
      const bx1 = px + pw - 26 * u;
      const by1 = y + rest - 46 * u;
      const by0 = y + 64 * u;
      const bw = (bx1 - bx0) / NB;
      g.fillStyle = alpha(h.ink, 0.2);
      g.fillRect(bx0, by1, bx1 - bx0, 1.5 * u);
      live.forEach((b, i) => {
        let top = by1;
        for (const k of ["hail", "wind", "tornado"] as const) {
          if (!b[k]) continue;
          const hh = (b[k] / built.sliceMax) * (by1 - by0);
          g.fillStyle = kcol(k);
          rr(
            g,
            bx0 + i * bw + bw * 0.12,
            top - hh,
            bw * 0.76,
            Math.max(2 * u, hh - 1.5 * u),
            2 * u,
          );
          g.fill();
          top -= hh;
        }
      });
      // The clock's place in the day.
      const px2 = bx0 + prog * (bx1 - bx0);
      g.fillStyle = accent;
      g.fillRect(px2 - 1 * u, by0 - 6 * u, 2 * u, by1 - by0 + 6 * u);
      for (const [fr, al] of [
        [0, "left"],
        [0.5, "center"],
        [1, "right"],
      ] as const) {
        const st = stamp(built.w0 + (built.w1 - built.w0) * fr, built.tz);
        tag(h, `${st.day} ${st.time}`, bx0 + fr * (bx1 - bx0), by1 + 30 * u, {
          size: 12,
          align: al,
          a: 0.62,
        });
      }
      g.restore();
    }

    // The verdict.
    if (verdictK > 0) {
      const vh = side.y + side.h - y;
      const pop = 1 + 0.7 * (1 - ease(verdictK)) ** 2;
      g.save();
      g.globalAlpha = intro * Math.min(1, verdictK * 2.5);
      plate(h, px, y, pw, vh, {
        panel,
        edge: tone,
        a: 0.94,
        glow: true,
        r: 26,
      });
      g.save();
      const off = Math.max(0, (vh - 218 * u) / 2 - 6 * u);
      g.translate(px + 28 * u, y + off + 46 * u);
      g.scale(pop, pop);
      g.textAlign = "left";
      g.textBaseline = "middle";
      g.font = `800 ${(h.portrait ? 60 : 50) * u}px ${h.font.display}`;
      g.fillStyle = tone;
      g.shadowColor = tone;
      g.shadowBlur = 22 * u;
      g.fillText(v.word, 0, 0, pw - 56 * u);
      g.restore();
      // The share caught, counting up, then the one-line note.
      const pctK = into(sec, VERDICT_AT + 0.5, 1.2);
      g.textBaseline = "alphabetic";
      g.textAlign = "left";
      let ny = y + off + 84 * u;
      if (v.caught !== null) {
        const big = `${Math.round(v.caught * 100 * pctK)}%`;
        g.font = `800 ${46 * u}px ${h.font.display}`;
        g.fillStyle = h.ink;
        g.fillText(big, px + 28 * u, ny + 42 * u);
        const bw = g.measureText("100%").width;
        tag(
          h,
          "OF REPORTS FELL INSIDE",
          px + 28 * u + bw + 22 * u,
          ny + 20 * u,
          {
            size: 14,
            a: 0.8,
          },
        );
        tag(h, "A RISK AREA", px + 28 * u + bw + 22 * u, ny + 46 * u, {
          size: 14,
          a: 0.8,
        });
        ny += 58 * u;
      }
      g.font = `500 ${(h.portrait ? 25 : 22) * u}px ${h.font.body}`;
      g.fillStyle = alpha(h.ink, 0.86);
      const room = Math.max(
        1,
        Math.floor((y + vh - 12 * u - ny) / (28 * u)) - 0,
      );
      wrap(g, v.note, pw - 56 * u, Math.min(room, 3)).forEach((ln, i) =>
        g.fillText(ln, px + 28 * u, ny + 24 * u + i * 28 * u),
      );
      g.restore();
    }
    g.restore();
  };

  return <Hud draw={draw} />;
}
