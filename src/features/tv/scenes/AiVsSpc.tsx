"use client";

import { useEffect, useMemo, useState } from "react";
import { pick } from "@/lib/colors/pick";
import { SPC_PALETTES, kindFor } from "@/lib/colors/spc";
import { geoPath } from "@/lib/map/geo";
import {
  CAT_NAME,
  HAZARD_NAME,
  STEP_PCT,
  dayName,
  loadMl,
  scoreboard,
  stepOf,
  topOf,
  viewAreas,
  type MlData,
  type MlHazard,
  type MlView,
} from "@/lib/ml/outlook";
import { regionName } from "@/lib/tornado/alley";
import { asPace, mlBeats, mlViews } from "@/lib/tv/beats";
import { tvc } from "@/lib/tv/colors";
import { useColors, useScene } from "../core";
import { Empty, useDone } from "./PlaceKit";
import { Hud, alpha, rr, type HudCtx } from "./video/clip";
import {
  fitFrame,
  inFrame,
  span,
  stage,
  stageBox,
  useLand,
  type Box,
} from "./video/kit";
import { flash, glass, riseText, smooth, sparks, sweep } from "./video/wow";
import { inColors } from "@/lib/colors/cv";

type SpcLayer = {
  polys: { c: string; d: string }[];
  legend: { color: string }[];
};
type Side = {
  areas: { path: Path2D; color: string; level: number }[];
  top: number;
};

