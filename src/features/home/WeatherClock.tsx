"use client";

import { useEffect, useRef, useState } from "react";
import { usePlaces } from "@/features/location/usePlaces";
import { useWeather } from "@/features/weather/useWeather";
import s from "./WeatherClock.module.css";

/*
 * The Weather Clock: the owner's Circular Calendar Display rebuilt for the app.
 * Three dials (weekday, month, date) turn to today around a live clock; the
 * weather now and the week's highs live in the dials' empty quarters.
 * Transform and opacity only; the clock hands are moved without re-rendering.
 */

const RANGE = 270;
const DAY_NAMES = "MON TUE WED THU FRI SAT SUN";
const MONTHS = "JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC";
const DAYS = Array.from({ length: 31 }, (_, i) =>
  String(i + 1).padStart(2, "0"),
).join(" ");
const BAR_COLORS = [
  "#FF3B30",
  "#FF9500",
  "#FFCC00",
  "#4CD964",
  "#5AC8FA",
  "#007AFF",
  "#5856D6",
];

type Dial = {
  id: string;
  size: number;
  text: string;
  /** Characters per item and number of items. */
  chars: number;
  items: number;
  color: string;
  preview: string;
  /** Letter count for the text spread (matches the original's lettering). */
  spread: number;
  textR: number;
  delay: number;
};

const DIALS: Dial[] = [
  {
    id: "dayname",
    size: 250,
    text: DAY_NAMES,
    chars: 3,
    items: 7,
    color: "#4CD964",
    preview: "WEEKDAY",
    spread: 28,
    textR: 103,
    delay: 1500,
  },
  {
    id: "month",
    size: 350,
    text: MONTHS,
    chars: 3,
    items: 12,
    color: "#5AC8FA",
    preview: "MONTH",
    spread: 48,
    textR: 153,
    delay: 1000,
  },
  {
    id: "day",
    size: 450,
    text: DAYS,
    chars: 2,
    items: 31,
    color: "#FF2D55",
    preview: "DATE",
    spread: 93,
    textR: 203,
    delay: 500,
  },
];

function turn(d: Dial, n: number) {
  const w = RANGE / d.items;
  return 135 - w / 2 - w * (n - 1);
}

/** Where a dial's empty quarter ends up once it has turned to today (degrees clockwise from 12). */
const gapAngle = (d: Dial, n: number) =>
  (((180 + turn(d, n)) % 360) + 360) % 360;

const O = 235;
const polar = (r: number, deg: number): [number, number] => {
  const a = (deg * Math.PI) / 180;
  return [O + r * Math.sin(a), O - r * Math.cos(a)];
};
/** An arc a label reads along: clockwise on the top half, flipped on the bottom so it's never upside down. */
function textArc(r: number, g: number, half: number) {
  const top = g < 90 || g > 270;
  const [x0, y0] = polar(r, top ? g - half : g + half);
  const [x1, y1] = polar(r, top ? g + half : g - half);
  return `M${x0.toFixed(1)} ${y0.toFixed(1)} A${r} ${r} 0 0 ${top ? 1 : 0} ${x1.toFixed(1)} ${y1.toFixed(1)}`;
}
const upright = (g: number) => (g > 90 && g < 270 ? g + 180 : g);

type Now = {
  temp: number;
  short: string;
  hi?: number;
  lo?: number;
  rain: number;
};

/**
 * The weather now and the week's highs, living in the clock's own empty quarters (owner's sketch,
 * Fix it List #44): today's conditions read along the date dial's gap, the seven highs stand as
 * glowing bars in the month dial's gap. Both follow the gaps as the dials turn day to day.
 */
