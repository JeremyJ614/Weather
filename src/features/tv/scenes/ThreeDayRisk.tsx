"use client";

import { useEffect, useMemo } from "react";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useScene } from "../core";
import { Empty, useDone } from "./PlaceKit";
import { Hud, alpha, rr, type HudCtx } from "./video/clip";
import {
  drawLand,
  fitFrame,
  inFrame,
  into,
  plate,
  span,
  splitStage,
  stage,
  tag,
  title,
  useLand,
  type Land,
} from "./video/kit";

/**
 * The Three Day Severe Risk (Jay's Social Corner, upgrade list Z2 11): the Storm Prediction
 * Center's categorical outlook for today, tomorrow and the day after, one after another on the
 * lower 48. Each day's risk areas sweep on from the west, a plate names the day and its highest
 * level, the legend shows only the levels in play and the states under the highest risk are
 * listed. The last beat says which day carries the week's biggest threat.
 */
export const THREE_DAY_CLIP = 16;
const INTRO = 0.6;
const EACH = 4.8;
const DAYS = ["TODAY", "TOMORROW", "DAY 3"] as const;

type Poly = { c: string; d: string; sig?: boolean };
type Outlook = {
  title: string;
  valid: string;
  polys: Poly[];
  legend: { label: string; color: string }[];
  top: string;
};
type Built = {
  day: string;
  valid: string;
  top: string;
  topColor: string;
  /** Rank of the highest level in play (0 for general thunder or nothing). */
  rank: number;
  polys: { c: string; path: Path2D; rank: number }[];
  levels: { label: string; color: string; rank: number }[];
  /** Every level from the lowest risk to the highest, in play or not. */
  ladder: { label: string; color: string; rank: number }[];
  states: string[];
};

const norm = (c: string) => c.toLowerCase();

function build(o: Outlook, day: string, land: Land): Built {
  const rankOf = new Map(o.legend.map((l, i) => [norm(l.color), i]));
  const polys = o.polys
    .map((p) => ({
      c: p.c,
      path: new Path2D(p.d),
      rank: rankOf.get(norm(p.c)) ?? 0,
    }))
    .sort((a, b) => a.rank - b.rank);
  const used = new Set(polys.map((p) => p.rank));
  const levels = o.legend
    .map((l, i) => ({ ...l, rank: i }))
    .filter((l) => used.has(l.rank) && l.rank > 0);
  const rank = Math.max(0, ...used);
  const topColor = o.legend[rank]?.color ?? "#ffffff";
  // States whose middle lies inside an area of the highest level.
  const q = document.createElement("canvas").getContext("2d");
  const top = polys.filter((p) => p.rank === rank && rank > 0);
  const states =
    q && top.length
      ? land.states
          .filter((s) => top.some((p) => q.isPointInPath(p.path, s.x, s.y)))
          .map((s) => s.id)
      : [];
  return {
    day,
    valid: o.valid,
    top: rank > 0 ? o.legend[rank].label : "General thunder only",
    topColor,
    rank,
    polys,
    levels,
    ladder: o.legend
      .map((l, i) => ({ ...l, rank: i }))
      .filter((l) => l.rank > 0),
    states,
  };
}

