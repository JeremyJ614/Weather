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
  tag,
  useLand,
  type Box,
} from "./video/kit";
import {
  MONTHS,
  bucketOf,
  labelOf,
  seasonClock,
  seasonYear,
  sourceKick,
  useSeason,
  type Trk,
} from "./video/season";
import { drawTracks, planTracks } from "./video/tracks";

/**
 * Season Wrapped (Jay's Social Corner, upgrade list Z2 25): the year's tornadoes sweep onto the
 * map in two seconds, then five big numbers take the screen one at a time while the map lights
 * exactly what each one is about: the total, the busiest day, the strongest tornado, the
 * busiest state and the toll. A month by month count runs underneath, and the last seconds
 * lay all five side by side.
 */
export const SEASON_WRAPPED_CLIP = 22;
const SWEEP = 2.2;
const BEAT = 3.4;
const FIRST = 2.6;
const BEATS = 5;
const OUTRO = FIRST + BEAT * BEATS;

type Lay = { map: Box; card: Box; months: Box };

function layout(h: HudCtx, aspect: number): Lay {
  const s = stageBox(h);
  const { u } = h;
  if (h.portrait) {
    const mh = Math.min(s.w / aspect, s.h * 0.42);
    const mw = mh * aspect;
    const map = { x: s.x + (s.w - mw) / 2, y: s.y, w: mw, h: mh };
    const monthsH = 150 * u;
    const months = {
      x: s.x,
      y: s.y + s.h - monthsH,
      w: s.w,
      h: monthsH - 34 * u,
    };
    const top = map.y + mh + 30 * u;
    return {
      map,
      months,
      card: { x: s.x, y: top, w: s.w, h: months.y - 40 * u - top },
    };
  }
  const mw = Math.min(s.w * 0.5, s.h * aspect);
  const mh = mw / aspect;
  const map = { x: s.x, y: s.y + (s.h - mh) / 2, w: mw, h: mh };
  const x0 = map.x + mw + 56 * u;
  const sw = s.x + s.w - x0;
  const monthsH = 124 * u;
  const months = { x: x0, y: s.y + s.h - monthsH, w: sw, h: monthsH - 30 * u };
  return {
    map,
    months,
    card: { x: x0, y: s.y, w: sw, h: months.y - 24 * u - s.y },
  };
}

type Beat = {
  /** The big thing, as text, or a number that counts up to it. */
  value: string;
  n?: number;
  label: string;
  sub: string;
  color: string;
  /** What the map lights, and the month the bars light. */
  hot?: (t: Trk) => boolean;
  month?: number;
  /** A track to circle. */
  mark?: Trk;
};

