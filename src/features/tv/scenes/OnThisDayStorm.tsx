"use client";

import { useEffect, useMemo } from "react";
import { pick } from "@/lib/colors/registry";
import type { OtdClip } from "@/lib/history/clip";
import { windMph, tierOf } from "@/lib/tropical/style";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useScene } from "../core";
import { Empty, useDone } from "./PlaceKit";
import { Hud, alpha, ease, rr, type HudCtx } from "./video/clip";
import {
  drawLand,
  fitFrame,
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
  type Land,
} from "./video/kit";

/**
 * On This Day Storm (Jay's Social Corner, upgrade list Z2 05): the storm NOAA's records feature for
 * today's date. The year spins back from 1950 to the event's year on a timeline of every year's
 * count while the event's tornado tracks (or hurricane path, or wind and hail reports) already draw
 * on from west to east, so the map never waits for the timeline; the last beat names the storm and
 * gives NOAA's facts.
 */
export const ON_THIS_DAY_CLIP = 18;
const INTRO = 0.6;
const S0 = 0.9;
const S1 = 3.6;
const M0 = 1.3;
const M1 = 12.4;
const CARD_AT = 12.2;

const KIND: Record<OtdClip["kind"], string> = {
  tornado: "TORNADO OUTBREAK",
  hurricane: "HURRICANE LANDFALL",
  wind: "DAMAGING WIND",
  hail: "LARGE HAIL",
};

type P = [number, number];

function useBuilt(data: OtdClip | null, land: Land | null) {
  return useMemo(() => {
    if (!data || !land) return null;
    const unit: Frame = { x: 0, y: 0, k: 1 };
    const to = (p: P) => onFrame(unit, p[0], p[1]);
    const when = (i: number, n: number) =>
      n < 2 ? M0 + 0.4 : M0 + (M1 - M0 - 0.8) * ((i + 0.5) / n) ** 0.92;
    const tracks = data.tracks.map((t, i, all) => ({
      a: to(t.a),
      b: t.b ? to(t.b) : null,
      mag: t.mag,
      at: when(i, all.length),
    }));
    const reports = data.reports
      .map((r) => ({ k: r.k, p: to(r.p) }))
      .sort((a, b) => a.p[0] - b.p[0])
      .map((r, i, all) => ({ ...r, at: when(i, all.length) }));
    const storm = data.storm
      ? {
          pts: data.storm.pts.map((p) => ({ p: to([p[0], p[1]]), kt: p[2] })),
          land: to(data.storm.land),
          peak: Math.max(...data.storm.pts.map((p) => p[2])),
        }
      : null;

    // The picture: everything the event touched, with room round it.
    const xs: number[] = [];
    const ys: number[] = [];
    const add = (p: P) => {
      xs.push(p[0]);
      ys.push(p[1]);
    };
    if (storm) {
      storm.pts.forEach((s) => add(s.p));
      add(storm.land);
    } else if (tracks.length) {
      tracks.forEach((t) => {
        add(t.a);
        if (t.b) add(t.b);
      });
    } else reports.forEach((r) => add(r.p));
    let x0 = Math.min(...xs);
    let x1 = Math.max(...xs);
    let y0 = Math.min(...ys);
    let y1 = Math.max(...ys);
    const landW = land.box[2] - land.box[0];
    const pad = Math.max(x1 - x0, y1 - y0) * 0.16;
    x0 -= pad;
    x1 += pad;
    y0 -= pad;
    y1 += pad;
    // Never tighter than a few states, so the coast and the state lines still read.
    const minW = landW * 0.22;
    const minH = landW * 0.16;
    if (x1 - x0 < minW) {
      const c = (x0 + x1) / 2;
      x0 = c - minW / 2;
      x1 = c + minW / 2;
    }
    if (y1 - y0 < minH) {
      const c = (y0 + y1) / 2;
      y0 = c - minH / 2;
      y1 = c + minH / 2;
    }

    // A wide event gets a wide map, a tall one a squarer map.
    const aspect = Math.min(1.6, Math.max(1.0, (x1 - x0) / (y1 - y0)));

    // The timeline runs from the first year on record to the last.
    const years = data.series.bars?.map((b) => b.year) ?? [];
    const lo = Math.floor(Math.min(1950, data.year, ...years) / 10) * 10;
    const hi = Math.max(data.through, data.year);
    const top = Math.max(1, ...(data.series.bars?.map((b) => b.n) ?? [1]));
    return {
      tracks,
      reports,
      storm,
      area: [x0, y0, x1, y1] as [number, number, number, number],
      aspect,
      landAt: storm
        ? storm.pts.reduce(
            (best, q, i) =>
              Math.hypot(q.p[0] - storm.land[0], q.p[1] - storm.land[1]) <
              Math.hypot(
                storm.pts[best].p[0] - storm.land[0],
                storm.pts[best].p[1] - storm.land[1],
              )
                ? i
                : best,
            0,
          )
        : 0,
      lo,
      hi,
      top,
      strong: tracks.filter((t) => t.mag >= 3).length,
    };
  }, [data, land]);
}

