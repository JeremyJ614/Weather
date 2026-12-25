"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import type { Colors } from "@/lib/colors/pick";
import { useOwnColors } from "@/lib/colors/useOwnColors";
import { useUnits } from "@/features/units/store";
import { WxIcon } from "@/features/weather/WxIcon";
import { fmtTemp } from "@/lib/units";
import type { Hour } from "@/lib/weather/types";
import { css, paintsOf } from "../scales";
import { lineOf, paintWeek, weekOf } from "./range";
import s from "./RidgeWeek.module.css";

type Day = {
  key: string;
  name: string;
  from: number;
  to: number;
  hi: number;
  lo: number | null;
  short: string;
};

/** The week's days, with the hour of each high and of the low in the night after it. */
export function daysOf(hours: Hour[], tz: string): Day[] {
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: tz });
  const name = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    timeZone: tz,
  });
  const clock = new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    hourCycle: "h23",
    timeZone: tz,
  });
  const out: Day[] = [];
  const at = (i: number) => Number(clock.format(new Date(hours[i].start)));
  hours.forEach((h, i) => {
    const d = new Date(h.start);
    const key = date.format(d);
    if (out.at(-1)?.key !== key)
      out.push({
        key,
        name: name.format(d),
        from: i,
        to: i,
        hi: i,
        lo: null,
        short: h.short,
      });
    const day = out.at(-1)!;
    day.to = i;
    if (h.temp > hours[day.hi].temp) day.hi = i;
    if (at(i) >= 11 && at(i) <= 14) day.short = h.short;
  });
  // Nights run from evening to mid-morning, so a low belongs between two days.
  out.forEach((d, k) => {
    const next = out[k + 1];
    if (!next) return;
    let lo = d.to;
    for (
      let i = Math.max(d.hi, d.to - 5);
      i <= Math.min(next.to, next.from + 10);
      i++
    )
      if (hours[i].temp < hours[lo].temp) lo = i;
    d.lo = lo;
  });
  return out;
}

/**
 * Ridge Week (upgrade 10.3, owner's pick zzw12:6): seven days of temperature as a mountain range.
 * The skyline is the forecast, hour by hour; sliding a finger along it reads any hour.
 */
