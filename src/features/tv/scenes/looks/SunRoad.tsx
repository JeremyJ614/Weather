"use client";

import { useEffect, useMemo, useRef } from "react";
import { MoonStar, Sparkles, Sunrise, Sunset } from "lucide-react";
import {
  moonIllumination,
  moonPosition,
  seasonEvents,
  sunPosition,
} from "@/lib/sky/astro";
import { solstices } from "@/lib/sky/dome";
import { tvc } from "@/lib/tv/colors";
import { hms, sunDay, yearDays } from "@/lib/weather/daylight";
import { nth } from "@/lib/rivers/read";
import { useColors } from "../../core";
import { usePlace, useDone } from "../PlaceKit";
import { addDays, alpha, localDate, zonedMidnight } from "../video/clip";
import { mix } from "../video/skyart";
import {
  Layers,
  clamp,
  darkness,
  glow,
  lay,
  milkyWay,
  pill,
  ridge,
  sky,
  skyAt,
  stars,
  sun,
  tag,
  tree,
} from "./art";
import { paintedMoon } from "./moon";
import {
  Box,
  Stage,
  clockIn,
  longDay,
  tone,
  until,
  useNow,
  useTitle,
  useZone,
} from "./Stage";
import s from "./Stage.module.css";
import d from "./SunRoad.module.css";

const MIN = 60_000;
const HOUR = 3_600_000;
/** "JUN 21" */
const short = (ymd: string) =>
  new Date(`${ymd}T12:00:00Z`)
    .toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    })
    .toUpperCase();
const span = (min: number) => {
  const t = hms(min);
  return `${t.h}h ${t.m}m`;
};

/**
 * Daylight Tracker, second design: the sun's road through today. The horizon is real, the sun
 * sits where it is right now (under the ground at night, in the layer of twilight it has reached),
 * the sky takes its color from that height, and the year's highest and lowest roads hang behind
 * it. Under it, every sky of the year: one column a day, one row for each part of the hour.
 */
