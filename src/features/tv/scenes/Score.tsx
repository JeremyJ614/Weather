"use client";

import { useEffect, useState } from "react";
import { useFeed, useScene } from "../core";
import s from "./Score.module.css";

type Comp = {
  key: string;
  label: string;
  cap: number;
  score: number;
  color: string;
  desc: string;
};
export type Con = {
  total: number;
  band: { label: string; color: string; min: number };
  bands: { min: number; label: string; color: string }[];
  drivers: string;
  components: Comp[];
  alertCount: number;
  spc: string | null;
};

const SWEEP = 270;
const R = 44;
const C = 50;

/** Score to angle: each band gets an equal slice of the dial, so a quiet day still moves it. */
function angleOf(score: number, bands: Con["bands"]) {
  const n = bands.length;
  for (let i = 0; i < n; i++) {
    const lo = bands[i].min;
    const hi = bands[i + 1]?.min ?? lo * 1.4;
    if (score < hi || i === n - 1) {
      const f = Math.min(1, Math.max(0, (score - lo) / (hi - lo)));
      return ((i + f) / n) * SWEEP;
    }
  }
  return SWEEP;
}
const pt = (deg: number, r = R) => {
  const a = ((deg - SWEEP / 2) * Math.PI) / 180;
  return [C + r * Math.sin(a), C - r * Math.cos(a)];
};
const arc = (a0: number, a1: number, r = R) => {
  const [x0, y0] = pt(a0, r);
  const [x1, y1] = pt(a1, r);
  return `M${x0} ${y0} A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}`;
};

/** The SSWXCon score as a broadcast graphic: a lit dial and what makes it up, in bold rows. */
export default function Score() {
  const ctx = useScene();
  const { data } = useFeed<Con>("/api/sswxcon", 120_000);
  useEffect(() => {
    if (data) ctx.done();
    // ctx.done is stable for this scene
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);
  return data ? <ScoreView data={data} /> : null;
}

/**
 * The graphic alone (W6B): the TV and Social Corner screen, and the SSWXCon page's Active Score
 * tab, which hosts it in a `tv` container of its own (`className` trims the TV header room).
 */
export function ScoreView({
  data,
  className,
}: {
  data: Con;
  className?: string;
}) {
  const [go, setGo] = useState(false);
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setGo(true), 450);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    if (!go) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const s0 = performance.now();
    let raf = 0;
    const step = () => {
      const k = reduce ? 1 : Math.min(1, (performance.now() - s0) / 2000);
      setShown(data.total * (1 - Math.pow(1 - k, 3)));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [go, data]);
  const n = data.bands.length;
  const slice = SWEEP / n;
  const ang = angleOf(data.total, data.bands);
  const lit = data.bands.findIndex(
    (b) => b === data.band || b.label === data.band.label,
  );
  const comps = [...data.components].sort((a, b) => b.score - a.score);
  return (
    <div
      className={className ? `${s.wrap} ${className}` : s.wrap}
      style={{ ["--b" as string]: data.band.color }}
    >
      <div className={s.gauge}>
        <div className={s.halo} />
        <svg viewBox="0 0 100 100" aria-hidden>
          <path
            d={arc(0, SWEEP, R)}
            fill="none"
            stroke="rgb(255 255 255 / 0.06)"
            strokeWidth="7"
            strokeLinecap="round"
          />
          {data.bands.map((b, i) => (
            <path
              key={b.label}
              className={s.seg}
              data-on={go && i <= lit ? "" : undefined}
              style={{
                ["--c" as string]: b.color,
                transitionDelay: `${i * 160}ms`,
              }}
              d={arc(i * slice + 0.8, (i + 1) * slice - 0.8, R)}
              fill="none"
              stroke={b.color}
              strokeWidth="5"
              strokeLinecap="round"
            />
          ))}
          {Array.from({ length: 28 }, (_, i) => {
            const [x0, y0] = pt((i / 27) * SWEEP, 37.5);
            const [x1, y1] = pt((i / 27) * SWEEP, i % 3 === 0 ? 34.5 : 36);
            return (
              <line
                key={i}
                x1={x0}
                y1={y0}
                x2={x1}
                y2={y1}
                stroke="rgb(255 255 255 / 0.28)"
                strokeWidth="0.4"
              />
            );
          })}
          <g
            className={s.needle}
            style={{
              transform: `rotate(${go ? ang - SWEEP / 2 : -SWEEP / 2}deg)`,
            }}
          >
            <path
              d="M50 8 L51.6 18 L48.4 18 Z"
              fill={data.band.color}
              style={{ filter: `drop-shadow(0 0 2px ${data.band.color})` }}
            />
            <circle cx="50" cy="6.8" r="1.4" fill="#fff" />
          </g>
        </svg>
        <div className={s.center}>
          <small>SSWXCON</small>
          <span className={s.num}>{Math.round(shown)}</span>
          <span className={s.band}>{data.band.label}</span>
          <span className={s.of}>
            {data.alertCount} alerts · SPC {data.spc ?? "none"}
          </span>
        </div>
      </div>
      <div className={s.side}>
        <div className={s.head}>What makes it up</div>
        <div className={s.rows}>
          {comps.slice(0, 7).map((c, i) => (
            <div
              key={c.key}
              className={s.row}
              data-zero={c.score ? undefined : ""}
              style={{
                ["--c" as string]: c.color,
                animationDelay: `${0.35 + i * 0.09}s`,
              }}
            >
              <i />
              <span>
                <b>{c.label}</b>
                <small>{c.desc}</small>
                <span className={s.bar}>
                  <i
                    style={{
                      transform: `scaleX(${go ? Math.min(1, c.score / c.cap) : 0})`,
                      transitionDelay: `${0.5 + i * 0.09}s`,
                    }}
                  />
                </span>
              </span>
              <span className={s.pts}>
                {Math.round(c.score * 10) / 10}
                <small>/{c.cap}</small>
              </span>
            </div>
          ))}
        </div>
        <p className={s.drivers}>{data.drivers}</p>
      </div>
    </div>
  );
}