/** The SPC layers the clip shows, fetched once per day and map. */
function useSpc(day: number, views: readonly MlView[]) {
  const [got, setGot] = useState<Record<string, SpcLayer | "error">>({});
  const key = `${day}|${views.join()}`;
  useEffect(() => {
    let on = true;
    for (const v of views)
      fetch(
        inColors(`/api/spc/outlook?day=${day}&hazard=${day === 3 ? "cat" : v}`),
      )
        .then((r) =>
          r.ok ? (r.json() as Promise<SpcLayer>) : Promise.reject(),
        )
        .then((x) => on && setGot((g) => ({ ...g, [`${day}|${v}`]: x })))
        .catch(() => on && setGot((g) => ({ ...g, [`${day}|${v}`]: "error" })));
    return () => {
      on = false;
    };
    // `key` stands for day and views
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return got;
}

/** How much the two maps' risk areas overlap (shared area over either area), 0 to 100. */
function agreement(a: Side, b: Side, box: [number, number, number, number]) {
  if (typeof document === "undefined") return 0;
  const g = document.createElement("canvas").getContext("2d");
  if (!g) return 0;
  const lvl = (s: Side, x: number, y: number) => {
    let l = 0;
    for (const ar of s.areas)
      if (ar.level > l && g.isPointInPath(ar.path, x, y)) l = ar.level;
    return l;
  };
  let both = 0;
  let either = 0;
  const [x0, y0, x1, y1] = box;
  for (let y = y0; y < y1; y += 9)
    for (let x = x0; x < x1; x += 9) {
      const p = lvl(a, x, y) > 0;
      const q = lvl(b, x, y) > 0;
      if (p && q) both++;
      if (p || q) either++;
    }
  return either ? Math.round((100 * both) / either) : 100;
}

export default function AiVsSpc() {
  const ctx = useScene();
  const colors = useColors();
  const { land, failed } = useLand();
  const [data, setData] = useState<MlData | null | undefined>(undefined);
  const day = [1, 2, 3].includes(Number(ctx.opt.day)) ? Number(ctx.opt.day) : 1;
  const views = mlViews(ctx.opt.maps, day);
  const withScore = ctx.opt.score !== "off";
  const B = useMemo(
    () => mlBeats(asPace(ctx.opt.speed), views.length, withScore),
    [ctx.opt.speed, views.length, withScore],
  );
  const spc = useSpc(day, views);
  const spcReady = views.every((v) => spc[`${day}|${v}`]);

  useEffect(() => {
    let on = true;
    loadMl().then((x) => on && setData(x));
    return () => {
      on = false;
    };
  }, []);
  useDone((data !== undefined && (!data || spcReady) && !!land) || failed);

  const d = data?.o.days.find((x) => x.day === day) ?? null;

  useEffect(() => {
    ctx.title({
      kick: "Experimental · not official",
      title: "SSWX Probability|vs SPC",
      sub: d
        ? `Day ${day} · ${dayName(d.from)} · our machine learning outlook beside the Storm Prediction Center's outlook`
        : "Our machine learning severe outlook beside the Storm Prediction Center's",
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d?.from, day]);

  /** Both sides of every map, as paths in the Albers picture's units. */
  const maps = useMemo(() => {
    if (!data || !d) return null;
    return views.map((v) => {
      const kind = kindFor(v, false);
      const pal = SPC_PALETTES[kind].map((l, i) =>
        pick(colors, `spc:${kind}:${i}`, l.color),
      );
      const ours: Side = {
        areas: viewAreas(data.o, d, v).map((a) => ({
          path: new Path2D(geoPath(a.geometry, 1.2, 4)),
          color:
            pal[v === "cat" ? a.level : a.level - 1] ?? pal[pal.length - 1],
          level: a.level,
        })),
        top: v === "cat" ? topOf(d, v) : stepOf(v, topOf(d, v)),
      };
      const s = spc[`${day}|${v}`];
      const sk = day === 3 ? "cat" : v;
      const theirs: Side = { areas: [], top: 0 };
      if (s && s !== "error") {
        const legend = s.legend.map((x) => x.color.toLowerCase());
        for (const p of s.polys) {
          const i = legend.indexOf(p.c.toLowerCase());
          const level = sk === "cat" ? i : i + 1;
          if (level <= 0) continue;
          theirs.areas.push({ path: new Path2D(p.d), color: p.c, level });
          theirs.top = Math.max(theirs.top, level);
        }
      }
      return {
        v,
        pal,
        ours,
        theirs,
        failed: s === "error",
        agree: land ? agreement(ours, theirs, land.box) : 0,
      };
    });
  }, [data, d, views, colors, spc, day, land]);

  if ((!land && failed) || data === null || (data && !d))
    return (
      <Empty
        title="The SSWX Probability isn't built yet"
        text="It arrives with the morning data run after the model's first training, and every morning after that."
      />
    );

  const lead: MlHazard = d
    ? (["torn", "hail", "wind"] as MlHazard[]).sort(
        (a, b) => stepOf(b, topOf(d, b)) - stepOf(a, topOf(d, a)),
      )[0]
    : "torn";
  const board = data?.v ? scoreboard(data.v, 30) : [];
  const edge = tvc(colors, "tv:vid:edge");
  const AI = tvc(colors, "tv:vid:ai");
  const OFFICIAL = tvc(colors, "tv:vid:official");
  const panel = tvc(colors, "tv:vid:panel");

  const text = (
    h: HudCtx,
    s: string,
    x: number,
    y: number,
    o: {
      size: number;
      color: string;
      weight?: number;
      align?: CanvasTextAlign;
      face?: "display" | "mono" | "body";
      glow?: string;
      a?: number;
    },
  ) => {
    const { g, u } = h;
    g.save();
    g.globalAlpha = o.a ?? 1;
    g.font = `${o.weight ?? 800} ${o.size * u}px ${h.font[o.face ?? "display"]}`;
    g.textAlign = o.align ?? "left";
    g.textBaseline = "alphabetic";
    if (o.glow) {
      g.shadowColor = o.glow;
      g.shadowBlur = 18 * u;
    }
    g.fillStyle = o.color;
    g.fillText(s, x, y);
    g.restore();
  };

  /** One map: its land, its areas growing out from the middle, its name chip. */
  const drawMap = (
    h: HudCtx,
    box: Box,
    side: Side,
    name: string,
    tint: string,
    word: string,
    reveal: number,
    fade: number,
  ) => {
    if (!land) return;
    const { g, u } = h;
    glass(h, box.x, box.y, box.w, box.h, {
      edge: tint,
      a: 0.55 * fade,
      glow: 0.6 * fade,
      r: 26,
    });
    const pad = 18 * u;
    const f = fitFrame(
      {
        x: box.x + pad,
        y: box.y + 56 * u,
        w: box.w - 2 * pad,
        h: box.h - 56 * u - pad,
      },
      land.box,
    );
    g.save();
    g.globalAlpha = fade;
    inFrame(g, f, () => {
      g.fillStyle = "rgba(120,150,200,0.1)";
      g.fill(land.path);
      if (reveal > 0) {
        g.save();
        const [x0, y0, x1, y1] = land.box;
        const cx = (x0 + x1) / 2;
        const cy = (y0 + y1) / 2;
        g.beginPath();
        g.arc(
          cx,
          cy,
          Math.hypot(x1 - x0, y1 - y0) * 0.55 * smooth(reveal),
          0,
          Math.PI * 2,
        );
        g.clip();
        g.clip(land.path);
        for (const a of side.areas) {
          g.fillStyle = alpha(a.color, 0.7);
          g.fill(a.path);
          g.lineWidth = (2 * u) / f.k;
          g.strokeStyle = a.color;
          g.shadowColor = a.color;
          g.shadowBlur = 10 * u;
          g.stroke(a.path);
          g.shadowBlur = 0;
        }
        g.restore();
      }
      g.lineJoin = "round";
      g.lineWidth = (1.2 * u) / f.k;
      g.strokeStyle = "rgba(190,215,255,0.32)";
      g.stroke(land.path);
    });
    // The name chip and the top risk.
    const cy = box.y + 36 * u;
    text(h, name, box.x + 24 * u, cy, {
      size: 26,
      color: tint,
      glow: alpha(tint, 0.6),
    });
    text(h, word, box.x + box.w - 24 * u, cy, {
      size: 22,
      color: "#e8eefc",
      align: "right",
      face: "mono",
      weight: 700,
      a: smooth(reveal),
    });
    g.restore();
  };

  const draw = (h: HudCtx) => {
    const { g, w, h: H, u, sec, portrait } = h;
    stage(h, AI);
    if (!land || !maps || !d) return;
    const s = stageBox(h, { top: portrait ? 0.15 : 0.24 });
    const aspect = (land.box[2] - land.box[0]) / (land.box[3] - land.box[1]);
    const gap = 26 * u;
    // Two maps: stacked on a tall picture, side by side on a wide one.
    let A: Box;
    let Bx: Box;
    if (portrait) {
      const mh = Math.min((s.w - 36 * u) / aspect + 74 * u, s.h * 0.34);
      A = { x: s.x, y: s.y, w: s.w, h: mh };
      Bx = { x: s.x, y: s.y + mh + gap, w: s.w, h: mh };
    } else {
      const mw = (s.w - gap) / 2;
      const mh = Math.min(mw / aspect + 74 * u, s.h * 0.66);
      A = { x: s.x, y: s.y, w: mw, h: mh };
      Bx = { x: s.x + mw + gap, y: s.y, w: mw, h: mh };
    }
    const below = {
      x: s.x,
      y: Bx.y + Bx.h + gap,
      w: s.w,
      h: s.y + s.h - (Bx.y + Bx.h + gap),
    };

    // Intro: the matchup.
    if (sec < B.views[0].at + 0.6) {
      const k = span(sec, 0.2, 1.4);
      const out = 1 - span(sec, B.intro.at + B.intro.len - 0.4, 0.8);
      g.save();
      g.globalAlpha = out;
      const cy = H * 0.46;
      riseText(h, "SSWX", w / 2 - 40 * u, cy, k, {
        size: portrait ? 120 : 110,
        color: AI,
        align: "right",
        glow: alpha(AI, 0.8),
      });
      riseText(h, "SPC", w / 2 + 40 * u, cy, span(sec, 0.6, 1.4), {
        size: portrait ? 120 : 110,
        color: OFFICIAL,
        align: "left",
        glow: alpha(OFFICIAL, 0.8),
      });
      text(h, "VS", w / 2, cy - 30 * u, {
        size: 44,
        color: "#ffffff",
        align: "center",
        a: span(sec, 1, 0.6),
        glow: "#ffffff",
      });
      text(
        h,
        `DAY ${day} · ${dayName(d.from).toUpperCase()}`,
        w / 2,
        cy + 80 * u,
        {
          size: 30,
          color: "#e8eefc",
          align: "center",
          face: "mono",
          a: span(sec, 1.3, 0.8),
        },
      );
      text(h, "EXPERIMENTAL · NOT AN OFFICIAL FORECAST", w / 2, cy + 130 * u, {
        size: 22,
        color: OFFICIAL,
        align: "center",
        face: "mono",
        a: span(sec, 1.6, 0.8),
      });
      g.restore();
      sparks(h, w / 2, cy - 40 * u, sec - 1, {
        seed: 7,
        color: "#ffffff",
        n: 26,
        reach: 220,
      });
    }

    // The maps, one view after another.
    const vi = B.views.findIndex((b) => sec < b.at + b.len);
    const inMaps = sec >= B.views[0].at && sec < B.drivers.at + 0.6;
    if (inMaps) {
      const idx = vi === -1 ? B.views.length - 1 : vi;
      const b = B.views[idx];
      const m = maps[idx];
      const fadeIn = span(sec, B.views[0].at, 0.6);
      const fadeOut = 1 - span(sec, B.drivers.at - 0.2, 0.6);
      const fade = fadeIn * fadeOut;
      const reveal = span(sec, b.at + 0.15, 1.3);
      const sk = day === 3 ? "cat" : m.v;
      const word = (side: Side, view: MlView) =>
        view === "cat"
          ? side.top
            ? `${CAT_NAME[side.top].toUpperCase()} RISK`
            : "NO SEVERE RISK"
          : side.top
            ? `${STEP_PCT[view as MlHazard][side.top - 1]}%+ ${HAZARD_NAME[view].toUpperCase()}`
            : `UNDER ${STEP_PCT[view as MlHazard][0]}%`;
      drawMap(h, A, m.ours, "SSWX", AI, word(m.ours, m.v), reveal, fade);
      drawMap(
        h,
        Bx,
        m.theirs,
        "SPC · OFFICIAL",
        OFFICIAL,
        m.failed ? "NOT ANSWERING" : word(m.theirs, sk),
        reveal,
        fade,
      );
      if (idx > 0) flash(h, b.at, "#ffffff", 0.4, 0.25);
      sweep(h, A.x, A.y, A.w, A.h, span(sec, b.at, 1.1), {
        color: AI,
        a: 0.25,
      });
      sweep(h, Bx.x, Bx.y, Bx.w, Bx.h, span(sec, b.at + 0.1, 1.1), {
        color: OFFICIAL,
        a: 0.25,
      });

      // Below the maps: which map, the agreement ring and the shared color key.
      const k = span(sec, b.at + 0.9, 0.9) * fade;
      g.save();
      g.globalAlpha = k;
      const title =
        m.v === "cat"
          ? "THE OVERALL RISK"
          : `${HAZARD_NAME[m.v].toUpperCase()} CHANCES`;
      const ty = below.y + (portrait ? 56 : 44) * u;
      text(h, title, below.x, ty, {
        size: portrait ? 40 : 34,
        color: "#ffffff",
      });
      // The key.
      const sw = (portrait ? 34 : 28) * u;
      const keys = m.v === "cat" ? m.pal.slice(1) : m.pal;
      keys.forEach((c, i) => {
        const x = below.x + i * (sw + 10 * u);
        rr(g, x, ty + 22 * u, sw, sw * 0.55, 5 * u);
        g.fillStyle = c;
        g.fill();
      });
      text(
        h,
        m.v === "cat"
          ? "MARGINAL → HIGH"
          : `${STEP_PCT[m.v as MlHazard][0]}% → ${STEP_PCT[m.v as MlHazard][4]}%+`,
        below.x + keys.length * (sw + 10 * u) + 8 * u,
        ty + 22 * u + sw * 0.45,
        { size: 18, color: "#aab6cc", face: "mono", weight: 600 },
      );
      // The agreement ring.
      const R = (portrait ? 80 : 66) * u;
      const cx = below.x + below.w - R - 10 * u;
      const cy = below.y + R + 10 * u;
      const pct = Math.round(m.agree * smooth(span(sec, b.at + 1, 1.4)));
      g.lineWidth = 12 * u;
      g.strokeStyle = "rgba(255,255,255,0.1)";
      g.beginPath();
      g.arc(cx, cy, R, 0, Math.PI * 2);
      g.stroke();
      const grad = g.createLinearGradient(cx - R, cy, cx + R, cy);
      grad.addColorStop(0, AI);
      grad.addColorStop(1, OFFICIAL);
      g.strokeStyle = grad;
      g.lineCap = "round";
      g.shadowColor = alpha(AI, 0.7);
      g.shadowBlur = 16 * u;
      g.beginPath();
      g.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * pct) / 100);
      g.stroke();
      g.shadowBlur = 0;
      text(h, `${pct}%`, cx, cy + 12 * u, {
        size: portrait ? 44 : 36,
        color: "#ffffff",
        align: "center",
        face: "mono",
      });
      text(h, "AGREE", cx, cy + R + 34 * u, {
        size: 18,
        color: "#aab6cc",
        align: "center",
        face: "mono",
        weight: 700,
      });
      g.restore();
    }

    // What drove it.
    if (sec >= B.drivers.at - 0.1 && sec < B.drivers.at + B.drivers.len + 0.4) {
      const k =
        span(sec, B.drivers.at, 0.6) *
        (1 - span(sec, B.drivers.at + B.drivers.len - 0.3, 0.6));
      const peak = d.peak[lead];
      const drv = d.drivers[lead] ?? [];
      const most = drv[0]?.[1] || 1;
      const cw = Math.min(s.w, 980 * u);
      const cx0 = s.x + (s.w - cw) / 2;
      const ch = Math.min(s.h * 0.86, (portrait ? 1040 : 640) * u);
      const cy0 = s.y + (s.h - ch) / 2;
      g.save();
      g.globalAlpha = k;
      glass(h, cx0, cy0, cw, ch, { edge: AI, glow: 0.8, r: 30 });
      riseText(
        h,
        "WHAT DROVE IT",
        cx0 + 40 * u,
        cy0 + 84 * u,
        span(sec, B.drivers.at + 0.1, 1),
        { size: 58, color: AI, glow: alpha(AI, 0.7) },
      );
      text(
        h,
        `THE ${HAZARD_NAME[lead].toUpperCase()} FORECAST · DAY ${day}`,
        cx0 + 40 * u,
        cy0 + 126 * u,
        { size: 22, color: "#aab6cc", face: "mono", weight: 700 },
      );
      const where =
        peak.lon < -104 ? "the West" : `the ${regionName(peak.lat, peak.lon)}`;
      text(
        h,
        peak.pct
          ? `Highest over ${where}: ${peak.pct}%`
          : "Nothing stands out today",
        cx0 + 40 * u,
        cy0 + 176 * u,
        { size: 30, color: "#ffffff", weight: 700, face: "body" },
      );
      const rowH = (portrait ? 78 : 58) * u;
      const top = cy0 + (portrait ? 240 : 214) * u;
      drv.slice(0, 6).forEach(([name, v], i) => {
        const y = top + i * rowH;
        const kk = smooth(span(sec, B.drivers.at + 0.6 + i * 0.25, 1));
        text(h, name, cx0 + 40 * u, y + 26 * u, {
          size: 26,
          color: "#e8eefc",
          weight: 700,
          face: "body",
          a: kk,
        });
        const bx = cx0 + (portrait ? 40 : 330) * u;
        const by = y + (portrait ? 40 : 8) * u;
        const bw = cw - (portrait ? 180 : 470) * u;
        rr(g, bx, by, bw, 22 * u, 11 * u);
        g.fillStyle = "rgba(255,255,255,0.08)";
        g.fill();
        const grad = g.createLinearGradient(bx, 0, bx + bw, 0);
        grad.addColorStop(0, AI);
        grad.addColorStop(1, "#38bdf8");
        rr(g, bx, by, Math.max(22 * u, bw * (v / most) * kk), 22 * u, 11 * u);
        g.fillStyle = grad;
        g.shadowColor = alpha(AI, 0.7);
        g.shadowBlur = 14 * u;
        g.fill();
        g.shadowBlur = 0;
        text(h, `${Math.round(v * kk)}%`, cx0 + cw - 40 * u, by + 19 * u, {
          size: 24,
          color: "#ffffff",
          align: "right",
          face: "mono",
          a: kk,
        });
      });
      // The numbers where it is highest.
      const stats: [string, string][] = [
        [`${peak.mlcape.toLocaleString()}`, "J/KG FUEL"],
        [`${peak.shear}`, "KT SHEAR"],
        [`${peak.srh3}`, "SPIN M²/S²"],
        [`${peak.pwat}"`, "MOISTURE"],
      ];
      const sy = cy0 + ch - (portrait ? 110 : 84) * u;
      stats.forEach(([n, l], i) => {
        const x = cx0 + 40 * u + (i * (cw - 80 * u)) / 4;
        const kk = span(sec, B.drivers.at + 2 + i * 0.2, 0.7);
        text(h, n, x, sy, {
          size: portrait ? 44 : 36,
          color: "#ffffff",
          face: "mono",
          a: kk,
        });
        text(h, l, x, sy + 32 * u, {
          size: 16,
          color: "#aab6cc",
          face: "mono",
          weight: 700,
          a: kk,
        });
      });
      g.restore();
    }

    // The scoreboard.
    if (
      B.score &&
      sec >= B.score.at - 0.1 &&
      sec < B.score.at + B.score.len + 0.4
    ) {
      const sb = B.score;
      const k =
        span(sec, sb.at, 0.6) * (1 - span(sec, sb.at + sb.len - 0.3, 0.6));
      const cw = Math.min(s.w, 980 * u);
      const cx0 = s.x + (s.w - cw) / 2;
      const ch = Math.min(s.h * 0.8, (portrait ? 900 : 600) * u);
      const cy0 = s.y + (s.h - ch) / 2;
      g.save();
      g.globalAlpha = k;
      glass(h, cx0, cy0, cw, ch, { edge: OFFICIAL, glow: 0.8, r: 30 });
      riseText(
        h,
        "THE SCOREBOARD",
        cx0 + 40 * u,
        cy0 + 84 * u,
        span(sec, sb.at + 0.1, 1),
        { size: 58, color: OFFICIAL, glow: alpha(OFFICIAL, 0.7) },
      );
      text(
        h,
        "DAY 1 VS STORM REPORTS · LAST 30 DAYS",
        cx0 + 40 * u,
        cy0 + 126 * u,
        { size: 22, color: "#aab6cc", face: "mono", weight: 700 },
      );
      if (!board.some((x) => x.n)) {
        text(
          h,
          "Scoring starts tomorrow morning.",
          cx0 + 40 * u,
          cy0 + 220 * u,
          { size: 34, color: "#ffffff", face: "body", weight: 700 },
        );
        text(
          h,
          "Each day 1 is checked against the reports,",
          cx0 + 40 * u,
          cy0 + 270 * u,
          { size: 26, color: "#aab6cc", face: "body", weight: 500 },
        );
        text(
          h,
          "right next to SPC's morning outlook.",
          cx0 + 40 * u,
          cy0 + 306 * u,
          { size: 26, color: "#aab6cc", face: "body", weight: 500 },
        );
      } else {
        const rowH = (ch - 200 * u) / 3;
        board.forEach((b, i) => {
          const y = cy0 + 170 * u + i * rowH;
          const kk = smooth(span(sec, sb.at + 0.6 + i * 0.35, 1));
          text(h, HAZARD_NAME[b.hz].toUpperCase(), cx0 + 40 * u, y + 30 * u, {
            size: 30,
            color: "#ffffff",
            a: kk,
          });
          const share = b.n ? b.wins / b.n : 0;
          const bx = cx0 + 40 * u;
          const by = y + 52 * u;
          const bw = cw - 80 * u;
          rr(g, bx, by, bw, 26 * u, 13 * u);
          g.fillStyle = alpha(OFFICIAL, 0.35);
          g.fill();
          rr(g, bx, by, Math.max(26 * u, bw * share * kk), 26 * u, 13 * u);
          g.fillStyle = AI;
          g.shadowColor = alpha(AI, 0.7);
          g.shadowBlur = 14 * u;
          g.fill();
          g.shadowBlur = 0;
          text(h, `SSWX CLOSER ${b.wins} OF ${b.n} DAYS`, bx, by + 60 * u, {
            size: 20,
            color: AI,
            face: "mono",
            weight: 700,
            a: kk,
          });
          text(
            h,
            `ERROR ${b.sswx?.toFixed(2)} VS ${b.spc?.toFixed(2)}`,
            bx + bw,
            by + 60 * u,
            {
              size: 20,
              color: "#aab6cc",
              face: "mono",
              weight: 700,
              align: "right",
              a: kk,
            },
          );
        });
      }
      g.restore();
    }

    // The end card.
    if (sec >= B.end.at) {
      const k = span(sec, B.end.at, 0.7);
      g.save();
      g.globalAlpha = k;
      g.fillStyle = alpha(panel, 0.5);
      g.fillRect(0, 0, w, H);
      riseText(h, "SSWX PROBABILITY", w / 2, H * 0.45, k, {
        size: portrait ? 84 : 78,
        color: AI,
        align: "center",
        glow: alpha(AI, 0.8),
      });
      text(
        h,
        "EXPERIMENTAL · NOT OFFICIAL · ALWAYS FOLLOW SPC AND YOUR NWS OFFICE",
        w / 2,
        H * 0.45 + 60 * u,
        {
          size: portrait ? 18 : 20,
          color: OFFICIAL,
          align: "center",
          face: "mono",
          a: span(sec, B.end.at + 0.4, 0.6),
        },
      );
      text(h, "WEATHER.SSWX.SPACE/SPC-PROBABILITY", w / 2, H * 0.45 + 110 * u, {
        size: 26,
        color: edge,
        align: "center",
        face: "mono",
        a: span(sec, B.end.at + 0.6, 0.6),
      });
      g.restore();
    }
    // A small marker so a still frame always says what this is.
    if (sec > B.intro.at + B.intro.len && sec < B.end.at) {
      const [mx, my] = [w - (portrait ? 40 : 90) * u, H - 28 * u];
      text(h, "EXPERIMENTAL · NOT OFFICIAL", mx, my, {
        size: 16,
        color: alpha(OFFICIAL, 0.8),
        align: "right",
        face: "mono",
        weight: 700,
      });
    }
  };

  return <Hud draw={draw} />;
}
