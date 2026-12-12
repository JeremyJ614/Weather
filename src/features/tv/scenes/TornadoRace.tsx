"use client";

import { useEffect, useMemo } from "react";
import { tvc } from "@/lib/tv/colors";
import { STATE_NAMES } from "@/lib/geo/stateNames";
import { useColors, useScene } from "../core";
import { Empty, useDone } from "./PlaceKit";
import { Hud, alpha, rr, type HudCtx } from "./video/clip";
import {
  countUp,
  drawLand,
  fitFrame,
  into,
  plate,
  span,
  stage,
  stageBox,
  stat,
  tag,
  useLand,
  type Box,
} from "./video/kit";
import { drawTracks, planTracks } from "./video/tracks";
import {
  BUCKETS,
  MONTHS,
  labelOf,
  seasonClock,
  seasonYear,
  sourceKick,
  useSeason,
  valueAt,
} from "./video/season";

/**
 * Tornado Season Race (Jay's Social Corner, upgrade list Z2 01): a whole year of tornadoes
 * landing on the map in the order they happened, while the states race up a leaderboard,
 * each bar built from its tornadoes by strength. A daily count runs underneath and marks the
 * busiest day; the last seconds name the totals. A quiet stretch flies by and an outbreak
 * slows the picture down.
 */
export const TORNADO_RACE_CLIP = 18;
const INTRO = 0.9;
const RUN = 13.6;
const ROWS = 8;

type Lay = {
  map: Box;
  head: Box;
  bars: Box;
  line: Box;
  rowH: number;
};

function layout(h: HudCtx, aspect: number): Lay {
  const s = stageBox(h);
  const { u } = h;
  const gap = 26 * u;
  if (h.portrait) {
    const mh = Math.min(s.w / aspect, s.h * 0.36);
    const mw = mh * aspect;
    const map = { x: s.x + (s.w - mw) / 2, y: s.y, w: mw, h: mh };
    const head = { x: s.x, y: map.y + mh + gap, w: s.w, h: 132 * u };
    const lineH = 168 * u;
    const line = { x: s.x, y: s.y + s.h - lineH, w: s.w, h: lineH - 34 * u };
    const top = head.y + head.h + 20 * u + 30 * u;
    const bars = {
      x: s.x,
      y: top,
      w: s.w,
      h: Math.max(100 * u, line.y - 34 * u - gap - top),
    };
    return { map, head, bars, line, rowH: Math.min(72 * u, bars.h / ROWS) };
  }
  const mw = Math.min(s.w * 0.52, s.h * aspect);
  const mh = mw / aspect;
  const map = { x: s.x, y: s.y + (s.h - mh) / 2, w: mw, h: mh };
  const x0 = map.x + mw + 54 * u;
  const sw = s.x + s.w - x0;
  const head = { x: x0, y: s.y, w: sw, h: 120 * u };
  const lineH = 128 * u;
  const line = { x: x0, y: s.y + s.h - lineH, w: sw, h: lineH - 30 * u };
  const top = head.y + head.h + 14 * u + 30 * u;
  const bars = {
    x: x0,
    y: top,
    w: sw,
    h: Math.max(100 * u, line.y - 30 * u - gap - top),
  };
  return { map, head, bars, line, rowH: Math.min(54 * u, bars.h / ROWS) };
}

