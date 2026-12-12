"use client";

import { useEffect, useMemo } from "react";
import type { WeatherBundle } from "@/lib/weather/types";
import { HIGH_STEPS, highColor } from "@/lib/map/highs";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useScene } from "../core";
import { Empty, useDone, usePlace } from "./PlaceKit";
import { Hud, alpha, localDate, rr, type HudCtx } from "./video/clip";
import { drawSky, skyOf, type Sky } from "./video/icons";
import { into, plate, span, stage, stageBox, tag } from "./video/kit";

/**
 * The Week Ahead in 20 Seconds (Jay's Social Corner, upgrade list Z2 19): seven day cards that
 * land one after another, each with a moving symbol for the day's weather, its high counting up,
 * its low and a bar of the chance of rain or snow. The last seconds light up the week's warmest,
 * coldest and wettest day. Any place; it reads the same forecast as the Week Ahead line.
 */
export const WEEK_AHEAD_CLIP = 20;
const INTRO = 0.9;
const STEP = 1.95;
const SHOWN = 0.75;
const DAYS = 7;

type Day = {
  date: string;
  ms: number;
  hi: number;
  lo: number;
  pop: number;
  short: string;
  sky: Sky;
  weekday: string;
  md: string;
};

function build(b: WeatherBundle): Day[] {
  const tz = b.place.timeZone;
  const by = new Map<string, { h: typeof b.hourly }>();
  for (const x of b.hourly) {
    const ms = Date.parse(x.start);
    if (!Number.isFinite(ms)) continue;
    const d = localDate(ms, tz);
    (by.get(d) ?? by.set(d, { h: [] }).get(d)!).h.push(x);
  }
  const wk = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    weekday: "short",
  });
  const md = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    month: "short",
    day: "numeric",
  });
  const hr = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour: "numeric",
    hourCycle: "h23",
  });
  return [...by.entries()]
    .map(([date, { h }]) => {
      const temps = h.map((x) => x.temp);
      const ms = Date.parse(h[0].start);
      // The picture is the weather around the middle of the afternoon (or the closest hour).
      const mid = h.reduce((a, x) => {
        const d1 = Math.abs(+hr.format(Date.parse(x.start)) - 15);
        const d0 = Math.abs(+hr.format(Date.parse(a.start)) - 15);
        return d1 < d0 ? x : a;
      }, h[0]);
      return {
        date,
        ms,
        hi: Math.max(...temps),
        lo: Math.min(...temps),
        pop: Math.max(0, ...h.map((x) => x.pop ?? 0)),
        short: mid.short,
        sky: skyOf(mid.short, true),
        weekday: wk.format(ms).toUpperCase(),
        md: md.format(ms).toUpperCase(),
        n: h.length,
      };
    })
    .filter((d) => (d as { n: number }).n >= 8)
    .slice(0, DAYS)
    .map((d) => ({ ...d }) as Day);
}