export default function SunRoad() {
  const pl = usePlace();
  const colors = useColors();
  const tz = useZone(pl);
  const now = useNow();
  const layers = useRef<Layers>(null);
  const ymd = tz && now ? localDate(now, tz) : null;

  const day = useMemo(() => {
    if (!tz || !ymd) return null;
    const { lat, lon } = pl;
    const track = (date: string) => {
      const t0 = zonedMidnight(date, tz) ?? 0;
      const t1 = zonedMidnight(addDays(date, 1), tz) ?? t0 + 24 * HOUR;
      const pts = Array.from({ length: 193 }, (_, i) => {
        const t = t0 + ((t1 - t0) * i) / 192;
        return {
          p: i / 192,
          t,
          alt: sunPosition(new Date(t), lat, lon).altitude,
        };
      });
      const top = pts.reduce((a, b) => (b.alt > a.alt ? b : a));
      return { date, t0, t1, pts, top, min: sunDay(lat, lon, date).dayMinutes };
    };
    const year = Number(ymd.slice(0, 4));
    const all = yearDays(lat, lon, year, tz);
    const today = sunDay(lat, lon, ymd);
    const before = sunDay(lat, lon, addDays(ymd, -1)).dayMinutes;
    const sol = solstices(year, lat);
    const shorter = all.filter((x) => x.dayMinutes < today.dayMinutes - 1e-6);
    const longer = all.length - shorter.length;
    return {
      year,
      ...track(ymd),
      sun: today,
      diff: today.dayMinutes - before,
      high: track(sol.high),
      low: track(sol.low),
      doy: all.findIndex((x) => x.ymd === ymd),
      days: all.length,
      rank:
        shorter.length < 60
          ? `${shorter.length ? `${nth(shorter.length + 1)} ` : "The "}shortest day of ${year}`
          : longer <= 60
            ? `${longer > 1 ? `${nth(longer)} ` : "The "}longest day of ${year}`
            : `Longer than ${Math.round((shorter.length / all.length) * 100)}% of ${year}`,
    };
  }, [pl, tz, ymd]);

  const next = useMemo(() => {
    if (!now || !day) return null;
    const e = [...seasonEvents(day.year), ...seasonEvents(day.year + 1)].find(
      (x) => x.at.getTime() > now,
    );
    if (!e || !tz) return null;
    const date = localDate(e.at.getTime(), tz);
    return {
      date: new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      }),
      kind: e.name.split(" ")[1],
      in: Math.ceil((e.at.getTime() - now) / 864e5),
      gain: sunDay(pl.lat, pl.lon, date).dayMinutes - day.min,
    };
  }, [now, day, pl, tz]);

  useDone(!!day);
  useTitle(null, now && tz ? `${pl.label} · ${longDay(now, tz)}` : null);
  if (!day || !now || !tz) return null;

  const c = {
    rise: tvc(colors, "tv:sun:rise"),
    set: tvc(colors, "tv:sun:set"),
    noon: tvc(colors, "tv:sun:noon"),
    dawn: tvc(colors, "tv:sun:dawn"),
    dusk: tvc(colors, "tv:sun:dusk"),
    dark: tvc(colors, "tv:sun:dark"),
  };
  const S = day.sun;
  const alt = sunPosition(new Date(now), pl.lat, pl.lon).altitude;
  const steps: [string, Date | null][] = [
    ["first light", S.civilDawn],
    ["sunrise", S.rise],
    ["solar noon", S.noon],
    ["golden hour", S.goldenStart],
    ["sunset", S.set],
    ["last light", S.civilDusk],
    ["a dark sky", S.astroDusk],
    ["first light", sunDay(pl.lat, pl.lon, addDays(day.date, 1)).civilDawn],
  ];
  const ahead = steps
    .map(([name, at]) => ({ name, at: at?.getTime() ?? 0 }))
    .find((x) => x.at > now);
  const state =
    alt > 6
      ? "Daylight"
      : alt > -0.8
        ? "Golden hour"
        : alt > -6
          ? "Civil twilight"
          : alt > -12
            ? "Nautical twilight"
            : alt > -18
              ? "Astronomical twilight"
              : "Night";
  const len = hms(day.min);
  const dSec = Math.round(day.diff * 60);
  const dm = hms(day.diff);

  const draw: Parameters<typeof Stage>[0]["draw"] = (h, box) => {
    const L = (layers.current ??= new Layers());
    const { g, w, h: H, u, sec } = h;
    const W = box("road");
    if (!W.w) return;
    // The horizon: low enough for the tallest road, high enough to see the night under it.
    const hy = W.y + W.h * 0.655;
    const peak = Math.max(day.high.top.alt, 30);
    const up = (hy - W.y - 46 * u) / peak;
    const deep = W.h * 0.255;
    const X = (p: number) => W.x + p * W.w;
    const yOf = (a: number) =>
      a >= 0 ? hy - a * up : hy + (1 - Math.exp(a / 13)) * deep;
    const pNow = clamp((now - day.t0) / (day.t1 - day.t0));
    const night = darkness(alt);
    const sx = X(pNow);
    const sy = yOf(alt);
    const ink = tvc(colors, "tv:ink");

    // The sky right now, stars when it is dark, and the light the sun throws up from below.
    sky(g, { x: 0, y: 0, w, h: hy }, alt);
    milkyWay(h, L, { x: 0, y: 0, w, h: hy }, night);
    stars(h, { x: 0, y: 0, w, h: hy }, night * 0.95, { n: 330, fade: 0.3 });
    g.save();
    g.beginPath();
    g.rect(0, 0, w, hy);
    g.clip();
    g.globalCompositeOperation = "lighter";
    const near = clamp(1 - Math.abs(alt) / 16);
    glow(g, sx, hy, W.w * 0.62, mix(c.set, c.rise, 0.4), 0.62 * near, 0.34);
    glow(g, X(0.5), hy, W.w * 0.7, "#3c57b8", 0.2 * night, 0.26);
    g.restore();

    // Hills and pines on the horizon, then the ground: the three twilights are layers in it.
    lay(
      h,
      L.full(h, "land", `${day.date}|${Math.round(alt * 2)}`, (q) => {
        const [, mid, low] = skyAt(alt);
        ridge(
          q,
          { x: 0, y: hy - 62 * u, w, h: 62 * u },
          58 * u,
          mix(mix(low, mid, 0.55), "#050812", 0.52),
          2,
          hy + 2,
        );
        ridge(
          q,
          { x: 0, y: hy - 30 * u, w, h: 30 * u },
          30 * u,
          mix(mix(low, mid, 0.7), "#050812", 0.8),
          6,
          hy + 2,
        );
        for (let i = 0; i < 74; i++) {
          const t = ((i * 0.6180339) % 1) * w;
          const k = 0.55 + 0.45 * Math.sin(i * 12.9);
          if (Math.sin(t / (150 * u) + 1.4) > -0.15)
            tree(q, t, hy + 1, (15 + 19 * k) * u, "#05080f", i % 4 !== 0, i);
        }
        const earth = q.createLinearGradient(0, hy, 0, H);
        earth.addColorStop(0, "#0a0f20");
        earth.addColorStop(0.35, "#070b18");
        earth.addColorStop(1, ink);
        q.fillStyle = earth;
        q.fillRect(0, hy, w, H - hy);
        const bands: [number, number, string][] = [
          [0, -6, mix(c.set, c.dusk, 0.5)],
          [-6, -12, c.dusk],
          [-12, -18, c.dark],
        ];
        for (const [a, b, col] of bands) {
          const y0 = yOf(a);
          const y1 = yOf(b);
          const gr = q.createLinearGradient(0, y0, 0, y1);
          gr.addColorStop(0, alpha(col, 0.34));
          gr.addColorStop(1, alpha(col, 0.1));
          q.fillStyle = gr;
          q.fillRect(0, y0, w, y1 - y0);
          q.fillStyle = alpha(col, 0.55);
          q.fillRect(0, y1 - 0.6 * u, w, 1.3 * u);
        }
      }),
    );
    // The sun lights the ground it is under.
    if (alt < 0) {
      g.save();
      g.globalCompositeOperation = "lighter";
      glow(g, sx, sy, W.w * 0.36, c.set, 0.3, 0.62);
      g.restore();
    }
    // The horizon itself, lit where the sun is.
    const hz = g.createLinearGradient(0, 0, w, 0);
    const at = clamp(sx / w, 0.02, 0.98);
    hz.addColorStop(0, alpha(c.rise, 0.18));
    hz.addColorStop(at, alpha("#fff4d8", 0.4 + 0.6 * near));
    hz.addColorStop(1, alpha(c.set, 0.18));
    g.fillStyle = hz;
    g.fillRect(0, hy - 1 * u, w, 2.4 * u);

    const path = (
      pts: { p: number; alt: number }[],
      pick: (x: { p: number; alt: number }) => boolean,
    ) => {
      g.beginPath();
      let pen = false;
      for (const q of pts) {
        if (!pick(q)) {
          pen = false;
          continue;
        }
        if (pen) g.lineTo(X(q.p), yOf(q.alt));
        else g.moveTo(X(q.p), yOf(q.alt));
        pen = true;
      }
    };
    // The year's highest and lowest roads, behind today's; their names keep clear of today's.
    const named = [yOf(day.top.alt) - 15 * u];
    const clear = (y: number) => named.every((v) => Math.abs(v - y) > 25 * u);
    for (const [r, col] of [
      [day.high, c.set],
      [day.low, c.dawn],
    ] as const) {
      if (Math.abs(r.top.alt - day.top.alt) < 5) continue;
      g.save();
      g.setLineDash([3 * u, 9 * u]);
      g.lineCap = "round";
      g.lineWidth = 2.6 * u;
      g.strokeStyle = alpha(mix(col, "#ffffff", 0.35), 0.62);
      path(r.pts, (q) => q.alt >= 0);
      g.stroke();
      g.restore();
      const ty = yOf(r.top.alt) + (r === day.high ? -13 : 27) * u;
      if (!clear(ty)) continue;
      named.push(ty);
      tag(h, `${short(r.date)}  ${span(r.min)}`, X(r.top.p), ty, {
        align: "center",
        size: 17,
        color: mix(col, "#ffffff", 0.5),
      });
    }

    // The daylight itself, a soft vault of light under today's road.
    const lit = day.pts.filter((q) => q.alt >= 0);
    if (lit.length > 1) {
      g.save();
      g.beginPath();
      g.moveTo(X(lit[0].p), hy);
      for (const q of lit) g.lineTo(X(q.p), yOf(q.alt));
      g.lineTo(X(lit[lit.length - 1].p), hy);
      g.closePath();
      const v = g.createLinearGradient(0, yOf(day.top.alt), 0, hy);
      v.addColorStop(0, alpha(c.rise, 0.42));
      v.addColorStop(1, alpha(c.rise, 0.05));
      g.globalCompositeOperation = "lighter";
      g.fillStyle = v;
      g.fill();
      g.restore();
    }
    // Today's road: travelled in light, still to come in beads.
    g.save();
    g.lineCap = "round";
    g.lineJoin = "round";
    for (const [wide, a] of [
      [20, 0.12],
      [11, 0.24],
      [5, 1],
    ]) {
      g.lineWidth = wide * u;
      g.strokeStyle = alpha(c.rise, a);
      path(day.pts, (q) => q.alt >= 0 && q.p <= pNow + 0.004);
      g.stroke();
      g.strokeStyle = alpha(mix(c.dusk, "#ffffff", 0.25), a * 0.75);
      path(day.pts, (q) => q.alt <= 0.6 && q.p <= pNow + 0.004);
      g.stroke();
    }
    g.setLineDash([0.1, 11 * u]);
    g.lineWidth = 5 * u;
    g.strokeStyle = alpha(c.noon, 0.95);
    path(day.pts, (q) => q.alt >= 0 && q.p >= pNow);
    g.stroke();
    g.lineWidth = 3.6 * u;
    g.strokeStyle = alpha(mix(c.dusk, "#ffffff", 0.35), 0.6);
    path(day.pts, (q) => q.alt <= 0.6 && q.p >= pNow);
    g.stroke();
    g.restore();

    // The hours along the foot of the picture.
    const foot = W.y + W.h - 9 * u;
    for (let k = 0; k <= 8; k++) {
      const x = X(k / 8);
      g.fillStyle = "rgba(255,255,255,0.3)";
      g.fillRect(x - 0.7 * u, foot - 30 * u, 1.4 * u, 9 * u);
      if (k % (W.w < 760 * u ? 2 : 1)) continue;
      tag(
        h,
        ["12 AM", "3", "6 AM", "9", "NOON", "3", "6 PM", "9", "12 AM"][k],
        x,
        foot,
        {
          align: k === 0 ? "left" : k === 8 ? "right" : "center",
          size: 16,
          a: 0.75,
        },
      );
    }
    // The names of the twilights, at the end of each layer.
    for (const [a, b, name, col] of [
      [0, -6, "CIVIL TWILIGHT", mix(c.set, "#ffffff", 0.45)],
      [-6, -12, "NAUTICAL", mix(c.dusk, "#ffffff", 0.35)],
      [-12, -18, "ASTRONOMICAL", mix(c.dark, "#ffffff", 0.45)],
    ] as const)
      tag(h, name, X(1), (yOf(a) + yOf(b)) / 2 + 5.5 * u, {
        align: "right",
        size: 14.5,
        color: col,
        a: 0.92,
      });

    // Sunrise, solar noon and sunset where they fall, the times just under the horizon (outside
    // the day when it is too short to hold them).
    const at0 = (t: Date) => X((t.getTime() - day.t0) / (day.t1 - day.t0));
    const roomy = !!S.rise && !!S.set && at0(S.set) - at0(S.rise) > 300 * u;
    const mark = (t: Date | null, name: string, col: string, side: 1 | -1) => {
      if (!t) return;
      const x = at0(t);
      const gr = g.createLinearGradient(0, hy - 104 * u, 0, hy);
      gr.addColorStop(0, alpha(col, 0));
      gr.addColorStop(1, alpha(col, 0.95));
      g.fillStyle = gr;
      g.fillRect(x - 1.4 * u, hy - 104 * u, 2.8 * u, 104 * u);
      g.beginPath();
      g.arc(x, hy, 8 * u, 0, 7);
      g.fillStyle = col;
      g.shadowColor = col;
      g.shadowBlur = 20 * u;
      g.fill();
      g.shadowBlur = 0;
      const dir = roomy ? -side : side;
      const align = dir < 0 ? "right" : "left";
      tag(h, name, x + dir * 15 * u, hy + 24 * u, {
        size: 15,
        align,
        color: mix(col, "#ffffff", 0.3),
      });
      tag(h, clockIn(t.getTime(), tz), x + dir * 14 * u, hy + 62 * u, {
        face: "display",
        size: 42,
        align,
      });
    };
    mark(S.rise, "SUNRISE", c.rise, -1);
    mark(S.set, "SUNSET", c.set, 1);
    if (S.noon && day.top.alt > 0) {
      const x = X(day.top.p);
      const y = yOf(day.top.alt);
      g.save();
      g.setLineDash([2 * u, 7 * u]);
      g.strokeStyle = alpha(c.noon, 0.55);
      g.lineWidth = 2 * u;
      g.beginPath();
      g.moveTo(x, y + 12 * u);
      g.lineTo(x, hy);
      g.stroke();
      g.restore();
      if (Math.abs(x - sx) > 110 * u || alt < 0)
        tag(
          h,
          `${clockIn(S.noon.getTime(), tz)}  ${Math.round(day.top.alt)}° UP`,
          x,
          y - 15 * u,
          { size: 18, align: "center", color: c.noon },
        );
    }

    // The moon on the same line as the sun: up there while the sun is under us.
    const at2 = new Date(now);
    const ml = moonPosition(at2, pl.lat, pl.lon).altitude;
    if (ml > 2) {
      const my = Math.max(W.y + 30 * u, yOf(ml));
      const r = 27 * u;
      glow(g, sx, my, r * 4.6, "#cdd6ff", 0.34 * (0.4 + 0.6 * night));
      const pic = paintedMoon(at2, Math.round(r * 4));
      if (pic) {
        g.globalAlpha = 0.45 + 0.55 * night;
        g.drawImage(pic, sx - r, my - r, r * 2, r * 2);
        g.globalAlpha = 1;
      }
      tag(
        h,
        `MOON ${Math.round(moonIllumination(at2).fraction * 100)}%`,
        sx + (pNow > 0.8 ? -1 : 1) * (r + 13 * u),
        my + 6 * u,
        { size: 16, color: "#dfe5ff", align: pNow > 0.8 ? "right" : "left" },
      );
    }
    // The line that says now, and the sun.
    g.save();
    g.setLineDash([5 * u, 6 * u]);
    g.lineWidth = 1.6 * u;
    g.strokeStyle = "rgba(255,255,255,0.42)";
    g.beginPath();
    g.moveTo(sx, Math.min(hy, sy) - (ml > 2 && alt < 0 ? 0 : 10 * u));
    g.lineTo(sx, foot - 44 * u);
    g.stroke();
    g.restore();
    if (alt > -0.8) sun(h, sx, sy, 27 * u, { color: c.rise });
    else {
      const beat = 0.75 + 0.25 * Math.sin(sec * 1.6);
      glow(g, sx, sy, 88 * u, c.set, 0.5 * beat);
      sun(h, sx, sy, 17 * u, { color: c.set, a: 0.86, rays: false });
    }
    const under = alt <= -0.8;
    pill(
      h,
      `NOW ${clockIn(now, tz)}`,
      under ? sx + (pNow < 0.5 ? 24 : -24) * u : sx,
      under
        ? Math.max(hy + 4 * u, sy - 50 * u)
        : // Under the clock times when there is room there, over the sun when there isn't.
          foot - hy > 158 * u
          ? foot - 62 * u
          : sy - 58 * u,
      "#fff4d8",
      {
        size: 20,
        keep: W,
        align: under ? (pNow < 0.5 ? "right" : "left") : "center",
      },
    );
  };

  return (
    <Stage draw={draw} className={d.root}>
      <div className={d.hero} style={tone(c.rise)}>
        <span className={s.big}>
          {len.h}
          <i>h</i>
          {len.m}
          <i>m</i>
        </span>
        <div className={d.pills}>
          <span className={s.pill} style={tone(c.rise)}>
            {day.rank}
          </span>
          <span
            className={s.pill}
            style={tone(day.diff >= 0 ? c.rise : mix(c.dusk, "#ffffff", 0.2))}
          >
            {dSec === 0
              ? "Same as yesterday"
              : `${day.diff > 0 ? "+" : "−"}${dm.m ? `${dm.m} min ` : ""}${dm.s} sec since yesterday`}
          </span>
        </div>
        <p className={d.status}>
          <b>{state}</b>
          {ahead && (
            <>
              {" "}
              {ahead.name} in {until(ahead.at - now)}
            </>
          )}
        </p>
      </div>
      <Box name="road" className={d.road} />
      <div className={`${s.cells} ${d.cells}`}>
        {(
          [
            ["First light", S.civilDawn, c.dawn, Sunrise],
            ["Golden hour", S.goldenStart, c.set, Sparkles],
            ["Last light", S.civilDusk, c.dusk, Sunset],
            ["Stars out", S.astroDusk, c.dark, MoonStar],
          ] as const
        ).map(([k, t, col, Icon], i) => (
          <div
            key={k}
            className={`${s.glass} ${s.cell}`}
            style={tone(mix(col, "#ffffff", 0.2), {
              animationDelay: `${0.2 + i * 0.08}s`,
            })}
          >
            <small>
              <Icon aria-hidden /> {k}
            </small>
            <b>{t ? clockIn(t.getTime(), tz) : "None"}</b>
          </div>
        ))}
      </div>
      <div className={`${s.glass} ${d.year}`} style={tone(c.rise)}>
        <div className={s.head}>
          Every sky of {day.year}
          <small>
            {next
              ? `${next.date} ${next.kind} in ${next.in} days: ${next.gain >= 0 ? "+" : "−"}${span(Math.abs(next.gain))}`
              : `${span(day.low.min)} to ${span(day.high.min)}`}
          </small>
        </div>
        <Year
          lat={pl.lat}
          lon={pl.lon}
          year={day.year}
          tz={tz}
          x={(day.doy + 0.5) / day.days}
          y={(now - day.t0) / (day.t1 - day.t0)}
        />
      </div>
    </Stage>
  );
}

