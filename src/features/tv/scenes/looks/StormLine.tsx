"use client";

import { useMemo, useRef } from "react";
import {
  AlarmClock,
  BellRing,
  CloudHail,
  Flag,
  MoonStar,
  ShieldCheck,
  Tornado,
  Wind,
  Zap,
} from "lucide-react";
import { pick } from "@/lib/colors/pick";
import { sunPosition } from "@/lib/sky/astro";
import {
  HAZ,
  HAZARDS,
  RISK,
  days,
  isNight,
  leader,
  riskIndex,
  worstWindow,
  type Haz,
} from "@/lib/timing/calc";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed } from "../../core";
import { Empty, useDone, usePlace } from "../PlaceKit";
import { alpha, zonedMidnight } from "../video/clip";
import { mix, rng } from "../video/skyart";
import { bolt } from "../video/wow";
import {
  HEAD,
  HEAD_X,
  Layers,
  clamp,
  cloudTone,
  cumulus,
  darkness,
  glow,
  lay,
  moonOrb,
  pill,
  poles,
  rain,
  skyAt,
  sun,
  tag,
  thunderhead,
  town,
} from "./art";
import { Box, Stage, tone, until, useNow, useTitle } from "./Stage";
import s from "./Stage.module.css";
import d from "./StormLine.module.css";

type Hour = {
  time: string;
  threat: number;
  pop?: number | null;
  prob: Record<Haz, number>;
};
type Data = {
  tz?: string;
  hours: Hour[];
  sun: { date: string; rise: string; set: string }[];
};
const HOUR = 3_600_000;
const ICON = { tornado: Tornado, wind: Wind, hail: CloudHail };

const hourOf = (t: string) => Number(t.slice(11, 13));
const hr = (t: string) => {
  const h = hourOf(t);
  return `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;
};
const wday = (t: string, style: "short" | "long" = "short") =>
  new Date(`${t.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: style,
    timeZone: "UTC",
  });

/**
 * Storm Timing, second design: the next two days as one long sky. Time runs left to right, the
 * light changes with the real sun and moon, and every storm chance stands in it as a cloud: the
 * higher the threat that hour, the taller the tower, lit in its leading hazard's color. The worst
 * stretch is lit from the ground up, and each hazard's chances run under it on the same clock.
 */
