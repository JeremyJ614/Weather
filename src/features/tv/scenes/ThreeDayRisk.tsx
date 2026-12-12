"use client";

import { useEffect, useMemo } from "react";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useScene } from "../core";
import { Empty, useDone } from "./PlaceKit";
import { Hud, alpha, rr, type HudCtx } from "./video/clip";
import {
  HAZARD_NAME,
  INTRO,
  asView,
  stepsFor,
  threeDayClip,
  type Step,
} from "./video/outlookViews";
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
 * Center's outlook on the lower 48. The overview plays today, tomorrow and the day after as the
 * categorical risk; a hazard view (tornado, hail or wind) plays likelihood then intensity for
 * today and tomorrow, then the day 3 combined risk (SPC issues hazard maps for Days 1 and 2 only).
 * Each map's areas sweep on from the west, a plate names the day and its highest level, the
 * legend shows the ladder and the states under the highest risk are listed. The last beat says
 * which day carries the biggest threat.
 */
export const THREE_DAY_CLIP = threeDayClip("all");
const DAYS = ["TODAY", "TOMORROW", "DAY 3"] as const;

type Poly = { c: string; d: string; sig?: boolean };
type Outlook = {
  title: string;
  valid: string | null;
  polys: Poly[];
  legend: { label: string; color: string }[];
  top: string | null;
  topPct?: number | null;
};
type Rung = { label: string; color: string; rank: number };
type Built = {
  step: Step;
  valid: string;
  /** Text for the highest-level plate. */
  top: string;
  topColor: string;
  /** Rank of the highest level in play (-1 when nothing is drawn). */
  rank: number;
  /** Is anything above general thunder (or any hazard area) drawn? */
  has: boolean;
  /** A number to rank the day by: SPC's probability for a likelihood map, else the level. */
  score: number;
  polys: { c: string; path: Path2D; rank: number }[];
  /** Every level of the scale that is drawn as a swatch, lowest first. */
  ladder: Rung[];
  states: string[];
};

const norm = (c: string) => c.toLowerCase();

function build(
  o: Outlook,
  step: Step,
  land: Land,
  hazard: string | null,
): Built {
  const cat = step.kind === "cat" || step.kind === "comb";
  const rankOf = new Map(o.legend.map((l, i) => [norm(l.color), i]));
  const polys = o.polys
    .map((p) => ({
      c: p.c,
      path: new Path2D(p.d),
      rank: rankOf.get(norm(p.c)) ?? 0,
    }))
    .sort((a, b) => a.rank - b.rank);
  const rank = polys.length ? Math.max(...polys.map((p) => p.rank)) : -1;
  const has = cat ? rank > 0 : polys.length > 0;
  const topColor = o.legend[Math.max(0, rank)]?.color ?? "#ffffff";
  // States whose middle lies inside an area of the highest level.
  const q = document.createElement("canvas").getContext("2d");
  const top = polys.filter((p) => p.rank === rank);
  const states =
    q && has
      ? land.states
          .filter((s) => top.some((p) => q.isPointInPath(p.path, s.x, s.y)))
          .map((s) => s.id)
      : [];
  const short = (l: string) => l.split(" · ")[0];
  const name = hazard ? hazard.toLowerCase() : "";
  let text: string;
  if (cat) text = has ? o.legend[rank].label : "General thunder only";
  else if (step.kind === "like")
    text = has
      ? `${o.topPct != null ? `${o.topPct}% · ` : ""}${short(o.legend[rank].label)}`
      : `No ${name} risk`;
  else
    text = !has
      ? `No ${name} risk`
      : rank > 0
        ? short(o.legend[rank].label)
        : "Area only";
  return {
    step,
    valid: o.valid ?? "",
    top: text,
    topColor,
    rank,
    has,
    score: has ? (step.kind === "like" ? (o.topPct ?? rank) : rank) : -1,
    polys,
    ladder: o.legend
      .map((l, i) => ({ ...l, rank: i }))
      .filter((l) => (cat ? l.rank > 0 : true)),
    states,
  };
}

/** The small label under a swatch of the ladder. */
const rungLabel = (b: Built, l: Rung) =>
  b.step.kind === "int"
    ? l.rank === 0
      ? "AREA"
      : String(l.rank)
    : String(b.step.kind === "like" ? l.rank + 1 : l.rank);