export default function ThreeDayRisk() {
  const ctx = useScene();
  const colors = useColors();
  const { land, failed: noLand } = useLand();
  const d1 = useFeed<Outlook>("/api/spc/outlook?day=1", 900_000);
  const d2 = useFeed<Outlook>("/api/spc/outlook?day=2", 900_000);
  const d3 = useFeed<Outlook>("/api/spc/outlook?day=3", 900_000);
  const days = useMemo<Built[] | null>(() => {
    if (!land || !d1.data || !d2.data || !d3.data) return null;
    return [d1.data, d2.data, d3.data].map((o, i) => build(o, DAYS[i], land));
  }, [land, d1.data, d2.data, d3.data]);
  const bad = d1.failed || d2.failed || d3.failed || noLand;
  useDone(!!days || bad);

  useEffect(() => {
    if (!days) return;
    ctx.title({
      kick: "Storm Prediction Center",
      title: "Three Day|Severe Risk",
      sub: "Categorical outlook for today, tomorrow and day 3",
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days]);

  if (!land || !days)
    return bad ? (
      <Empty
        title="The outlook is unavailable"
        text="The Storm Prediction Center's outlook could not be read just now."
      />
    ) : null;

  const accent = tvc(colors, "tv:vid:edge");
  const panel = tvc(colors, "tv:vid:panel");
  const total = tvc(colors, "tv:vid:total");
  const worst = days.reduce((a, d) => (d.rank > a.rank ? d : a), days[0]);

  const draw = (h: HudCtx) => {
    const { g, u, sec } = h;
    stage(h, accent);
    const { map, side } = splitStage(h, 1.6);
    const f = fitFrame(map, land.box);
    const idx = Math.min(2, Math.max(0, Math.floor((sec - INTRO) / EACH)));
    const local = sec - INTRO - idx * EACH;
    const cur = days[idx];
    const prev = idx > 0 ? days[idx - 1] : null;
    // The new day takes over from the one before it over about a second.
    const swap = idx === 0 ? 1 : into(local, 0, 0.9);
    const sweep = into(local, 0.05, 1.4);
    const intro = into(sec, 0, INTRO + 0.3);

    g.save();
    g.globalAlpha = intro;
    drawLand(h, f, land, {
      fill: "rgba(120,150,200,0.1)",
      line: "rgba(190,215,255,0.34)",
      glow: alpha(accent, 0.14),
    });
    g.restore();

    const paint = (b: Built, a: number, wipe: number) => {
      if (a <= 0) return;
      g.save();
      g.globalAlpha = a * intro;
      // The areas sweep on from the west.
      const [x0, , x1] = land.box;
      g.beginPath();
      g.rect(f.x + x0 * f.k - 4, 0, (x1 - x0) * f.k * wipe + 8, h.h);
      g.clip();
      inFrame(g, f, () => {
        for (const p of b.polys) {
          g.globalAlpha = a * intro * (p.rank === 0 ? 0.55 : 0.84);
          g.fillStyle = p.c;
          g.fill(p.path);
          g.lineWidth = (1.6 * u) / f.k;
          g.strokeStyle = alpha("#ffffff", p.rank === 0 ? 0.18 : 0.55);
          g.stroke(p.path);
        }
      });
      g.restore();
    };
    if (prev) paint(prev, 1 - swap, 1);
    paint(cur, idx === 0 ? 1 : swap, idx === 0 ? sweep : Math.max(swap, sweep));

    // The day plate, the highest level, the legend and the states.
    const px = side.x;
    const pw = side.w;
    const k2 = into(local, 0.15, 0.7);
    g.save();
    g.globalAlpha = intro;
    // Where we are in the three days.
    const railY = side.y + 18 * u;
    DAYS.forEach((dn, i) => {
      const w3 = (pw - 2 * 14 * u) / 3;
      const x = px + i * (w3 + 14 * u);
      const on = i === idx;
      rr(g, x, railY, w3, 8 * u, 4 * u);
      g.fillStyle = alpha(h.ink, 0.16);
      g.fill();
      const fill = i < idx ? 1 : i === idx ? span(local, 0, EACH) : 0;
      if (fill > 0) {
        rr(g, x, railY, Math.max(8 * u, w3 * fill), 8 * u, 4 * u);
        g.fillStyle = on ? accent : alpha(accent, 0.55);
        g.fill();
      }
      tag(h, dn, x + w3 / 2, railY + 36 * u, {
        size: 14,
        align: "center",
        color: on ? h.ink : alpha(h.ink, 0.45),
      });
    });
    // The big day name.
    const ty = railY + 150 * u;
    g.globalAlpha = intro * k2;
    title(h, cur.day, px, ty, { size: h.portrait ? 120 : 108, glow: accent });
    tag(h, cur.valid.toUpperCase(), px, ty + 40 * u, { size: 15, a: 0.66 });
    // The highest level in play.
    const by = ty + 78 * u;
    const bh = 96 * u;
    plate(h, px, by, pw, bh, {
      panel,
      edge: cur.rank > 0 ? cur.topColor : alpha(h.ink, 0.3),
      a: 0.92,
      glow: cur.rank >= 2,
      r: 24,
    });
    tag(h, "HIGHEST RISK", px + 28 * u, by + 36 * u, { size: 14, a: 0.7 });
    g.textAlign = "left";
    g.textBaseline = "alphabetic";
    g.font = `800 ${46 * u}px ${h.font.display}`;
    g.fillStyle = cur.rank > 0 ? cur.topColor : alpha(h.ink, 0.7);
    g.shadowColor = cur.topColor;
    g.shadowBlur = cur.rank > 0 ? 16 * u : 0;
    g.fillText(cur.top.toUpperCase(), px + 28 * u, by + 80 * u);
    g.shadowBlur = 0;
    // The ladder of levels, with a marker for each day that has begun.
    const ly = by + bh + 70 * u;
    const lh = 44 * u;
    const n = cur.ladder.length;
    const sw = (pw - (n - 1) * 6 * u) / n;
    cur.ladder.forEach((l, i) => {
      const a = into(local, 0.3 + i * 0.07, 0.5);
      const x = px + i * (sw + 6 * u);
      const hot = l.rank === cur.rank;
      g.globalAlpha = intro * a;
      g.save();
      if (hot) {
        g.shadowColor = l.color;
        g.shadowBlur = 24 * u;
      }
      rr(g, x, ly, sw, lh, 10 * u);
      g.fillStyle = alpha(l.color, hot ? 1 : 0.34);
      g.fill();
      g.restore();
      tag(h, String(l.rank), x + sw / 2, ly + lh + 30 * u, {
        size: 16,
        align: "center",
        color: hot ? h.ink : alpha(h.ink, 0.5),
      });
    });
    days.forEach((d, i) => {
      if (i > idx || d.rank <= 0) return;
      const born = into(sec, INTRO + i * EACH + 0.6, 0.5);
      const x = px + (d.rank - 1) * (sw + 6 * u) + sw / 2;
      const y = ly - 22 * u - (2 - i) * 0;
      g.globalAlpha = intro * born;
      g.beginPath();
      g.arc(x + (i - 1) * 16 * u, y, 11 * u, 0, Math.PI * 2);
      g.fillStyle = i === idx ? "#fff" : alpha("#fff", 0.55);
      g.shadowColor = d.topColor;
      g.shadowBlur = i === idx ? 16 * u : 0;
      g.fill();
      g.shadowBlur = 0;
      g.font = `800 ${14 * u}px ${h.font.mono}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillStyle = "#05080f";
      g.fillText(String(i + 1), x + (i - 1) * 16 * u, y + 1 * u);
    });
    g.textBaseline = "alphabetic";
    let ly2 = ly + lh + 30 * u;
    // The states under the highest risk.
    if (cur.states.length && ly2 < side.y + side.h - 50 * u) {
      ly2 += 36 * u;
      g.globalAlpha = intro * into(local, 1.0, 0.6);
      tag(h, "UNDER THE HIGHEST RISK", px, ly2, { size: 13, a: 0.62 });
      g.font = `800 ${28 * u}px ${h.font.display}`;
      g.fillStyle = cur.topColor;
      g.textAlign = "left";
      g.fillText(cur.states.slice(0, 14).join("  "), px, ly2 + 40 * u);
    }
    g.restore();

    // The last beat: the week's biggest threat.
    const fin = into(sec, INTRO + 3 * EACH - 0.2, 0.6);
    if (fin > 0 && worst.rank > 0) {
      g.save();
      g.globalAlpha = fin;
      const w2 = Math.min(map.w, 760 * u);
      const x = map.x + (map.w - w2) / 2;
      const y = map.y + map.h - 96 * u;
      plate(h, x, y, w2, 84 * u, {
        panel,
        edge: total,
        a: 0.95,
        glow: true,
        r: 42,
      });
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.font = `800 ${34 * u}px ${h.font.display}`;
      g.fillStyle = total;
      g.fillText(
        `BIGGEST THREAT: ${worst.day} · ${worst.top.toUpperCase()}`,
        x + w2 / 2,
        y + 44 * u,
      );
      g.restore();
    }
  };

  return <Hud draw={draw} />;
}