export default function SeasonWrapped() {
  const ctx = useScene();
  const colors = useColors();
  const year = useMemo(
    () => seasonYear(String(ctx.opt.year ?? "auto")),
    [ctx.opt.year],
  );
  const slow = Math.max(0.5, Number(ctx.opt.speed ?? 1) || 1);
  const { land, failed: noLand } = useLand();
  const { season, failed } = useSeason(year);
  const clock = useMemo(() => (season ? seasonClock(season) : null), [season]);
  useDone((!!land && !!season) || failed || noLand);
  const plan = useMemo(
    () =>
      season && land && clock
        ? planTracks(season, land, clock, 0.3, SWEEP)
        : null,
    [season, land, clock],
  );

  useEffect(() => {
    if (!season) return;
    ctx.title({
      kick: sourceKick(season, "Season wrapped"),
      title: `${year} Tornado|Season Wrapped`,
      sub: `${season.total.toLocaleString("en-US")} tornadoes, five numbers`,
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
  const lead = season.states[0];
  const nice = (day: number) => {
    const t = labelOf(year, day);
    return t.charAt(0) + t.slice(1).toLowerCase();
  };
  const t0 = Date.UTC(year, 0, 1);
  const monthOf = (day: number) =>
    new Date(t0 + day * 86_400_000).getUTCMonth();
  const st = season.strongest;
  const first = season.tracks[0];
  const last = season.tracks[season.tracks.length - 1];
  const beats: Beat[] = [
    {
      value: season.total.toLocaleString("en-US"),
      n: season.total,
      label: "TORNADOES",
      sub: `${nice(first.day)} to ${nice(last.day)} · ${season.strong} were EF3 or stronger`,
      color: accent,
    },
    {
      value: String(season.busiest.n),
      n: season.busiest.n,
      label: `BUSIEST DAY · ${labelOf(year, season.busiest.day)}`,
      sub: "tornadoes in a single day",
      color: total,
      hot: (t) => t.day === season.busiest.day,
      month: monthOf(season.busiest.day),
    },
    {
      value: st ? `EF${st.lvl}` : "EF0",
      label: "STRONGEST TORNADO",
      sub: st
        ? `${STATE_NAMES[st.st] ?? st.st}, ${nice(st.day)} · ${st.miles.toFixed(1)} miles long${st.deaths ? ` · ${st.deaths} lives lost` : ""}`
        : "",
      color: st ? bc(bucketOf(st.lvl)) : accent,
      hot: (t) => t === st,
      mark: st ?? undefined,
      month: st ? monthOf(st.day) : undefined,
    },
    {
      value: String(lead.total),
      n: lead.total,
      label: `${(STATE_NAMES[lead.st] ?? lead.st).toUpperCase()} ${season.src === "spc" ? "LED" : "LEADS"} THE NATION${season.src === "spc" ? "" : " SO FAR"}`,
      sub: `${lead.total} tornadoes, ${Math.round((lead.total / season.total) * 100)} percent of the year`,
      color: accent,
      hot: (t) => t.st === lead.st,
    },
    season.deaths > 0
      ? {
          value: String(season.deaths),
          n: season.deaths,
          label: "LIVES LOST",
          sub: `${season.hurt.toLocaleString("en-US")} people hurt${season.deadliest ? ` · deadliest in ${STATE_NAMES[season.deadliest.st] ?? season.deadliest.st}` : ""}`,
          color: bc(3),
          hot: (t) => t.deaths > 0,
          mark: season.deadliest ?? undefined,
          month: season.deadliest ? monthOf(season.deadliest.day) : undefined,
        }
      : {
          value: String(Math.round(season.longest?.miles ?? 0)),
          n: Math.round(season.longest?.miles ?? 0),
          label: "MILES, LONGEST TRACK",
          sub: season.longest
            ? `${STATE_NAMES[season.longest.st] ?? season.longest.st}, ${nice(season.longest.day)}`
            : "",
          color: bc(2),
          hot: (t) => t === season.longest,
          mark: season.longest ?? undefined,
        },
  ];
  const peakMonth = Math.max(1, ...season.monthly);

  const draw = (h0: HudCtx) => {
    // The speed option stretches the whole clip (1.3 plays it 30 percent slower).
    const h: HudCtx = { ...h0, sec: h0.sec / slow };
    const { g, u, sec } = h;
    const L = layout(h, aspect);
    const f = fitFrame(L.map, land.box);
    const intro = into(sec, 0, 0.6);
    const sweep = clock.dayAt(span(sec, 0.3, SWEEP));
    const beatI = Math.min(
      BEATS - 1,
      Math.max(0, Math.floor((sec - FIRST) / BEAT)),
    );
    const inBeats = sec >= FIRST && sec < OUTRO;
    const b = beats[beatI];
    const bt = sec - FIRST - beatI * BEAT;
    // One beat's own fade in and out.
    const cardA = inBeats
      ? into(bt, 0, 0.45) * (1 - into(bt, BEAT - 0.35, 0.35))
      : 0;
    const outro = into(sec, OUTRO, 0.7);
    const day = sec < FIRST ? sweep : season.days;

    stage(h, b && inBeats ? b.color : accent);
    g.save();
    g.globalAlpha = intro;
    drawLand(h, f, land, {
      fill: "rgba(120,150,200,0.08)",
      line: "rgba(190,215,255,0.3)",
      glow: alpha(accent, 0.14),
    });
    g.restore();

    // The map: the whole season, with what this beat is about lit and the rest pulled back.
    g.save();
    g.globalAlpha = intro;
    const lit = inBeats && b.hot ? b.hot : undefined;
    drawTracks(h, f, plan, {
      day,
      color: bc,
      flash: sec < FIRST + 0.4,
      dim: lit ? (t) => !lit(t) : undefined,
      dimA: 0.1 + 0.12 * (1 - cardA),
      hot: lit,
    });
    g.restore();
    if (inBeats && b.mark) {
      const x = f.x + b.mark.x * f.k;
      const y = f.y + b.mark.y * f.k;
      for (let i = 0; i < 2; i++) {
        const a = (((bt * 0.9 + i * 0.5) % 1) + 1) % 1;
        g.beginPath();
        g.arc(x, y, (14 + a * 46) * u, 0, Math.PI * 2);
        g.lineWidth = 3 * u * (1 - a) + 0.6 * u;
        g.strokeStyle = alpha(b.color, (1 - a) * cardA);
        g.stroke();
      }
    }

    // The card: the beat's big number, its label and the line under it.
    {
      const c = L.card;
      const cx = h.portrait ? c.x + c.w / 2 : c.x;
      const align: CanvasTextAlign = h.portrait ? "center" : "left";
      // Progress dots.
      for (let i = 0; i < BEATS; i++) {
        const dx = h.portrait
          ? c.x + c.w / 2 + (i - (BEATS - 1) / 2) * 34 * u
          : c.x + 8 * u + i * 34 * u;
        g.beginPath();
        g.arc(
          dx,
          c.y + 12 * u,
          (i === beatI && inBeats ? 8 : 5.5) * u,
          0,
          Math.PI * 2,
        );
        g.fillStyle =
          sec >= FIRST + i * BEAT
            ? i === beatI && inBeats
              ? b.color
              : alpha(h.ink, 0.55)
            : alpha(h.ink, 0.18);
        g.fill();
      }
      if (sec < FIRST) {
        const a = into(sec, 0.2, 0.5) * (1 - into(sec, FIRST - 0.5, 0.4));
        g.save();
        g.globalAlpha = a;
        g.textAlign = align;
        g.textBaseline = "alphabetic";
        g.font = `800 ${(h.portrait ? 250 : 210) * u}px ${h.font.display}`;
        g.fillStyle = accent;
        g.shadowColor = accent;
        g.shadowBlur = 30 * u;
        g.fillText(String(year), cx, c.y + c.h * 0.62);
        g.shadowBlur = 0;
        tag(h, "THE TORNADO SEASON, WRAPPED", cx, c.y + c.h * 0.62 + 56 * u, {
          size: 17,
          align,
          a: 0.78,
        });
        g.restore();
      } else if (inBeats && cardA > 0) {
        const pop = 0.93 + 0.07 * into(bt, 0, 0.5);
        const size = (h.portrait ? 270 : 220) * u * pop;
        g.save();
        g.globalAlpha = cardA;
        g.textAlign = align;
        g.textBaseline = "alphabetic";
        g.font = `800 ${size}px ${h.font.display}`;
        g.fillStyle = b.color;
        g.shadowColor = b.color;
        g.shadowBlur = 34 * u;
        const num =
          b.n != null
            ? countUp(b.n, bt, 0.05, 1.1).toLocaleString("en-US")
            : b.value;
        const by = c.y + c.h * 0.58 + (1 - into(bt, 0, 0.45)) * 30 * u;
        g.fillText(num, cx, by);
        g.shadowBlur = 0;
        g.font = `700 ${(h.portrait ? 21 : 18) * u}px ${h.font.mono}`;
        g.letterSpacing = `${3 * u}px`;
        g.fillStyle = h.ink;
        g.fillText(b.label, cx, by + 52 * u);
        g.letterSpacing = "0px";
        g.font = `500 ${(h.portrait ? 29 : 25) * u}px ${h.font.body}`;
        g.fillStyle = alpha(h.ink, 0.74);
        wrap(
          g,
          b.sub,
          cx,
          by + 100 * u,
          c.w * (h.portrait ? 0.9 : 0.96),
          38 * u,
          align,
        );
        g.restore();
      }
    }

    // The five numbers side by side.
    if (outro > 0) {
      const c = L.card;
      g.save();
      g.globalAlpha = outro;
      const ph = Math.min(c.h, h.portrait ? 520 * u : 420 * u);
      const py = c.y + (c.h - ph) / 2 + (1 - outro) * 26 * u;
      plate(h, c.x, py, c.w, ph, { panel, edge: total, a: 0.95, glow: true });
      const cols = h.portrait ? 1 : 1;
      const rowH = (ph - 30 * u) / (BEATS * cols);
      beats.forEach((q, i) => {
        const y = py + 20 * u + i * rowH + rowH / 2;
        g.textBaseline = "middle";
        g.textAlign = "left";
        g.font = `800 ${Math.min(56, (rowH / u) * 0.78) * u}px ${h.font.display}`;
        g.fillStyle = q.color;
        g.shadowColor = q.color;
        g.shadowBlur = 14 * u;
        g.fillText(q.value, c.x + 28 * u, y);
        g.shadowBlur = 0;
        g.textAlign = "left";
        g.font = `700 ${Math.min(18, (rowH / u) * 0.3) * u}px ${h.font.mono}`;
        g.letterSpacing = `${2 * u}px`;
        g.fillStyle = alpha(h.ink, 0.86);
        g.fillText(q.label, c.x + (h.portrait ? 290 : 250) * u, y);
        g.letterSpacing = "0px";
      });
      g.restore();
    }

    // Tornadoes by month: lit month by month during the sweep, one month lit for some beats.
    {
      const m = L.months;
      const bw = m.w / 12;
      const lastM =
        sec < FIRST
          ? monthOf(Math.min(season.days - 1, Math.floor(sweep)))
          : 11;
      g.save();
      g.globalAlpha = intro * (1 - 0.92 * outro);
      for (let i = 0; i < 12; i++) {
        const hgt = Math.max(3 * u, (season.monthly[i] / peakMonth) * m.h);
        const on = i <= lastM;
        const dimmed = inBeats && b.month != null && i !== b.month;
        g.fillStyle = on
          ? alpha(
              dimmed ? h.ink : i === b.month && inBeats ? b.color : accent,
              dimmed ? 0.28 : 0.92,
            )
          : alpha(h.ink, 0.1);
        rr(g, m.x + i * bw + bw * 0.14, m.y + m.h - hgt, bw * 0.72, hgt, 5 * u);
        g.fill();
        g.font = `700 ${12 * u}px ${h.font.mono}`;
        g.textAlign = "center";
        g.textBaseline = "alphabetic";
        g.fillStyle = alpha(h.ink, 0.5);
        g.fillText(MONTHS[i], m.x + (i + 0.5) * bw, m.y + m.h + 24 * u);
      }
      tag(h, "TORNADOES EACH MONTH", m.x, m.y - 12 * u, { size: 13, a: 0.55 });
      g.restore();
    }
  };

  return <Hud draw={draw} />;
}

/** Text wrapped to a width, line by line. */
function wrap(
  g: CanvasRenderingContext2D,
  txt: string,
  x: number,
  y: number,
  maxW: number,
  lineH: number,
  align: CanvasTextAlign,
) {
  g.textAlign = align;
  const words = txt.split(" ");
  let line = "";
  let yy = y;
  for (const w of words) {
    const t = line ? `${line} ${w}` : w;
    if (g.measureText(t).width > maxW && line) {
      g.fillText(line, x, yy);
      line = w;
      yy += lineH;
    } else line = t;
  }
  if (line) g.fillText(line, x, yy);
}