/** The year's picture in its frame, a line at today and a light at this minute. */
function Year({
  lat,
  lon,
  year,
  tz,
  x,
  y,
}: {
  lat: number;
  lon: number;
  year: number;
  tz: string;
  x: number;
  y: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const pic = yearPicture(lat, lon, year, tz);
    if (!c) return;
    c.width = pic.width * 4;
    c.height = pic.height * 2;
    const g = c.getContext("2d");
    if (!g) return;
    g.imageSmoothingQuality = "high";
    g.drawImage(pic, 0, 0, c.width, c.height);
  }, [lat, lon, year, tz]);
  return (
    <div className={d.carpet}>
      <canvas
        ref={ref}
        role="img"
        aria-label={`The sky's color at every hour of every day of ${year}`}
      />
      <i className={d.today} style={{ left: `${x * 100}%` }}>
        <b style={{ top: `${y * 100}%` }} />
      </i>
      <div className={d.months} aria-hidden>
        {[..."JFMAMJJASOND"].map((m, i) => (
          <span key={i}>{m}</span>
        ))}
      </div>
    </div>
  );
}

const pictures = new Map<string, HTMLCanvasElement>();
/** The year as a picture: a column for every other day, a row for every ten minutes, each the sky's color then. */
function yearPicture(lat: number, lon: number, year: number, tz: string) {
  const key = `${lat.toFixed(2)},${lon.toFixed(2)},${year},${tz}`;
  const had = pictures.get(key);
  if (had) return had;
  const cols = 183;
  const rows = 144;
  const cv = document.createElement("canvas");
  cv.width = cols;
  cv.height = rows;
  const g = cv.getContext("2d")!;
  const img = g.createImageData(cols, rows);
  // The sky's color by the sun's height, once for every half degree.
  const lut = Array.from({ length: 220 }, (_, i) => {
    const alt = -20 + i * 0.5;
    const [, mid, low] = skyAt(alt);
    const m = mix(mid, low, alt > -9 && alt < 9 ? 0.85 : 0.25);
    return [1, 3, 5].map((k) => parseInt(m.slice(k, k + 2), 16));
  });
  for (let x = 0; x < cols; x++) {
    const t0 = zonedMidnight(addDays(`${year}-01-01`, x * 2), tz) ?? 0;
    for (let y = 0; y < rows; y++) {
      const a = sunPosition(
        new Date(t0 + (y + 0.5) * 10 * MIN),
        lat,
        lon,
      ).altitude;
      const q = lut[Math.round(clamp((a + 20) * 2, 0, 219))];
      const i = (y * cols + x) * 4;
      img.data[i] = q[0];
      img.data[i + 1] = q[1];
      img.data[i + 2] = q[2];
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  pictures.set(key, cv);
  return cv;
}