export default function TornadoRace() {
  const ctx = useScene();
  const colors = useColors();
  const year = useMemo(
    () => seasonYear(String(ctx.opt.year ?? "auto")),
    [ctx.opt.year],
  );
  const { land, failed: noLand } = useLand();
  const { season, failed } = useSeason(year);
  const clock = useMemo(() => (season ? seasonClock(season) : null), [season]);
  const ready = !!land && !!season;
  useDone(ready || failed || noLand);

  // Where each track is born in the clip.
  const plan = useMemo(
    () =>
      season && land && clock
        ? planTracks(season, land, clock, INTRO, RUN)
        : null,
    [season, land, clock],
  );

  useEffect(() => {
    if (!season) return;
    ctx.title({
      kick: sourceKick(season, "Tornado season"),
      title: `${year} Tornado|Season Race`,
      sub: `${season.total.toLocaleString("en-US")} tornadoes · the states race for the lead`,
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [season, year]);

  if (!land || !season || !clock || !plan)
    return failed || noLand ? (
      <Empty
        title="Tornado history is unavailable"
        text="The tornado record could not be read just now."
      />
    ) : null;
  if (season.total === 0)
    return (
      <Empty title="A quiet season" text="No tornadoes are on record for it." />
    );

  const accent = tvc(colors, "tv:vid:edge");
  const panel = tvc(colors, "tv:vid:panel");
  const total = tvc(colors, "tv:vid:total");
  const bc = (b: number) => tvc(colors, `tv:vs:ef${b}`);
  const aspect = (land.box[2] - land.box[0]) / (land.box[3] - land.box[1]);
  const WORD = ["EF0", "EF1", "EF2", "EF3", "EF4+"];
  const peak = Math.max(1, season.busiest.n);
  const lead = season.states[0];

  const draw = (h: HudCtx) => {
    const { g, u, sec } = h;
    const L = layout(h, aspect);
    const f = fitFrame(L.map, land.box);
    const k = span(sec, INTRO, RUN);
    const hd = clock.dayAt(k);
    const day = Math.min(season.last, Math.floor(hd));
    const intro = into(sec, 0, INTRO);
    const fin = into(sec, INTRO + RUN + 0.2, 0.8);

    stage(h, accent);
    g.save();
    g.globalAlpha = intro;
    drawLand(h, f, land, {
      fill: "rgba(120,150,200,0.08)",
      line: "rgba(190,215,255,0.3)",
      glow: alpha(accent, 0.14),
    });
    g.restore();

    // The tornado tracks so far: strongest on top; a new one flashes white, the strong ones ring.
    g.save();
    g.globalAlpha = intro;
    drawTracks(h, f, plan, { day: hd, color: bc, flash: true });
    g.restore();

    // The date and the running total.
    {
      const x = L.head.x;
      const y = L.head.y;
      g.save();
      g.globalAlpha = intro;
      plate(h, x, y, L.head.w, L.head.h, {
        panel,
        edge: accent,
        a: 0.84,
        r: 22,
      });
      g.textBaseline = "alphabetic";
      g.textAlign = "left";
      g.font = `800 ${(h.portrait ? 76 : 66) * u}px ${h.font.display}`;
      g.fillStyle = accent;
      g.shadowColor = accent;
      g.shadowBlur = 16 * u;
      g.fillText(labelOf(year, day), x + 26 * u, y + L.head.h * 0.62);
      g.shadowBlur = 0;
      // Twelve months under it, the current one lit.
      const mx = x + 26 * u;
      const mw = Math.min(L.head.w * 0.5, 420 * u);
      const mo = Math.min(
        11,
        new Date(Date.UTC(year, 0, 1 + day)).getUTCMonth(),
      );
      g.font = `700 ${12 * u}px ${h.font.mono}`;
      g.textAlign = "center";
      for (let i = 0; i < 12; i++) {
        g.fillStyle = i === mo ? accent : alpha(h.ink, 0.36);
        g.fillText(
          MONTHS[i][0],
          mx + ((i + 0.5) * mw) / 12,
          y + L.head.h - 14 * u,
        );
      }
      const num = valueAt(season.cumAll, hd);
      g.textAlign = "right";
      g.font = `800 ${(h.portrait ? 76 : 66) * u}px ${h.font.display}`;
      g.fillStyle = h.ink;
      g.fillText(
        Math.round(num).toLocaleString("en-US"),
        x + L.head.w - 26 * u,
        y + L.head.h * 0.62,
      );
      g.font = `700 ${13 * u}px ${h.font.mono}`;
      g.letterSpacing = `${2.4 * u}px`;
      g.fillStyle = alpha(h.ink, 0.62);
      g.fillText(
        "TORNADOES SO FAR",
        x + L.head.w - 26 * u,
        y + L.head.h - 16 * u,
      );
      g.letterSpacing = "0px";
      g.restore();
    }

    // The race: every state ranked by a smooth rank, so bars glide past each other.
    {
      const vs = season.states.map((s) => valueAt(s.all, hd));
      const axis = Math.max(8, Math.max(...vs) * 1.06);
      const x0 = L.bars.x;
      const labelW = 74 * u;
      const valW = 74 * u;
      const bx = x0 + labelW;
      const bw = L.bars.w - labelW - valW;
      g.save();
      g.globalAlpha = intro;
      // The strength key above the bars.
      let kx = x0;
      const ky = L.bars.y - 14 * u;
      for (let b = 0; b < BUCKETS; b++) {
        g.beginPath();
        g.arc(kx + 7 * u, ky - 5 * u, 6 * u, 0, Math.PI * 2);
        g.fillStyle = bc(b);
        g.fill();
        tag(h, WORD[b], kx + 20 * u, ky, { size: 13, a: 0.72 });
        kx += (h.portrait ? 126 : 108) * u;
      }
      tag(h, "STATE LEADERBOARD", x0 + L.bars.w, ky, {
        size: 13,
        align: "right",
        a: 0.5,
      });
      const order = season.states.map((s, i) => {
        let r = 0;
        for (let j = 0; j < vs.length; j++)
          if (j !== i) r += 1 / (1 + Math.exp(-(vs[j] - vs[i]) / 0.45));
        return { s, v: vs[i], r };
      });
      for (const { s, v, r } of order) {
        const vis = Math.min(1, v) * Math.min(1, Math.max(0, ROWS - r));
        if (vis <= 0.01) continue;
        const y = L.bars.y + r * L.rowH;
        const bh = L.rowH * 0.66;
        const by = y + (L.rowH - bh) / 2;
        const full = (bw * v) / axis;
        g.save();
        g.globalAlpha = intro * vis;
        // The rail, then the bar built from its tornadoes by strength.
        rr(g, bx, by, bw, bh, bh / 2);
        g.fillStyle = alpha(h.ink, 0.07);
        g.fill();
        const top = r < 0.45;
        g.save();
        rr(g, bx, by, Math.max(bh, full), bh, bh / 2);
        if (top) {
          g.shadowColor = accent;
          g.shadowBlur = 22 * u * (0.6 + 0.4 * fin);
        }
        g.clip();
        let sx = bx;
        const seg = (n: number) => (full * n) / Math.max(v, 0.0001);
        for (let b = 0; b < BUCKETS; b++) {
          const n = valueAt(s.by[b], hd);
          if (n <= 0) continue;
          const w = Math.max(0, seg(n));
          g.fillStyle = bc(b);
          g.fillRect(sx, by, w + 0.6, bh);
          sx += w;
        }
        // A soft light along the top of the bar.
        const sh = g.createLinearGradient(0, by, 0, by + bh);
        sh.addColorStop(0, "rgba(255,255,255,0.28)");
        sh.addColorStop(0.5, "rgba(255,255,255,0)");
        sh.addColorStop(1, "rgba(0,0,0,0.22)");
        g.fillStyle = sh;
        g.fillRect(bx, by, Math.max(bh, full), bh);
        g.restore();
        g.textBaseline = "middle";
        g.textAlign = "left";
        g.font = `800 ${Math.min(34, (L.rowH / u) * 0.52) * u}px ${h.font.display}`;
        g.fillStyle = top ? total : h.ink;
        g.fillText(s.st, x0 + 6 * u, y + L.rowH / 2 + 1 * u);
        g.textAlign = "left";
        g.fillText(
          String(Math.round(v)),
          bx + Math.max(bh, full) + 14 * u,
          y + L.rowH / 2 + 1 * u,
        );
        g.restore();
      }
      g.restore();
    }

    // The daily count, filling as the year runs; the busiest day gets its call-out.
    {
      const lb = L.line;
      const days = season.days;
      const bw = lb.w / days;
      const fade = 1 - 0.94 * fin;
      g.save();
      g.globalAlpha = intro * fade;
      for (let d = 0; d < days; d++) {
        const n = season.daily[d];
        if (n <= 0) continue;
        const hgt = Math.max(2.5 * u, (n / peak) * lb.h);
        const on = d <= hd;
        g.fillStyle = on
          ? alpha(d === day ? "#ffffff" : accent, d === day ? 1 : 0.85)
          : alpha(h.ink, 0.14);
        g.fillRect(
          lb.x + d * bw + bw * 0.12,
          lb.y + lb.h - hgt,
          Math.max(1.2 * u, bw * 0.76),
          hgt,
        );
      }
      g.fillStyle = alpha(h.ink, 0.28);
      g.fillRect(lb.x, lb.y + lb.h, lb.w, 2 * u);
      // Month marks.
      g.font = `700 ${12 * u}px ${h.font.mono}`;
      g.textAlign = "center";
      g.textBaseline = "alphabetic";
      for (let m = 0; m < 12; m++) {
        const d0 = (Date.UTC(year, m, 1) - Date.UTC(year, 0, 1)) / 86_400_000;
        const d1 =
          (Date.UTC(year, m + 1, 1) - Date.UTC(year, 0, 1)) / 86_400_000;
        g.fillStyle = alpha(h.ink, 0.5);
        g.fillText(
          MONTHS[m],
          lb.x + ((d0 + d1) / 2) * bw,
          lb.y + lb.h + 24 * u,
        );
      }
      g.restore();
      tag(h, "TORNADOES EACH DAY", lb.x + lb.w, lb.y - 10 * u, {
        size: 13,
        align: "right",
        a: 0.55 * intro * fade,
      });
      // The peak day's call-out appears as the year runs past it.
      const pk = season.busiest;
      const pa = into(sec, 0, 1) * span(hd - pk.day, 0, 0.8) * fade;
      if (pa > 0 && pk.n > 1) {
        const px = lb.x + (pk.day + 0.5) * bw;
        const py = lb.y + lb.h - (pk.n / peak) * lb.h;
        const txt = `${labelOf(year, pk.day)} · ${pk.n} TORNADOES`;
        g.save();
        g.globalAlpha = pa;
        g.font = `800 ${22 * u}px ${h.font.display}`;
        const tw = g.measureText(txt).width + 30 * u;
        const bxx = Math.min(lb.x + lb.w - tw, Math.max(lb.x, px - tw / 2));
        const byy = py - 52 * u;
        g.beginPath();
        g.moveTo(px, py - 4 * u);
        g.lineTo(px, byy + 36 * u);
        g.lineWidth = 2 * u;
        g.strokeStyle = alpha(total, 0.9);
        g.stroke();
        rr(g, bxx, byy, tw, 38 * u, 12 * u);
        g.fillStyle = alpha(panel, 0.94);
        g.fill();
        g.strokeStyle = alpha(total, 0.9);
        g.stroke();
        g.fillStyle = total;
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(txt, bxx + tw / 2, byy + 20 * u);
        g.restore();
      }
    }

    // The last seconds: how the year added up, laid over the daily count.
    if (fin > 0) {
      const lb = L.line;
      const rows: [string, string, string][] = [
        [String(season.strong), "EF3 OR STRONGER", bc(3)],
        season.deaths > 0
          ? [String(season.deaths), "LIVES LOST", bc(4)]
          : [
              String(Math.round(season.longest?.miles ?? 0)),
              "MILES, LONGEST TRACK",
              bc(2),
            ],
        [
          String(season.busiest.n),
          `BUSIEST DAY · ${labelOf(year, season.busiest.day)}`,
          total,
        ],
      ];
      const ph = h.portrait ? Math.min(lb.h + 34 * u, 230 * u) : lb.h + 30 * u;
      const py = lb.y + (lb.h + 30 * u - ph) / 2 + (1 - fin) * 24 * u;
      g.save();
      g.globalAlpha = fin;
      plate(h, lb.x, py, lb.w, ph, { panel, edge: total, a: 0.94, glow: true });
      rows.forEach(([v, label, c], i) => {
        const n = String(countUp(+v, sec, INTRO + RUN + 0.35, 0.9));
        if (h.portrait) {
          stat(
            h,
            lb.x + (lb.w / rows.length) * (i + 0.5),
            py + ph * 0.56,
            n,
            label,
            c,
            70,
          );
        } else {
          const cx = lb.x + (lb.w / rows.length) * (i + 0.5);
          stat(h, cx, py + ph * 0.58, n, label, c, 58);
        }
      });
      g.restore();
      // The winner's name, over the top bar's row.
      const lname = STATE_NAMES[lead.st] ?? lead.st;
      tag(
        h,
        `${lname.toUpperCase()} ${season.src === "spc" ? "LED THE YEAR" : "LEADS SO FAR"} WITH ${lead.total}`,
        L.bars.x + L.bars.w,
        L.bars.y + L.rowH * ROWS + 26 * u,
        {
          size: 14,
          align: "right",
          color: alpha(total, fin),
        },
      );
    }
  };

  return <Hud draw={draw} />;
}