/** Words wrapped to a width and a number of lines, the last one cut with an ellipsis. */
function wrap(
  g: CanvasRenderingContext2D,
  text: string,
  maxW: number,
  maxLines: number,
): string[] {
  const lines: string[] = [];
  let cur = "";
  for (const w of text.split(/\s+/).filter(Boolean)) {
    const t = cur ? `${cur} ${w}` : w;
    if (!cur || g.measureText(t).width <= maxW) cur = t;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    let l = lines[maxLines - 1];
    while (g.measureText(`${l}…`).width > maxW && l.includes(" "))
      l = l.slice(0, l.lastIndexOf(" "));
    lines[maxLines - 1] = `${l.replace(/[.,;:]$/, "")}…`;
  }
  return lines;
}

const inOut = (k: number) => (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2);

export default function OnThisDayStorm() {
  const ctx = useScene();
  const colors = useColors();
  const { land, failed: noLand } = useLand();
  const feed = useFeed<OtdClip>("/api/history/day", 3_600_000);
  const data = feed.data;
  const built = useBuilt(data, land);
  const bad = feed.failed || noLand;
  useDone(!!built || bad);

  useEffect(() => {
    if (!built || !data) return;
    ctx.title({
      kick: `NOAA records · ${data.date}`,
      title: "On This|Day",
      sub: `${data.year}: ${data.title}`,
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [built, data]);

  if (!land || !built || !data)
    return bad ? (
      <Empty
        title="No storm for this date"
        text="Today's storm from NOAA's records is not ready just now."
      />
    ) : null;

  const accent = tvc(colors, "tv:vid:edge");
  const panel = tvc(colors, "tv:vid:panel");
  const yearCol = tvc(colors, "tv:vo:year");
  const windCol = tvc(colors, "tv:vo:wind");
  const hailCol = tvc(colors, "tv:vo:hail");
  const ef = (m: number) =>
    tvc(colors, `tv:vs:ef${Math.min(4, Math.max(0, m))}`);
  const tier = (kt: number) => {
    const t = tierOf(kt);
    return { color: pick(colors, `trop:${t.key}`, t.color), label: t.label };
  };

  const draw = (h: HudCtx) => {
    const { g, u, sec } = h;
    stage(h, accent);
    const { map, side } = splitStage(h, built.aspect);
    const f = fitFrame(map, built.area);
    const intro = into(sec, 0, INTRO + 0.3);
    const at = (p: P): P => [f.x + p[0] * f.k, f.y + p[1] * f.k];

    // ----- the map
    g.save();
    g.globalAlpha = intro;
    rr(g, map.x, map.y, map.w, map.h, 26 * u);
    const bg = g.createLinearGradient(0, map.y, 0, map.y + map.h);
    bg.addColorStop(0, "rgba(6,10,22,0.97)");
    bg.addColorStop(1, "rgba(2,5,12,0.97)");
    g.fillStyle = bg;
    g.fill();
    g.save();
    g.clip();
    // The camera settles in over the first seconds.
    const z = 1 + 0.16 * (1 - into(sec, 0.2, 3.6));
    const mcx = map.x + map.w / 2;
    const mcy = map.y + map.h / 2;
    g.translate(mcx, mcy);
    g.scale(z, z);
    g.translate(-mcx, -mcy);
    drawLand(h, f, land, {
      fill: "rgba(120,150,200,0.09)",
      line: "rgba(190,215,255,0.3)",
    });

    const live = into(sec, M0 - 0.3, 0.6);
    // A bright pulse over the strong tracks once the sweep is done.
    const pulse = Math.max(0, 1 - Math.abs(sec - (M1 + 0.2)) / 0.7);
    let landed = 0;
    let reported = 0;
    let curKt = 0;

    g.lineCap = "round";
    g.lineJoin = "round";
    for (const t of built.tracks) {
      const k = span(sec, t.at, 0.45);
      if (k <= 0) continue;
      landed++;
      const col = ef(t.mag);
      const [ax, ay] = at(t.a);
      const hot = Math.max(0, 1 - (sec - t.at) / 0.9);
      const w = (3.2 + Math.max(0, t.mag) * 1.3) * u;
      const settled = (t.mag >= 3 ? 0.95 : 0.7) + pulse * 0.3;
      g.save();
      g.globalAlpha = Math.min(1, live * (0.55 + 0.45 * ease(k)) * settled);
      g.strokeStyle = col;
      g.lineWidth = w;
      g.shadowColor = col;
      g.shadowBlur = (t.mag >= 3 ? 16 : 7) * u * (1 + hot);
      g.beginPath();
      g.moveTo(ax, ay);
      if (t.b) {
        const [bx, by] = at(t.b);
        const hx = ax + (bx - ax) * ease(k);
        const hy = ay + (by - ay) * ease(k);
        if (Math.hypot(bx - ax, by - ay) < 1.2 * u) g.lineTo(ax + 0.01, ay);
        else g.lineTo(hx, hy);
        g.stroke();
        if (k < 1) {
          g.beginPath();
          g.arc(hx, hy, w * 1.1, 0, Math.PI * 2);
          g.fillStyle = "#fff";
          g.fill();
        }
      } else {
        g.lineTo(ax + 0.01, ay);
        g.stroke();
      }
      g.restore();
      if (t.mag >= 3 && live > 0)
        ping(h, ax, ay, sec - t.at, col, { r: 4.5, ring: 1.0, keep: 0.0 });
    }

    // Reports (wind and hail days, and the strays of a tornado day).
    for (const r of built.reports) {
      const age = sec - r.at;
      if (age < 0) continue;
      reported++;
      const col = r.k === "hail" ? hailCol : r.k === "wind" ? windCol : ef(2);
      const [x, y] = at(r.p);
      g.save();
      g.globalAlpha = live;
      ping(h, x, y, age, col, { r: r.k === "hail" ? 4 : 3.4, keep: 0.6 });
      g.restore();
    }

    // A hurricane: the path draws in strength colors, the eye leading it.
    if (built.storm) {
      const s = built.storm;
      const n = s.pts.length;
      const q = span(sec, M0, M1 - M0 - 0.9);
      const head = q * (n - 1);
      const i0 = Math.min(n - 2, Math.floor(head));
      const kk = head - i0;
      g.save();
      g.globalAlpha = live;
      for (let i = 0; i < n - 1 && i <= head; i++) {
        const [ax, ay] = at(s.pts[i].p);
        let [bx, by] = at(s.pts[i + 1].p);
        if (i === i0 && kk < 1) {
          bx = ax + (bx - ax) * kk;
          by = ay + (by - ay) * kk;
        }
        const t = tier(s.pts[i + 1].kt);
        g.strokeStyle = t.color;
        g.lineWidth = 4.2 * u;
        g.shadowColor = t.color;
        g.shadowBlur = 10 * u;
        g.beginPath();
        g.moveTo(ax, ay);
        g.lineTo(bx, by);
        g.stroke();
      }
      g.restore();
      if (n > 1) {
        const a = s.pts[i0];
        const b = s.pts[i0 + 1];
        const hp = at([
          a.p[0] + (b.p[0] - a.p[0]) * kk,
          a.p[1] + (b.p[1] - a.p[1]) * kk,
        ]);
        curKt = a.kt + (b.kt - a.kt) * kk;
        const tc = tier(curKt).color;
        g.save();
        g.globalAlpha = live;
        g.translate(hp[0], hp[1]);
        g.rotate(sec * 3.2);
        g.strokeStyle = tc;
        g.lineWidth = 3 * u;
        g.shadowColor = tc;
        g.shadowBlur = 16 * u;
        for (let arm = 0; arm < 2; arm++) {
          g.beginPath();
          g.arc(0, 0, 15 * u, arm * Math.PI + 0.3, arm * Math.PI + 2.4);
          g.stroke();
        }
        g.beginPath();
        g.arc(0, 0, 4 * u, 0, Math.PI * 2);
        g.fillStyle = "#fff";
        g.fill();
        g.restore();
      }
      if (n > 1) {
        const tl = M0 + (M1 - M0 - 0.9) * (built.landAt / (n - 1));
        if (sec >= tl) {
          const [lx, ly] = at(s.land);
          ping(h, lx, ly, sec - tl, tier(s.pts[built.landAt].kt).color, {
            r: 6,
            ring: 1.2,
            keep: 0.9,
          });
        }
      }
    }
    g.restore(); // the map clip and camera

    // The chip: what this is, its year, and the running count.
    const chipW = Math.min(map.w * 0.7, 470 * u);
    const cx = map.x + 22 * u;
    const cy = map.y + 22 * u;
    plate(h, cx, cy, chipW, 88 * u, {
      panel,
      edge: alpha(accent, 0.6),
      a: 0.88,
      r: 20,
    });
    tag(h, KIND[data.kind], cx + 22 * u, cy + 34 * u, {
      size: 14,
      color: accent,
    });
    g.textAlign = "left";
    g.textBaseline = "alphabetic";
    g.font = `800 ${34 * u}px ${h.font.display}`;
    g.fillStyle = h.ink;
    const crossed =
      built.storm &&
      sec >=
        M0 +
          (M1 - M0 - 0.9) *
            (built.landAt / Math.max(1, built.storm.pts.length - 1));
    const chipKt =
      built.storm && crossed ? built.storm.pts[built.landAt].kt : curKt;
    const chipText = built.storm
      ? chipKt > 0
        ? `${crossed ? "LANDFALL  " : ""}${tier(chipKt).label.toUpperCase()}  ${windMph(chipKt)} MPH`
        : `${data.year}`
      : data.kind === "tornado"
        ? `${data.year}  ·  ${landed} TRACKS`
        : `${data.year}  ·  ${reported} REPORTS`;
    g.fillText(chipText, cx + 22 * u, cy + 72 * u, chipW - 44 * u);

    rr(g, map.x, map.y, map.w, map.h, 26 * u);
    g.lineWidth = 2 * u;
    g.strokeStyle = alpha(accent, 0.55);
    g.shadowColor = accent;
    g.shadowBlur = 14 * u;
    g.stroke();
    g.restore(); // the intro fade

    // ----- the side: the date, the year spin and the card
    const px = side.x;
    const pw = side.w;
    let y = side.y;
    g.save();
    g.globalAlpha = intro;
    tag(h, "ON THIS DAY IN WEATHER HISTORY", px, y + 14 * u, {
      size: 13,
      a: 0.7,
    });
    title(h, data.date.toUpperCase(), px, y + (h.portrait ? 92 : 80) * u, {
      size: h.portrait ? 84 : 70,
      glow: accent,
    });
    y += (h.portrait ? 124 : 112) * u;

    // The year spins back from the first on record to the event's.
    const sp = inOut(span(sec, S0, S1 - S0));
    const yearNow = Math.round(built.lo + (data.year - built.lo) * sp);
    const arrived = sec >= S1;
    const yh = (h.portrait ? 200 : 190) * u;
    plate(h, px, y, pw, yh, {
      panel,
      edge: arrived ? yearCol : alpha(accent, 0.55),
      a: 0.92,
      glow: arrived,
      r: 24,
    });
    tag(h, data.series.label, px + 26 * u, y + 36 * u, { size: 13, a: 0.7 });
    g.textAlign = "left";
    g.textBaseline = "alphabetic";
    g.font = `800 ${(h.portrait ? 84 : 72) * u}px ${h.font.display}`;
    g.save();
    if (arrived) {
      g.shadowColor = yearCol;
      g.shadowBlur = 24 * u;
    }
    g.fillStyle = arrived ? yearCol : h.ink;
    g.fillText(String(yearNow), px + 26 * u, y + yh - 30 * u);
    g.restore();

    const numW = (h.portrait ? 250 : 215) * u;
    const chx = px + 26 * u + numW;
    const chw = pw - 52 * u - numW;
    const chy = y + 54 * u;
    const chh = yh - 54 * u - 34 * u;
    const span0 = built.hi - built.lo;
    const xOf = (yr: number) => chx + ((yr - built.lo) / span0) * chw;
    // The ruler, with a tick for each decade.
    g.fillStyle = alpha(h.ink, 0.22);
    g.fillRect(chx, chy + chh, chw, 2 * u);
    g.font = `700 ${12 * u}px ${h.font.mono}`;
    g.textAlign = "center";
    for (let yr = built.lo; yr <= built.hi; yr += 10) {
      if ((yr - built.lo) % 20 === 0 || span0 < 90) {
        g.fillStyle = alpha(h.ink, 0.5);
        g.fillText(String(yr), xOf(yr), chy + chh + 22 * u);
      }
      g.fillStyle = alpha(h.ink, 0.35);
      g.fillRect(xOf(yr) - 0.75 * u, chy + chh, 1.5 * u, 6 * u);
    }
    const bw = Math.max(2 * u, (chw / (span0 + 1)) * 0.72);
    for (const b of data.series.bars ?? []) {
      if (b.year > yearNow || b.n <= 0) continue;
      const mine = b.year === data.year;
      const bh = Math.max(3 * u, (b.n / built.top) ** 0.7 * chh);
      g.fillStyle = mine && arrived ? yearCol : alpha(accent, mine ? 0.9 : 0.5);
      if (mine && arrived) {
        g.shadowColor = yearCol;
        g.shadowBlur = 14 * u;
      }
      g.fillRect(xOf(b.year) - bw / 2, chy + chh - bh, bw, bh);
      g.shadowBlur = 0;
    }
    // The playhead: the year the spin is at, and the event once it lands.
    const hx = xOf(yearNow);
    g.fillStyle = arrived ? yearCol : alpha(h.ink, 0.8);
    g.fillRect(hx - 1 * u, chy, 2 * u, chh + 6 * u);
    g.beginPath();
    g.moveTo(hx - 7 * u, chy - 2 * u);
    g.lineTo(hx + 7 * u, chy - 2 * u);
    g.lineTo(hx, chy + 9 * u);
    g.closePath();
    g.fill();
    y += yh + 22 * u;

    // The storm's card: its name, one line and NOAA's facts.
    const ca = into(sec, CARD_AT, 0.8);
    if (ca > 0) {
      const ch = Math.max(210 * u, side.y + side.h - y);
      g.save();
      g.globalAlpha = intro * ca;
      g.translate(0, (1 - ca) * 26 * u);
      plate(h, px, y, pw, ch, {
        panel,
        edge: yearCol,
        a: 0.94,
        glow: true,
        r: 24,
      });
      tag(h, `${data.year}  ·  ${KIND[data.kind]}`, px + 26 * u, y + 38 * u, {
        size: 13,
        color: yearCol,
      });
      g.textAlign = "left";
      g.textBaseline = "alphabetic";
      const tSize = (h.portrait ? 44 : 38) * u;
      g.font = `800 ${tSize}px ${h.font.display}`;
      g.fillStyle = h.ink;
      let ty = y + 38 * u + tSize + 12 * u;
      for (const l of wrap(g, data.title, pw - 52 * u, 2)) {
        g.fillText(l, px + 26 * u, ty);
        ty += tSize * 1.12;
      }
      const lSize = (h.portrait ? 30 : 26) * u;
      g.font = `500 ${lSize}px ${h.font.body}`;
      g.fillStyle = alpha(h.ink, 0.82);
      ty += 6 * u;
      const room = Math.max(
        1,
        Math.floor((y + ch - 100 * u - ty) / (lSize * 1.35)),
      );
      for (const l of wrap(g, data.line, pw - 52 * u, Math.min(4, room))) {
        g.fillText(l, px + 26 * u, ty);
        ty += lSize * 1.35;
      }
      // The facts along the bottom.
      const facts = data.stats.slice(0, 3);
      if (facts.length) {
        const cw = (pw - 52 * u) / facts.length;
        facts.forEach((s, i) => {
          const sa = into(sec, CARD_AT + 0.5 + i * 0.25, 0.6);
          const fx = px + 26 * u + cw * i;
          g.save();
          g.globalAlpha = sa;
          g.textAlign = "left";
          g.font = `800 ${(h.portrait ? 38 : 32) * u}px ${h.font.display}`;
          g.fillStyle = yearCol;
          g.fillText(s.v, fx, y + ch - 44 * u, cw - 12 * u);
          tag(h, s.k.toUpperCase(), fx, y + ch - 20 * u, { size: 11, a: 0.65 });
          g.restore();
        });
      }
      g.restore();
    }
    g.restore();
  };

  return <Hud draw={draw} />;
}
