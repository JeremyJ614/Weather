"use client";

import {
  useRef,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { CountUp } from "@/features/dashboard/widgets/CountUp";
import { angleOf, HEAT_STOPS, SWEEP, START, valueAt } from "@/lib/fx/dial";
import s from "./Dial.module.css";

const SIZE = 250;
const C = SIZE / 2;
const R = 100;

const polar = (deg: number, r = R) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [C + r * Math.cos(a), C + r * Math.sin(a)] as const;
};
const arc = (a0: number, a1: number, r = R) => {
  const [x0, y0] = polar(a0, r);
  const [x1, y1] = polar(a1, r);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
};

/**
 * A glowing dial for setting a threshold: a 270 degree arc, a knob you drag around the ring, and
 * rolling digits. It is a real slider for keyboards and screen readers (arrows, Home, End, Page
 * keys). 250 px wide so it holds on a small phone. Reusable for any number: temperature, wind,
 * air quality, rain.
 */
export function Dial({
  value,
  min,
  max,
  step = 1,
  onChange,
  unit,
  eyebrow,
  word,
  stops = HEAT_STOPS,
  label,
  children,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  unit: string;
  eyebrow: string;
  /** The word under the number ("Comfortable"). */
  word: string;
  stops?: string[];
  label: string;
  children?: ReactNode;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const a = angleOf(value, min, max);
  const [kx, ky] = polar(a);
  const gid = `dial-${stops
    .join("")
    .replace(/[^a-z0-9]/gi, "")
    .slice(0, 20)}`;

  const at = (e: PointerEvent) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    onChange(
      valueAt(
        e.clientX - (r.left + r.width / 2),
        e.clientY - (r.top + r.height / 2),
        min,
        max,
        step,
      ),
    );
  };
  const key = (e: KeyboardEvent) => {
    const big = (max - min) / 10;
    const d =
      e.key === "ArrowRight" || e.key === "ArrowUp"
        ? step
        : e.key === "ArrowLeft" || e.key === "ArrowDown"
          ? -step
          : e.key === "PageUp"
            ? big
            : e.key === "PageDown"
              ? -big
              : e.key === "Home"
                ? min - value
                : e.key === "End"
                  ? max - value
                  : 0;
    if (!d) return;
    e.preventDefault();
    onChange(
      Math.min(max, Math.max(min, Math.round((value + d) / step) * step)),
    );
  };

  const ticks = Array.from({ length: 28 }, (_, i) => {
    const deg = START + (SWEEP * i) / 27;
    const [x0, y0] = polar(deg, 80);
    const [x1, y1] = polar(deg, i % 3 ? 85 : 89);
    return { x0, y0, x1, y1, on: deg <= a };
  });

  return (
    <div className={s.dial}>
      <svg
        ref={ref}
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        className={s.svg}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={`${value}${unit}, ${word}`}
        onKeyDown={key}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          at(e);
        }}
        onPointerMove={(e) => e.buttons && at(e)}
      >
        <defs>
          <linearGradient id={gid} x1="0" y1="1" x2="1" y2="0">
            {stops.map((c, i) => (
              <stop key={i} offset={i / (stops.length - 1)} stopColor={c} />
            ))}
          </linearGradient>
          <filter id={`${gid}-g`} x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="5" />
          </filter>
        </defs>
        <path d={arc(START, START + SWEEP)} className={s.track} />
        {a > START + 0.5 && (
          <>
            <path
              d={arc(START, a)}
              stroke={`url(#${gid})`}
              className={s.glow}
              filter={`url(#${gid}-g)`}
            />
            <path d={arc(START, a)} stroke={`url(#${gid})`} className={s.arc} />
          </>
        )}
        {ticks.map((t, i) => (
          <line
            key={i}
            x1={t.x0}
            y1={t.y0}
            x2={t.x1}
            y2={t.y1}
            className={t.on ? s.tickOn : s.tick}
          />
        ))}
        <g
          className={s.knobG}
          style={{ transform: `translate(${kx}px, ${ky}px)` }}
        >
          <circle r="17" className={s.knobHalo} />
          <circle r="11" className={s.knob} />
        </g>
      </svg>
      <div className={s.center} aria-hidden>
        <small>{eyebrow}</small>
        <b>
          <CountUp value={value} ms={350} />
          <i>{unit}</i>
        </b>
        <small className={s.word}>{word}</small>
      </div>
      {children}
    </div>
  );
}