export default function WeekAhead() {
  const ctx = useScene();
  const colors = useColors();
  const pl = usePlace();
  const { data, failed } = useFeed<WeatherBundle>(
    `/api/weather?lat=${pl.lat}&lon=${pl.lon}&hours=168`,
    600_000,
  );
  const days = useMemo(() => (data?.hourly?.length ? build(data) : []), [data]);
  useDone(days.length >= 4 || failed || !!data);

  useEffect(() => {
    if (days.length < 4) return;
    ctx.title({
      kick: "Seven day forecast",
      title: "The Week|Ahead",
      sub: `${pl.label} · ${days[0].md} to ${days[days.length - 1].md}`,
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days, pl.label]);

  if (days.length < 4)
    return failed || data ? (
      <Empty
        title="The week ahead is unavailable"
        text="The forecast could not be read for this place just now."
      />
    ) : null;

  const ramp = HIGH_STEPS.map((_, i) => tvc(colors, `tv:highs:${i}`));
  const warm = (f: number) => highColor(f, ramp);
  const accent = tvc(colors, "tv:vid:edge");
  const panel = tvc(colors, "tv:vid:panel");
  const total = tvc(colors, "tv:vid:total");
  const inks = {
    accent: tvc(colors, "tv:astro:sun"),
    rain: tvc(colors, "tv:rec:rain"),
    snow: tvc(colors, "tv:rec:snow"),
    bolt: total,
  };
  const hot = days.reduce((a, d) => (d.hi > a.hi ? d : a));
  const cold = days.reduce((a, d) => (d.lo < a.lo ? d : a));
  const wet = days.reduce((a, d) => (d.pop > a.pop ? d : a));
  const END = INTRO + days.length * STEP;

  const draw = (h: HudCtx) => {
    const { g, u, sec } = h;
    stage(h, accent);
    const s = stageBox(h, { bottom: h.portrait ? 0.9 : 0.93 });
    const foot = (h.portrait ? 130 : 96) * u;
    const area = { x: s.x, y: s.y, w: s.w, h: s.h - foot - 22 * u };
    const n = days.length;
    const gap = (h.portrait ? 14 : 16) * u;
    const finale = into(sec, END + 0.2, 0.8);

    days.forEach((d, i) => {
      const born = INTRO + i * STEP;
      const k = into(sec, born, SHOWN);
      if (k <= 0) return;
      const rect = h.portrait
        ? {
            x: area.x,
            y: area.y + i * ((area.h + gap) / n),
            w: area.w,
            h: (area.h + gap) / n - gap,
          }
        : {
            x: area.x + i * ((area.w + gap) / n),
            y: area.y,
            w: (area.w + gap) / n - gap,
            h: area.h,
          };
      const col = warm(d.hi);
      const newest = sec - born < STEP;
      const lit =
        finale > 0 && (d === hot || d === cold || d === wet) ? finale : 0;
      g.save();
      g.globalAlpha = k;
      g.translate(
        h.portrait ? (1 - k) * 60 * u : 0,
        h.portrait ? 0 : (1 - k) * 50 * u,
      );
      plate(h, rect.x, rect.y, rect.w, rect.h, {
        panel,
        edge: lit > 0 ? total : newest ? col : alpha(h.ink, 0.28),
        a: 0.86,
        glow: newest || lit > 0,
        r: 26,
      });
      const hiN = Math.round(d.hi * into(sec, born + 0.15, 0.9));
      const lowN = Math.round(d.lo * into(sec, born + 0.25, 0.9));
      const bar = into(sec, born + 0.35, 0.9);
      if (h.portrait) {
        const cy = rect.y + rect.h / 2;
        g.save();
        rr(g, rect.x, rect.y, rect.w, rect.h, 26 * u);
        g.clip();
        drawSky(
          g,
          d.sky,
          rect.x + 110 * u,
          cy,
          Math.min(150 * u, rect.h * 0.92),
          sec,
          { ...inks, ink: h.ink },
        );
        g.restore();
        g.textAlign = "left";
        g.textBaseline = "alphabetic";
        g.font = `800 ${58 * u}px ${h.font.display}`;
        g.fillStyle = h.ink;
        g.fillText(d.weekday, rect.x + 220 * u, cy + 4 * u);
        tag(h, d.md, rect.x + 222 * u, cy + 38 * u, { size: 16, a: 0.6 });
        g.textAlign = "right";
        g.font = `800 ${86 * u}px ${h.font.display}`;
        g.shadowColor = col;
        g.shadowBlur = 20 * u;
        g.fillStyle = col;
        g.fillText(`${hiN}°`, rect.x + rect.w - 250 * u, cy + 26 * u);
        g.shadowBlur = 0;
        g.font = `700 ${42 * u}px ${h.font.display}`;
        g.fillStyle = alpha(h.ink, 0.62);
        g.fillText(`${lowN}°`, rect.x + rect.w - 150 * u, cy + 20 * u);
        // The chance of rain or snow.
        const bx = rect.x + rect.w - 118 * u;
        const bw = 88 * u;
        rr(g, bx, cy + 36 * u, bw, 8 * u, 4 * u);
        g.fillStyle = alpha(h.ink, 0.14);
        g.fill();
        rr(
          g,
          bx,
          cy + 36 * u,
          Math.max(8 * u, (bw * d.pop * bar) / 100),
          8 * u,
          4 * u,
        );
        g.fillStyle = inks.rain;
        g.fill();
        g.font = `800 ${34 * u}px ${h.font.display}`;
        g.textAlign = "left";
        g.fillStyle = d.pop >= 30 ? inks.rain : alpha(h.ink, 0.55);
        g.fillText(`${Math.round(d.pop * bar)}%`, bx, cy + 18 * u);
      } else {
        const cx = rect.x + rect.w / 2;
        g.textAlign = "center";
        g.textBaseline = "alphabetic";
        g.font = `800 ${46 * u}px ${h.font.display}`;
        g.fillStyle = h.ink;
        g.fillText(d.weekday, cx, rect.y + 62 * u);
        tag(h, d.md, cx, rect.y + 90 * u, {
          size: 14,
          align: "center",
          a: 0.6,
        });
        drawSky(g, d.sky, cx, rect.y + 190 * u, 150 * u, sec, {
          ...inks,
          ink: h.ink,
        });
        g.font = `800 ${78 * u}px ${h.font.display}`;
        g.shadowColor = col;
        g.shadowBlur = 20 * u;
        g.fillStyle = col;
        g.fillText(`${hiN}°`, cx, rect.y + 340 * u);
        g.shadowBlur = 0;
        g.font = `700 ${38 * u}px ${h.font.display}`;
        g.fillStyle = alpha(h.ink, 0.62);
        g.fillText(`${lowN}°`, cx, rect.y + 392 * u);
        const bw = rect.w - 56 * u;
        const bx = rect.x + 28 * u;
        const by = rect.y + rect.h - 78 * u;
        rr(g, bx, by, bw, 8 * u, 4 * u);
        g.fillStyle = alpha(h.ink, 0.14);
        g.fill();
        rr(g, bx, by, Math.max(8 * u, (bw * d.pop * bar) / 100), 8 * u, 4 * u);
        g.fillStyle = inks.rain;
        g.fill();
        g.font = `800 ${32 * u}px ${h.font.display}`;
        g.fillStyle = d.pop >= 30 ? inks.rain : alpha(h.ink, 0.55);
        g.fillText(`${Math.round(d.pop * bar)}%`, cx, by + 44 * u);
      }
      g.restore();
    });

    // The last seconds: the week's warmest, coldest and wettest day.
    if (finale > 0) {
      const chips: [string, string, string][] = [
        ["WARMEST", `${hot.weekday} ${Math.round(hot.hi)}°`, warm(hot.hi)],
        ["COLDEST", `${cold.weekday} ${Math.round(cold.lo)}°`, warm(cold.lo)],
      ];
      if (wet.pop >= 30)
        chips.push([
          "WETTEST",
          `${wet.weekday} ${Math.round(wet.pop)}%`,
          inks.rain,
        ]);
      const cw = Math.min(
        330 * u,
        (s.w - (chips.length - 1) * 18 * u) / chips.length,
      );
      const x0 =
        s.x + (s.w - (chips.length * cw + (chips.length - 1) * 18 * u)) / 2;
      const y0 = s.y + s.h - foot + (1 - finale) * 20 * u;
      g.save();
      g.globalAlpha = finale;
      chips.forEach(([label, v, c], i) => {
        const x = x0 + i * (cw + 18 * u);
        plate(h, x, y0, cw, foot - 10 * u, { panel, edge: c, a: 0.94, r: 40 });
        tag(h, label, x + 28 * u, y0 + (foot - 10 * u) / 2 - 6 * u, {
          size: 14,
          a: 0.72,
        });
        g.textAlign = "right";
        g.textBaseline = "middle";
        g.font = `800 ${Math.min(44, (foot / u) * 0.4) * u}px ${h.font.display}`;
        g.fillStyle = c;
        g.fillText(v, x + cw - 26 * u, y0 + (foot - 10 * u) / 2 + 4 * u);
      });
      g.restore();
    }
    // A thin progress line so a still moment still reads as moving.
    g.fillStyle = alpha(accent, 0.8);
    g.fillRect(0, h.h - 5 * u, h.w * span(sec, 0, WEEK_AHEAD_CLIP), 5 * u);
  };

  return <Hud draw={draw} />;
}