export default function StormLine() {
  const pl = usePlace();
  const colors = useColors();
  const { data, failed } = useFeed<Data>(
    `/api/ingredients?lat=${pl.lat}&lon=${pl.lon}`,
    600_000,
  );
  const now = useNow();
  const layers = useRef<Layers>(null);
  const m = useMemo(() => {
    const all = data?.hours ?? [];
    if (!all.length) return null;
    const tz = data!.tz ?? "UTC";
    const win = worstWindow(all.map((x) => ({ swti: x.threat })));
    const n = Math.min(all.length, win && win.end > 46 ? 72 : 48);
    const mid = new Map<string, number>();
    const at = (t: string) => {
      const day = t.slice(0, 10);
      if (!mid.has(day)) mid.set(day, zonedMidnight(day, tz) ?? 0);
      return mid.get(day)! + hourOf(t) * HOUR;
    };
    const hours = all.slice(0, n).map((x) => ({
      ...x,
      ms: at(x.time),
      alt: sunPosition(new Date(at(x.time) + HOUR / 2), pl.lat, pl.lon)
        .altitude,
    }));
    // A tower at every peak of the threat, a few hours apart, the tallest ones drawn first.
    const sites: number[] = [];
    for (const { i } of hours
      .map((x, i) => ({ i, v: x.threat }))
      .filter((x) => x.v >= 5)
      .sort((a, b) => b.v - a.v))
      if (sites.length < 11 && sites.every((q) => Math.abs(q - i) >= n / 15))
        sites.push(i);
    // Every stretch of daylight, in hours along the clock.
    const domes: { from: number; to: number; mid: number; alt: number }[] = [];
    for (let i = 0; i < n; i++) {
      if (hours[i].alt < -0.8 || (i && hours[i - 1].alt >= -0.8)) continue;
      let j = i;
      while (j < n - 1 && hours[j + 1].alt >= -0.8) j++;
      const edge = (q: number) => {
        const [a, b] = [hours[q].alt, hours[q + 1].alt];
        return q + (-0.8 - a) / (b - a);
      };
      let mid = i;
      for (let q = i; q <= j; q++) if (hours[q].alt > hours[mid].alt) mid = q;
      // A day already under way at the left edge keeps its real middle.
      const to = j < n - 1 ? edge(j) : 2 * mid - (i ? edge(i - 1) : i);
      const from = i ? edge(i - 1) : Math.min(0, 2 * mid - to);
      domes.push({ from, to, mid, alt: Math.max(12, hours[mid].alt) });
    }
    const night = win ? isNight(all[win.peak].time, data!.sun ?? []) : false;
    const fair = hours
      .map((x, i) => ({ i, x }))
      .filter(
        ({ i, x }) =>
          x.threat < 5 &&
          i % 5 === 2 &&
          sites.every((q) => Math.abs(q - i) > 3),
      )
      .map(({ i }) => i);
    return {
      all,
      tz,
      win,
      n,
      hours,
      sites,
      night,
      domes,
      fair,
      key: `${pl.lat},${pl.lon},${all[0].time},${all.map((x) => x.threat).join()}`,
    };
  }, [data, pl]);

  useDone(!!data || failed);
  useTitle(null, m ? `${pl.label} · Next ${m.n} hours` : null);
  if (!m || !now)
    return failed || (data && !m) ? (
      <Empty
        title="No timing to show"
        text="The model feed is not answering for this place right now. Try again in a few minutes."
      />
    ) : null;

  const { all, win, n, hours } = m;
  const haz = Object.fromEntries(
    HAZARDS.map((k) => [k, pick(colors, `timing:${k}`, HAZ[k].color)]),
  ) as Record<Haz, string>;
  const top = Math.max(...all.map((x) => x.threat));
  const ri = riskIndex(top);
  const risk = RISK.map((r, i) => pick(colors, `timing:risk:${i}`, r.color));
  const c = risk[ri];
  const lead = win ? leader(all[win.peak].prob) : null;
  const today = all[0].time.slice(0, 10);
  const tomorrow = all
    .find((x) => x.time.slice(0, 10) > today)
    ?.time.slice(0, 10);
  const day = (t: string) => {
    const k = t.slice(0, 10);
    return k === today
      ? "Today"
      : k === tomorrow
        ? "Tomorrow"
        : wday(t, "long");
  };
  const ms = (i: number) => hours[0].ms + i * HOUR;
  const wait = win ? ms(win.start) - now : 0;
  const moonC = tvc(colors, "tv:astro:moon");
  const sunC = tvc(colors, "tv:astro:sun");

  const draw: Parameters<typeof Stage>[0]["draw"] = (h, box) => {
    const L = (layers.current ??= new Layers());
    const { g, w, h: H, u, sec } = h;
    const S = box("sky");
    const A = box("axis");
    if (!S.w || !A.w) return;
    const step = A.w / n;
    const X = (i: number) => A.x + (i + 0.5) * step;
    const band = 74 * u;
    const hy = S.y + S.h - band;
    const tall = hy - S.y;
    const base = hy - Math.max(54 * u, tall * 0.13);
    const hourAt = (x: number) =>
      hours[Math.round(clamp((x - A.x) / step - 0.5, 0, n - 1))];
    const gloom = (i: number) =>
      clamp(hours[i].threat / 75) * 0.75 + ((hours[i].pop ?? 0) / 100) * 0.4;

    // The sky, an hour at a time: painted once.
    lay(
      h,
      L.full(h, "sky", m.key, (q) => {
        const night = skyAt(-19);
        const g0 = q.createLinearGradient(0, 0, 0, hy);
        night.forEach((k, i) => g0.addColorStop(i / 2, k));
        q.fillStyle = g0;
        q.fillRect(0, 0, w, hy + 1);
        // Each day is a dome of light standing on the horizon, sunrise to sunset.
        for (const day of m.domes) {
          const rx = ((day.to - day.from) / 2 + 2.6) * step;
          const cx = X((day.from + day.to) / 2);
          const [a, b, e] = skyAt(day.alt, Math.min(0.75, gloom(day.mid)));
          q.save();
          q.beginPath();
          q.rect(0, 0, w, hy + 1);
          q.clip();
          q.translate(cx, hy);
          q.scale(rx, tall * 1.04);
          const gr = q.createRadialGradient(0, 0, 0, 0, 0, 1);
          gr.addColorStop(0, e);
          gr.addColorStop(0.42, mix(e, b, 0.6));
          gr.addColorStop(0.66, b);
          gr.addColorStop(0.8, alpha(mix(b, a, 0.6), 0.82));
          gr.addColorStop(0.91, alpha(mix(a, "#4a3f9a", 0.4), 0.36));
          gr.addColorStop(1, alpha("#2a2a78", 0));
          q.fillStyle = gr;
          q.fillRect(-1, -1, 2, 1.01);
          q.restore();
        }
        for (let i = 0; i < n - 1; i++) {
          const [a, b] = [hours[i].alt, hours[i + 1].alt];
          if (a > -0.8 === b > -0.8) continue;
          const x = X(i + (-0.8 - a) / (b - a));
          const k = 1 - 0.75 * gloom(i);
          q.save();
          q.beginPath();
          q.rect(0, 0, w, hy);
          q.clip();
          glow(q, x, hy, step * 9, "#7a4a9c", 0.5 * k, 0.9);
          glow(q, x, hy, step * 6.4, "#ff7a4d", 0.8 * k, 0.62);
          glow(q, x, hy, step * 3.6, "#ffd08a", 0.85 * k, 0.5);
          q.restore();
        }
        const r = rng(7);
        q.fillStyle = "#e9eeff";
        for (let k = 0; k < 620; k++) {
          const x = r() * w;
          const y = r() * hy;
          const day = m.domes.some(
            (o) =>
              ((x - X((o.from + o.to) / 2)) /
                (((o.to - o.from) / 2 + 2) * step)) **
                2 +
                ((hy - y) / (tall * 0.98)) ** 2 <
              1,
          );
          const z0 = 0.25 + 0.7 * r() ** 2;
          q.globalAlpha = day ? 0 : z0 * clamp((hy - y) / (tall * 0.35));
          const z = (0.9 + 2 * r() ** 5) * u;
          q.fillRect(x, y, z, z);
        }
        q.globalAlpha = 1;
        // The ground runs under everything that follows.
        const e = q.createLinearGradient(0, hy, 0, H);
        e.addColorStop(0, "#0b101d");
        e.addColorStop(0.3, "#070a14");
        e.addColorStop(1, "#04060d");
        q.fillStyle = e;
        q.fillRect(0, hy, w, H - hy);
      }),
    );

    // The sun at its height each day and the moon each night, where they stand on the clock.
    for (let i = 1; i < n - 1; i++) {
      const [a, b, e] = [hours[i - 1].alt, hours[i].alt, hours[i + 1].alt];
      const y = hy - tall * (0.3 + 0.42 * clamp(Math.abs(b) / 75));
      if (b > 4 && b >= a && b > e && gloom(i) < 0.62)
        sun(h, X(i), y, 23 * u, { color: sunC, a: 1 - gloom(i) * 0.7 });
      if (b < -12 && b <= a && b < e)
        moonOrb(
          h,
          X(i),
          y - tall * 0.1,
          21 * u,
          hours[i].ms,
          moonC,
          1 - gloom(i) * 0.75,
        );
    }

    // The worst stretch, lit from the ground up.
    if (win && win.start < n) {
      const x0 = X(win.start) - step / 2;
      const x1 = X(Math.min(win.end, n - 1)) + step / 2;
      const b = { x: x0 - step * 1.5, y: S.y, w: x1 - x0 + step * 3, h: tall };
      lay(
        h,
        L.part(h, "worst", `${c}|${m.key}`, b, (q) => {
          const up = q.createLinearGradient(0, 0, 0, b.h);
          up.addColorStop(0.1, alpha(c, 0));
          up.addColorStop(0.62, alpha(c, 0.12));
          up.addColorStop(1, alpha(c, 0.55));
          q.fillStyle = up;
          q.fillRect(0, 0, b.w, b.h);
          q.globalCompositeOperation = "destination-in";
          const side = q.createLinearGradient(0, 0, b.w, 0);
          const e = (step * 2.4) / b.w;
          side.addColorStop(0, "rgba(0,0,0,0)");
          side.addColorStop(Math.min(0.5, e), "#000");
          side.addColorStop(Math.max(0.5, 1 - e), "#000");
          side.addColorStop(1, "rgba(0,0,0,0)");
          q.fillStyle = side;
          q.fillRect(0, 0, b.w, b.h);
        }),
        b,
      );
    }

    // Fair clouds in the quiet hours.
    m.fair.forEach((i, k) => {
      const cw = (150 + 50 * ((k * 7) % 3)) * u;
      const b = { x: 0, y: 0, w: cw, h: cw * 0.42 };
      const pic = L.part(
        h,
        `fair${k}`,
        `${i}|${Math.round(hours[i].alt)}|${m.key}`,
        b,
        (q) => cumulus(q, b.w, b.h, 11 + k * 5, cloudTone(hours[i].alt)),
      );
      const x = X(i) - cw / 2 + Math.sin(sec * 0.12 + k) * 16 * u;
      g.globalAlpha = 0.4 + 0.45 * clamp((hours[i].alt + 10) / 20);
      lay(h, pic, { ...b, x, y: hy - tall * (0.3 + 0.12 * ((k * 5) % 4)) });
      g.globalAlpha = 1;
    });

    // The storms: rain first, then each tower, its glow and its lightning.
    const flick = (k: number) => {
      const t = (sec * 0.9 + k * 1.37) % 3.1;
      return t < 0.34 ? Math.abs(Math.sin(t * 34)) * (1 - t / 0.34) : 0;
    };
    m.sites.forEach((i, k) => {
      const hh = hours[i];
      const v = clamp(hh.threat / 78);
      const ht = (base - S.y) * (0.3 + 0.72 * v ** 0.72);
      const tw = ht * HEAD;
      const dark = 0.3 + 0.7 * v;
      const b = { x: 0, y: 0, w: tw, h: ht };
      const pic = L.part(h, `cb${k}`, `${i}|${m.key}`, b, (q) =>
        thunderhead(q, ht, 3 + i * 7, cloudTone(hh.alt, dark), clamp(v * 1.5)),
      );
      const x = X(i) - tw * HEAD_X + Math.sin(sec * 0.09 + k * 2) * 7 * u;
      const y = base - ht * 0.9;
      const col = haz[leader(hh.prob)];
      // Rain falling out of its base.
      const wet = clamp(0.25 + (hh.pop ?? 0) / 90) * clamp(v * 2);
      const cx = X(i);
      const rw = ht * 0.4;
      const rg = g.createLinearGradient(0, base - 10 * u, 0, hy);
      rg.addColorStop(0, alpha("#8fa6c9", 0.42 * wet));
      rg.addColorStop(1, alpha("#8fa6c9", 0.05 * wet));
      g.fillStyle = rg;
      g.beginPath();
      g.moveTo(cx - rw * 0.42, base - 12 * u);
      g.lineTo(cx + rw * 0.62, base - 12 * u);
      g.lineTo(cx + rw * 0.4, hy);
      g.lineTo(cx - rw * 0.62, hy);
      g.fill();
      lay(h, pic, { ...b, x, y });
      g.save();
      g.globalCompositeOperation = "lighter";
      glow(g, cx, base + 2 * u, ht * 0.46, col, 0.62 * v + 0.1, 0.3);
      const f = flick(k) * v;
      if (f > 0.02) {
        glow(g, cx + ht * 0.03, y + ht * 0.42, ht * 0.3, "#dfe6ff", 0.8 * f);
        glow(g, cx + ht * 0.03, y + ht * 0.62, ht * 0.42, col, 0.55 * f);
      }
      g.restore();
    });
    if (win && win.start < n) {
      const x0 = X(win.start);
      const x1 = X(Math.min(win.end, n - 1));
      rain(
        h,
        { x: x0, y: base, w: Math.max(step, x1 - x0), h: hy - base },
        0.75,
        {
          n: 130,
        },
      );
      const every = 2.3;
      const turn = Math.floor(sec / every);
      const r = rng(turn * 31 + 5);
      const inside = m.sites.filter(
        (i) => i >= win.start - 1 && i <= win.end + 1,
      );
      const i = inside[Math.floor(r() * inside.length)];
      if (i !== undefined && hours[i].threat >= 15) {
        const x = X(i) + (r() - 0.5) * step * 2;
        bolt(
          h,
          [x, base - 6 * u],
          [x + (r() - 0.5) * 60 * u, hy],
          sec - turn * every - 0.4,
          {
            seed: turn + 3,
            color: "#cfe0ff",
            width: 3.4,
          },
        );
      }
    }

    // The town under it all, its lights on in the dark hours.
    lay(
      h,
      L.full(h, "town", m.key, (q) => {
        const col = (x: number) =>
          mix(
            "#070b15",
            skyAt(hourAt(x).alt, 0.6)[2],
            0.16 * (1 - darkness(hourAt(x).alt)),
          );
        poles(q, -20 * u, w + 60 * u, hy + 3 * u, 46 * u, "#0a0e19");
        town(q, 0, w, hy + 2 * u, 35 * u, 41, {
          color: col,
          lit: (x) => clamp((8 - hourAt(x).alt) / 10),
          dense: 0.35,
        });
        q.fillStyle = "#0b101d";
        q.fillRect(0, hy, w, 8 * u);
      }),
    );
    if (win && win.start < n) {
      const x0 = X(win.start) - step / 2;
      const x1 = X(Math.min(win.end, n - 1)) + step / 2;
      g.save();
      g.shadowColor = c;
      g.shadowBlur = 22 * u;
      g.fillStyle = c;
      g.beginPath();
      g.roundRect(x0, hy + 3 * u, x1 - x0, 7 * u, 4 * u);
      g.fill();
      g.restore();
      // The worst hour.
      const px = X(win.peak);
      if (win.peak < n) {
        const beat = 0.7 + 0.3 * Math.sin(sec * 2.4);
        const y0 = S.y + 34 * u;
        const gr = g.createLinearGradient(0, y0, 0, hy);
        gr.addColorStop(0, alpha(c, 0.95));
        gr.addColorStop(1, alpha("#ffffff", 0.75 * beat));
        g.fillStyle = gr;
        g.fillRect(px - 1.3 * u, y0, 2.6 * u, hy - y0 + 5 * u);
        glow(g, px, hy + 5 * u, 46 * u, c, 0.8 * beat, 0.5);
        g.beginPath();
        g.arc(px, hy + 6.5 * u, 9 * u, 0, 7);
        g.fillStyle = "#fff";
        g.fill();
        pill(h, `PEAK ${hr(all[win.peak].time)}`, px, S.y + 20 * u, c, {
          size: 24,
          keep: S,
        });
      }
    }
    // The clock along the ground, on the same hours as the chances below.
    const roomy = A.w > 780 * u;
    hours.forEach((x, i) => {
      const q = hourOf(x.time);
      if (q % 6 || i < 2) return;
      const mid = q === 0;
      g.fillStyle = alpha("#ffffff", mid ? 0.6 : 0.3);
      g.fillRect(X(i) - 0.8 * u, hy + 14 * u, 1.6 * u, (mid ? 18 : 10) * u);
      if (!roomy && q % 12) return;
      if (mid && i > n - 5) return;
      tag(
        h,
        mid ? wday(x.time).toUpperCase() : q === 12 ? "NOON" : hr(x.time),
        X(i),
        hy + 54 * u,
        {
          align: "center",
          size: mid ? 24 : 16,
          face: mid ? "display" : "mono",
          color: mid ? "#ffffff" : undefined,
          a: mid ? 1 : 0.78,
        },
      );
    });
    tag(h, "NOW", A.x, hy + 54 * u, { size: 18, color: "#ffffff" });
  };

  const plan = win
    ? ([
        [
          "Be ready by",
          wait <= HOUR ? "Now" : hr(all[Math.max(0, win.start - 1)].time),
          wait <= HOUR
            ? "The window is open"
            : day(all[Math.max(0, win.start - 1)].time),
          BellRing,
          "#ffffff",
        ],
        [
          "Storms begin",
          hr(all[win.start].time),
          day(all[win.start].time),
          Flag,
          risk[3],
        ],
        [
          "Peak",
          hr(all[win.peak].time),
          `${day(all[win.peak].time)}, index ${Math.round(top)}`,
          Zap,
          c,
        ],
        [
          "Over by",
          win.end + 1 < all.length ? hr(all[win.end + 1].time) : "Later",
          win.end + 1 < all.length
            ? day(all[win.end + 1].time)
            : "Past this forecast",
          ShieldCheck,
          risk[5],
        ],
      ] as const)
    : null;
  const quiet = days(all.map((x) => ({ ...x, swti: x.threat }))).slice(0, 4);

  return (
    <Stage draw={draw} className={d.root}>
      <div className={d.hero} style={tone(c)}>
        <span className={s.kick}>{win ? "Storm threat" : "Storm timing"}</span>
        <span className={`${s.big} ${d.word}`}>
          {win ? RISK[ri].label : "All clear"}
        </span>
        <span className={s.line}>
          {win
            ? `${day(all[win.start].time)} ${hr(all[win.start].time)} to ${
                day(all[win.end].time) === day(all[win.start].time)
                  ? ""
                  : `${day(all[win.end].time)} `
              }${hr(all[Math.min(all.length - 1, win.end)].time)}`
            : `Nothing organized for ${all.length} hours`}
        </span>
        {win && lead ? (
          <div className={d.pills}>
            <span className={s.pill} style={tone(c)}>
              <AlarmClock aria-hidden />
              {wait > 0
                ? `Starts in ${until(wait)}`
                : ms(win.peak) > now
                  ? `Peaks in ${until(ms(win.peak) - now)}`
                  : "Under way"}
            </span>
            <span className={s.pill} style={tone(haz[lead])}>
              {HAZ[lead].label} leads
            </span>
            {m.night && (
              <span className={s.pill} style={tone("#b9b4ff")}>
                <MoonStar aria-hidden /> Peaks after dark
              </span>
            )}
          </div>
        ) : (
          <p className={s.note}>
            No hour reaches Marginal, so there is nothing to plan around.
          </p>
        )}
      </div>
      <Box name="sky" className={d.sky} />
      <div className={`${s.cells} ${d.plan}`}>
        {plan
          ? plan.map(([k, v, sub, Icon, col], i) => (
              <div
                key={k}
                className={`${s.glass} ${s.cell}`}
                style={tone(col, { animationDelay: `${0.15 + i * 0.08}s` })}
              >
                <small>
                  <Icon aria-hidden /> {k}
                </small>
                <b>{v}</b>
                <em>{sub}</em>
              </div>
            ))
          : quiet.map((q, i) => (
              <div
                key={q.date}
                className={`${s.glass} ${s.cell}`}
                style={tone(risk[riskIndex(q.peak)], {
                  animationDelay: `${0.15 + i * 0.08}s`,
                })}
              >
                <small>
                  <ShieldCheck aria-hidden />{" "}
                  {i ? wday(q.date, "long") : "Today"}
                </small>
                <b>Quiet</b>
                <em>Top index {Math.round(q.peak)} of 100</em>
              </div>
            ))}
      </div>
      <div className={`${s.glass} ${d.haz}`} style={tone(c)}>
        {HAZARDS.map((k, row) => {
          const Icon = ICON[k];
          const j = all.reduce(
            (b, x, i) => (x.prob[k] > all[b].prob[k] ? i : b),
            0,
          );
          const v = Math.round(all[j].prob[k]);
          const max = Math.max(30, ...hours.map((x) => x.prob[k]));
          return (
            <div key={k} className={d.row} style={tone(haz[k])}>
              <small>
                <Icon aria-hidden /> {HAZ[k].label}
              </small>
              <b>{v}%</b>
              <em>
                {v > 0
                  ? `at ${hr(all[j].time)} ${day(all[j].time).toLowerCase()}`
                  : "no hour has a chance"}
              </em>
              <i
                data-box={row ? undefined : "axis"}
                className={d.strip}
                style={{
                  backgroundImage: `linear-gradient(90deg, ${hours
                    .map(
                      (x, i) =>
                        `${alpha(haz[k], x.prob[k] < 0.5 ? 0 : 0.1 + 0.9 * (x.prob[k] / max))} ${(((i + 0.5) / n) * 100).toFixed(2)}%`,
                    )
                    .join(", ")})`,
                }}
              />
            </div>
          );
        })}
      </div>
    </Stage>
  );
}