function GapWidgets({
  show,
  dateGap,
  monthGap,
  now,
  highs,
  hi,
  lo,
  empty,
}: {
  show: boolean;
  dateGap: number;
  monthGap: number;
  now: Now | null;
  highs: { temp: number; day: string; name: string }[];
  hi: number;
  lo: number;
  empty: string;
}) {
  const rainArc = (() => {
    const half = 42;
    const a0 = dateGap - half;
    const a1 = a0 + (2 * half * Math.min(100, now?.rain ?? 0)) / 100;
    const [x0, y0] = polar(223, a0);
    const [x1, y1] = polar(223, a1);
    return a1 - a0 < 0.5 ? null : `M${x0} ${y0} A223 223 0 0 1 ${x1} ${y1}`;
  })();
  const step = 11.5;
  return (
    <svg
      className={`${s.gaps} ${show ? s.in : ""}`}
      viewBox="0 0 470 470"
      aria-hidden={!now}
    >
      <defs>
        <path id="wc-now1" d={textArc(214, dateGap, 42)} />
        <path id="wc-now2" d={textArc(195, dateGap, 42)} />
      </defs>
      <path
        d={(() => {
          const [x0, y0] = polar(223, dateGap - 42);
          const [x1, y1] = polar(223, dateGap + 42);
          return `M${x0} ${y0} A223 223 0 0 1 ${x1} ${y1}`;
        })()}
        className={s.gapTrack}
      />
      {rainArc && <path d={rainArc} className={s.gapRain} />}
      {now ? (
        <g
          role="img"
          aria-label={`Now ${now.temp}°, ${now.short}. High ${now.hi ?? "unknown"}°, low ${now.lo ?? "unknown"}°, rain ${now.rain}%`}
        >
          <text className={s.gapNow} dominantBaseline="central">
            <textPath href="#wc-now1" startOffset="50%" textAnchor="middle">
              <tspan className={s.gapTemp}>{now.temp}°</tspan>
              <tspan dx="6">{now.short.toUpperCase()}</tspan>
            </textPath>
          </text>
          <text className={s.gapMeta} dominantBaseline="central">
            <textPath href="#wc-now2" startOffset="50%" textAnchor="middle">
              <tspan fill="#FF9500">H {now.hi ?? "–"}°</tspan>
              <tspan dx="6" fill="#5AC8FA">
                L {now.lo ?? "–"}°
              </tspan>
              <tspan dx="6" fill="#7cc4ff">
                RAIN {now.rain}%
              </tspan>
            </textPath>
          </text>
        </g>
      ) : (
        <text className={s.gapMeta} dominantBaseline="central">
          <textPath href="#wc-now1" startOffset="50%" textAnchor="middle">
            {empty}
          </textPath>
        </text>
      )}
      {highs.length > 0 && (
        <g role="list" aria-label="Seven-day highs">
          {highs.map((p, i) => {
            const a = monthGap + (i - (highs.length - 1) / 2) * step;
            const f = hi === lo ? 0.6 : (p.temp - lo) / (hi - lo);
            const len = 4 + f * 12;
            const [bx0, by0] = polar(145, a);
            const [bx1, by1] = polar(145 + len, a);
            const [tx, ty] = polar(168, a);
            const [dx, dy] = polar(136.5, a);
            const c = BAR_COLORS[i % BAR_COLORS.length];
            return (
              <g
                key={p.name + i}
                role="listitem"
                aria-label={`${p.name}: ${p.temp}°`}
                style={{ transitionDelay: `${i * 70}ms` }}
                className={s.gapBar}
              >
                <line
                  x1={bx0}
                  y1={by0}
                  x2={bx1}
                  y2={by1}
                  stroke={c}
                  style={{ filter: `drop-shadow(0 0 3px ${c})` }}
                />
                <text
                  x={tx}
                  y={ty}
                  className={s.gapHi}
                  transform={`rotate(${upright(a)} ${tx} ${ty})`}
                  textAnchor="middle"
                  dominantBaseline="central"
                >
                  {p.temp}
                </text>
                <text
                  x={dx}
                  y={dy}
                  className={s.gapDay}
                  transform={`rotate(${upright(a)} ${dx} ${dy})`}
                  textAnchor="middle"
                  dominantBaseline="central"
                >
                  {p.day}
                </text>
              </g>
            );
          })}
        </g>
      )}
    </svg>
  );
}

function RingText({
  text,
  spread,
  span,
  r,
  lit,
  color,
  className,
}: {
  text: string;
  spread: number;
  span: number;
  r: number;
  lit?: [number, number];
  color?: string;
  className: string;
}) {
  const step = span / spread;
  return (
    <div className={className} aria-hidden>
      {[...text].map((ch, i) => {
        const on = lit && i >= lit[0] && i < lit[1];
        return (
          <span
            key={i}
            style={{
              transform: `rotate(${-span / 2 + step * (i + 1)}deg) translateY(-${r}px)`,
              color: on ? color : undefined,
              textShadow: on ? `0 0 10px ${color}` : undefined,
            }}
          >
            {ch}
          </span>
        );
      })}
    </div>
  );
}