export default function ThreeDayRisk() {
  const ctx = useScene();
  const colors = useColors();
  const view = asView(ctx.opt.view);
  const hazard = view === "all" ? null : HAZARD_NAME[view];
  const steps = useMemo(() => stepsFor(view), [view]);
  const { land, failed: noLand } = useLand();
  // A hook count cannot change, so five feeds are always read; the overview needs three.
  const f0 = useFeed<Outlook>(steps[0].url, 900_000);
  const f1 = useFeed<Outlook>(steps[1].url, 900_000);
  const f2 = useFeed<Outlook>(steps[2].url, 900_000);
  const f3 = useFeed<Outlook>(steps[3]?.url ?? null, 900_000);
  const f4 = useFeed<Outlook>(steps[4]?.url ?? null, 900_000);
  const feeds = [f0, f1, f2, f3, f4].slice(0, steps.length);
  const built = useMemo<Built[] | null>(() => {
    const data = [f0.data, f1.data, f2.data, f3.data, f4.data].slice(
      0,
      steps.length,
    );
    if (!land || data.some((d) => !d)) return null;
    return data.map((o, i) => build(o as Outlook, steps[i], land, hazard));
  }, [land, steps, hazard, f0.data, f1.data, f2.data, f3.data, f4.data]);
  const bad = feeds.some((f) => f.failed) || noLand;
  useDone(!!built || bad);

  useEffect(() => {
    if (!built) return;
    ctx.title({
      kick: "Storm Prediction Center",
      title: hazard ? `Three Day|${hazard} Risk` : "Three Day|Severe Risk",
      sub: hazard
        ? `${hazard} likelihood and intensity for today and tomorrow, then the day 3 combined risk`
        : "Categorical outlook for today, tomorrow and day 3",
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [built, hazard]);

  if (!land || !built)
    return bad ? (
      <Empty
        title="The outlook is unavailable"
        text="The Storm Prediction Center's outlook could not be read just now."
      />
    ) : null;

  const accent = tvc(colors, "tv:vid:edge");
  const panel = tvc(colors, "tv:vid:panel");
  const total = tvc(colors, "tv:vid:total");
  const lastStep = steps[steps.length - 1];
  const length = lastStep.at + lastStep.len;
  const worst = built.reduce(
    (a, b) =>
      (b.step.kind === "cat" || b.step.kind === "like") && b.score > a.score
        ? b
        : a,
    built[0],
  );
  const dayAt = [0, 1, 2].map((d) => steps.find((s) => s.day === d)?.at ?? 0);
  const dayLen = [0, 1, 2].map((d) =>
    steps.filter((s) => s.day === d).reduce((n, s) => n + s.len, 0),
  );
  const KIND_WORD = { like: "LIKELIHOOD", int: "INTENSITY" } as const;

  const draw = (h: HudCtx) => {
    const { g, u, sec } = h;
    stage(h, accent);
    const { map, side } = splitStage(h, 1.6);
    const f = fitFrame(map, land.box);
    const idx = steps.reduce((n, s, i) => (sec - INTRO >= s.at ? i : n), 0);
    const cur = built[idx];
    const local = sec - INTRO - cur.step.at;
    const prev = idx > 0 ? built[idx - 1] : null;
    const cat = (b: Built) => b.step.kind === "cat" || b.step.kind === "comb";
    // The new map takes over from the one before it over about a second.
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
          const faint = cat(b)
            ? p.rank === 0
            : b.step.kind === "int" && p.rank === 0;
          g.globalAlpha = a * intro * (faint ? 0.55 : 0.86);
          g.fillStyle = p.c;
          g.fill(p.path);
          g.lineWidth = (1.6 * u) / f.k;
          g.strokeStyle = alpha("#ffffff", faint ? 0.18 : 0.55);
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
      const on = i === cur.step.day;
      rr(g, x, railY, w3, 8 * u, 4 * u);
      g.fillStyle = alpha(h.ink, 0.16);
      g.fill();
      const fill =
        i < cur.step.day
          ? 1
          : on
            ? span(sec - INTRO - dayAt[i], 0, dayLen[i])
            : 0;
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
    title(h, DAYS[cur.step.day], px, ty, {
      size: h.portrait ? 120 : 108,
      glow: accent,
    });
    const word =
      hazard && (cur.step.kind === "like" || cur.step.kind === "int")
        ? `${hazard.toUpperCase()} ${KIND_WORD[cur.step.kind]}`
        : "";
    tag(
      h,
      [word, cur.valid.toUpperCase()].filter(Boolean).join(" · "),
      px,
      ty + 40 * u,
      { size: 15, a: 0.66 },
    );
    // The highest level in play.
    const by = ty + 78 * u;
    const bh = 96 * u;
    plate(h, px, by, pw, bh, {
      panel,
      edge: cur.has ? cur.topColor : alpha(h.ink, 0.3),
      a: 0.92,
      glow: cur.has && cur.rank >= 2,
      r: 24,
    });
    tag(
      h,
      word ? `HIGHEST ${word}` : "HIGHEST RISK",
      px + 28 * u,
      by + 36 * u,
      { size: 14, a: 0.7 },
    );
    g.textAlign = "left";
    g.textBaseline = "alphabetic";
    let vs = 46 * u;
    g.font = `800 ${vs}px ${h.font.display}`;
    const vw = g.measureText(cur.top.toUpperCase()).width;
    if (vw > pw - 56 * u) {
      vs *= (pw - 56 * u) / vw;
      g.font = `800 ${vs}px ${h.font.display}`;
    }
    g.fillStyle = cur.has ? cur.topColor : alpha(h.ink, 0.7);
    g.shadowColor = cur.topColor;
    g.shadowBlur = cur.has ? 16 * u : 0;
    g.fillText(cur.top.toUpperCase(), px + 28 * u, by + 80 * u);
    g.shadowBlur = 0;
    // The ladder of levels, with a marker for each day that has begun (overview only).
    const ly = by + bh + 70 * u;
    const lh = 44 * u;
    const n = cur.ladder.length;
    const sw = (pw - (n - 1) * 6 * u) / n;
    cur.ladder.forEach((l, i) => {
      const a = into(local, 0.3 + i * 0.07, 0.5);
      const x = px + i * (sw + 6 * u);
      const hot = cur.has && l.rank === cur.rank;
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
      tag(h, rungLabel(cur, l), x + sw / 2, ly + lh + 30 * u, {
        size: 16,
        align: "center",
        color: hot ? h.ink : alpha(h.ink, 0.5),
      });
    });
    if (view === "all")
      built.forEach((d, i) => {
        if (i > idx || !d.has) return;
        const born = into(sec, INTRO + d.step.at + 0.6, 0.5);
        const x = px + (d.rank - 1) * (sw + 6 * u) + sw / 2;
        const y = ly - 22 * u;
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
      ly2 += 76 * u;
    }
    // SPC gives Day 3 no hazard split: say why this map is the combined one.
    if (hazard && cur.step.kind === "comb" && ly2 < side.y + side.h - 20 * u) {
      g.globalAlpha = intro * into(local, 0.8, 0.6);
      tag(h, "SPC ISSUES DAY 3 AS ONE COMBINED RISK", px, ly2 + 14 * u, {
        size: 13,
        a: 0.62,
      });
    }
    g.restore();

    // The last beat: the biggest threat.
    const fin = into(sec, INTRO + length - 0.2, 0.6);
    if (fin > 0 && worst.has) {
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
      const text = hazard
        ? `TOP ${hazard.toUpperCase()} RISK: ${DAYS[worst.step.day]} · ${worst.top.toUpperCase()}`
        : `BIGGEST THREAT: ${DAYS[worst.step.day]} · ${worst.top.toUpperCase()}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      let fs = 34 * u;
      g.font = `800 ${fs}px ${h.font.display}`;
      const tw = g.measureText(text).width;
      if (tw > w2 - 56 * u) {
        fs *= (w2 - 56 * u) / tw;
        g.font = `800 ${fs}px ${h.font.display}`;
      }
      g.fillStyle = total;
      g.fillText(text, x + w2 / 2, y + 44 * u);
      g.restore();
    }
  };

  return <Hud draw={draw} />;
}