export function RidgeWeek({
  hours,
  tz,
  colors,
}: {
  hours: Hour[];
  tz: string;
  colors?: Colors;
}) {
  const u = useUnits();
  const own = useOwnColors(colors);
  const box = useRef<HTMLDivElement>(null);
  const art = useRef<HTMLCanvasElement>(null);
  const [i, setI] = useState<number | null>(null);
  const [on, setOn] = useState(false);
  const week = useMemo(() => weekOf(hours), [hours]);
  const days = useMemo(() => daysOf(hours, tz), [hours, tz]);
  const paints = useMemo(() => paintsOf(own), [own]);
  const when = useMemo(
    () =>
      new Intl.DateTimeFormat("en-US", {
        weekday: "long",
        hour: "numeric",
        timeZone: tz,
      }),
    [tz],
  );

  useEffect(() => {
    const el = box.current;
    const c = art.current;
    if (!el || !c) return;
    let live = true;
    let width = 0;
    let t = 0;
    const draw = () => {
      if (!el.clientWidth || el.clientWidth === width) return;
      width = el.clientWidth;
      const k = Math.min(2, devicePixelRatio || 1);
      const turn = ++t;
      const next = document.createElement("canvas");
      next.width = Math.min(1500, Math.round(width * k));
      next.height = Math.round((el.clientHeight / width) * next.width);
      void paintWeek(next, week, paints, () => live && turn === t).then(
        (ok) => {
          if (!ok || !live || turn !== t) return;
          [c.width, c.height] = [next.width, next.height];
          c.getContext("2d")!.drawImage(next, 0, 0);
          setOn(true);
        },
      );
    };
    const eye = new IntersectionObserver(
      (es) => {
        if (!es.some((e) => e.isIntersecting)) return;
        eye.disconnect();
        ro.observe(el);
      },
      { rootMargin: "500px" },
    );
    const ro = new ResizeObserver(draw);
    eye.observe(el);
    return () => {
      live = false;
      eye.disconnect();
      ro.disconnect();
    };
  }, [week, paints]);

  const temp = useMemo(() => lineOf(hours.map((h) => h.temp)), [hours]);
  const point = (e: PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    const k = Math.round(((e.clientX - r.left) / r.width) * (hours.length - 1));
    setI(Math.min(hours.length - 1, Math.max(0, k)));
  };
  const h = i == null ? null : hours[i];
  const warm = days.reduce((a, b) =>
    hours[b.hi].temp > hours[a.hi].temp ? b : a,
  );
  const nights = days.filter((d) => d.lo != null);
  const cold = nights.length
    ? nights.reduce((a, b) => (hours[b.lo!].temp < hours[a.lo!].temp ? b : a))
    : null;
  const pct = (v: number) => `${(v * 100).toFixed(2)}%`;
  const wide = (d: Day) => (d.to - d.from) / hours.length > 0.07;

  return (
    <div className={s.wrap}>
      <p className={s.lead}>
        {h
          ? `${when.format(new Date(h.start))}: ${fmtTemp(h.temp, u)}, ${h.short.toLowerCase()}${h.dewF == null ? "" : `, dew point ${fmtTemp(h.dewF, u)}`}${h.pop ? `, ${h.pop}% chance of rain or snow` : ""}.`
          : `Warmest ${long(hours[warm.hi], tz)}, ${fmtTemp(hours[warm.hi].temp, u)}.${cold ? ` Coldest ${long(hours[cold.lo!], tz)}, ${fmtTemp(hours[cold.lo!].temp, u)}.` : ""}`}
      </p>
      <div
        ref={box}
        className={s.box}
        data-on={on || undefined}
        data-no-edge
        role="slider"
        tabIndex={0}
        aria-label="The week's temperature, hour by hour"
        aria-valuemin={0}
        aria-valuemax={hours.length - 1}
        aria-valuenow={i ?? 0}
        aria-valuetext={
          h
            ? `${when.format(new Date(h.start))}, ${fmtTemp(h.temp, u)}, ${h.short}`
            : "Move to read an hour"
        }
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          point(e);
        }}
        onPointerMove={(e) =>
          (e.buttons || e.pointerType === "mouse") && point(e)
        }
        onPointerLeave={(e) => e.pointerType === "mouse" && setI(null)}
        onKeyDown={(e) => {
          const by = {
            ArrowRight: 1,
            ArrowLeft: -1,
            PageUp: 12,
            PageDown: -12,
          }[e.key];
          if (!by) return;
          e.preventDefault();
          setI(Math.min(hours.length - 1, Math.max(0, (i ?? 0) + by)));
        }}
      >
        <canvas ref={art} aria-hidden />
        <div className={s.names} aria-hidden>
          {days.map((d) => (
            <span
              key={d.key}
              data-slim={!wide(d) || undefined}
              style={{
                left: pct(week.x(d.from)),
                width: pct((d.to - d.from) / (hours.length - 1)),
              }}
            >
              {wide(d) && (
                <>
                  <WxIcon
                    short={d.short}
                    isDay
                    className={s.icon}
                    ink={s.ink}
                  />
                  <b>{d.name}</b>
                </>
              )}
            </span>
          ))}
        </div>
        {days.map((d) => (
          <span key={d.key} aria-hidden>
            {wide(d) && (
              <b
                className={s.hi}
                style={{
                  left: pct(week.x(d.hi)),
                  top: pct(week.y(hours[d.hi].temp)),
                  color: css(paints.temp(hours[d.hi].temp)),
                }}
              >
                {fmtTemp(hours[d.hi].temp, u)}
              </b>
            )}
            {d.lo != null && (
              <b
                className={s.lo}
                style={{
                  left: pct(week.x(d.lo)),
                  top: pct(week.y(hours[d.lo].temp)),
                }}
              >
                {fmtTemp(hours[d.lo].temp, u)}
              </b>
            )}
          </span>
        ))}
        {i != null && (
          <i
            className={s.line}
            style={{ transform: `translateX(${pct(week.x(i))})` }}
            aria-hidden
          >
            <i
              style={{
                top: pct(week.y(temp(i))),
                background: css(paints.temp(hours[i].temp)),
              }}
            />
          </i>
        )}
      </div>
      <p className={s.key}>
        <span>
          <i data-k="t" /> Skyline: temperature
        </span>
        <span>
          <i data-k="d" style={{ background: css(paints.part.dew) }} /> Near
          range: dew point. The closer they get, the damper the air.
        </span>
      </p>
    </div>
  );
}

/** "Monday afternoon", "Friday night". */
function long(h: Hour, tz: string) {
  const d = new Date(h.start);
  const hour = Number(
    new Intl.DateTimeFormat("en-US", {
      hour: "2-digit",
      hourCycle: "h23",
      timeZone: tz,
    }).format(d),
  );
  const day = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    timeZone: tz,
  }).format(d);
  return `${day} ${hour < 5 || hour >= 21 ? (hour < 5 ? "before dawn" : "night") : hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"}`;
}