export function WeatherClock() {
  const { active } = usePlaces();
  const { data: w } = useWeather(active);
  const [today, setToday] = useState<{
    dow: number;
    day: number;
    month: number;
  } | null>(null);
  const [phase, setPhase] = useState(0);
  // Hidden until the first layout pass, so a visitor never sees the arc labels before they sit on the dials.
  const [ready, setReady] = useState(false);
  const hands = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    const d = new Date();
    const dow = d.getDay() || 7;
    const raf = requestAnimationFrame(() => setReady(true));
    const t0 = setTimeout(
      () => setToday({ dow, day: d.getDate(), month: d.getMonth() + 1 }),
      0,
    );
    const timers = [500, 1000, 1500, 2000].map((ms, i) =>
      setTimeout(() => setPhase(i + 1), ms),
    );
    const tick = () => {
      const n = new Date();
      const sec = n.getSeconds() * 6;
      const min = n.getMinutes() * 6 + n.getSeconds() / 10;
      const hr = (n.getHours() % 12) * 30 + n.getMinutes() / 2;
      [hr, min, sec].forEach((deg, i) => {
        const el = hands.current[i];
        if (el) el.style.transform = `rotate(${deg}deg)`;
      });
    };
    tick();
    const iv = setInterval(tick, 1000);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(t0);
      timers.forEach(clearTimeout);
      clearInterval(iv);
    };
  }, []);

  const pick = (d: Dial) =>
    d.id === "day" ? today?.day : d.id === "month" ? today?.month : today?.dow;
  const shown = (d: Dial) =>
    phase >= (d.id === "day" ? 1 : d.id === "month" ? 2 : 3);

  const now = w?.hourly[0];
  const rain = w
    ? Math.max(0, ...w.hourly.slice(0, 12).map((h) => h.pop ?? 0))
    : null;
  const highs = (w?.daily ?? []).filter((p) => p.isDay).slice(0, 7);
  const lows = (w?.daily ?? []).filter((p) => !p.isDay);
  const hi = Math.max(...highs.map((p) => p.temp));
  const lo = Math.min(...highs.map((p) => p.temp));

  return (
    <section className={s.section} aria-label="Today">
      <div className={s.aura} aria-hidden />
      <p className={s.kicker}>
        <span aria-hidden />
        {active ? active.label : "Weather Clock"}
      </p>

      <div className={`${s.stage} ${ready ? s.ready : ""}`}>
        <div className={s.scale}>
          <div className={s.ticks} aria-hidden />
          {DIALS.map((d) => {
            const n = pick(d);
            const lit: [number, number] | undefined = n
              ? [(d.chars + 1) * (n - 1), (d.chars + 1) * (n - 1) + d.chars]
              : undefined;
            return (
              <div
                key={d.id}
                className={s.dial}
                style={{
                  width: d.size,
                  height: d.size,
                  ["--glow" as string]: d.color,
                }}
              >
                <div className={s.back} />
                <div
                  className={s.ring}
                  style={{
                    transform: `rotate(${shown(d) && n ? turn(d, n) : 0}deg)`,
                  }}
                >
                  <RingText
                    className={`${s.preview} ${shown(d) ? s.out : ""}`}
                    text={d.preview}
                    spread={d.preview.length}
                    span={(d.preview.length * 19 * 57.3) / d.textR}
                    r={d.textR}
                  />
                  <RingText
                    className={`${s.text} ${shown(d) ? s.in : ""}`}
                    text={d.text}
                    spread={d.spread}
                    span={RANGE}
                    r={d.textR}
                    lit={lit}
                    color={d.color}
                  />
                </div>
              </div>
            );
          })}

          <div className={s.center}>
            <RingText
              className={`${s.centerText} ${phase >= 4 ? s.out : ""}`}
              text="SSWX"
              spread={4}
              span={84}
              r={52}
            />
            <div className={`${s.face} ${phase >= 4 ? s.in : ""}`}>
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  ref={(el) => {
                    hands.current[i] = el;
                  }}
                  className={s.handBox}
                >
                  <i className={[s.hour, s.minute, s.second][i]} />
                </div>
              ))}
              <i className={s.pin} />
            </div>
          </div>
          {today && (
            <GapWidgets
              show={phase >= 4}
              dateGap={gapAngle(DIALS[2], today.day)}
              monthGap={gapAngle(DIALS[1], today.month)}
              now={
                now
                  ? {
                      temp: now.temp,
                      short: now.short,
                      hi: highs[0]?.temp,
                      lo: lows[0]?.temp,
                      rain: rain ?? 0,
                    }
                  : null
              }
              highs={highs.map((p) => ({
                temp: p.temp,
                day: new Date(p.start).toLocaleDateString("en-US", {
                  weekday: "narrow",
                }),
                name: p.name,
              }))}
              hi={hi}
              lo={lo}
              empty={active ? "Loading…" : "Set a place"}
            />
          )}
        </div>
      </div>
    </section>
  );
}
