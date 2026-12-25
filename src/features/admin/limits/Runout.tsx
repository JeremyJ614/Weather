"use client";

import { useRef, useState } from "react";
import type { Point } from "@/lib/ops/forecast";
import { amount, type Unit } from "./units";
import s from "./Limits.module.css";

const at = (d: string) => Date.parse(`${d}T12:00:00Z`);
const say = (t: number, far: boolean) =>
  new Date(t).toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "short",
    ...(far ? { year: "numeric" } : { day: "numeric" }),
  });

/**
 * What was used (the solid line), where it goes at today's pace (dashed), and the free limit at the
 * top. Slide a finger along it to read any day.
 */
export function Runout({
  past,
  ahead,
  limit,
  unit,
  label,
}: {
  past: Point[];
  ahead: Point[];
  limit: number;
  unit: Unit;
  label: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [f, setF] = useState<number | null>(null);
  const t0 = at(past[0].day);
  const now = at(ahead[0].day);
  const t1 = Math.max(at(ahead[1].day), now + 864e5);
  const top = Math.max(limit, ahead[1].v);
  const X = (t: number) => ((t - t0) / Math.max(1, t1 - t0)) * 100;
  // The top tenth is left for the limit's own label.
  const Y = (v: number) => 100 - (v / top) * 88;
  const line = past
    .map(
      (p, i) =>
        `${i ? "L" : "M"}${X(at(p.day)).toFixed(2)} ${Y(p.v).toFixed(2)}`,
    )
    .join("");
  const nx = X(now);
  const far = t1 - t0 > 300 * 864e5;
  const hits = ahead[1].v >= limit * 0.999;
  const read = (x: number) => {
    const t = t0 + (x / 100) * (t1 - t0);
    if (t > now) {
      const k = (t - now) / Math.max(1, t1 - now);
      return { t, v: ahead[0].v + (ahead[1].v - ahead[0].v) * k, guess: true };
    }
    const p = past.reduce((a, b) =>
      Math.abs(at(b.day) - t) < Math.abs(at(a.day) - t) ? b : a,
    );
    return { t: at(p.day), v: p.v, guess: false };
  };
  const tip = f === null ? null : read(f);
  const point = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    setF(Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100)));
  };
  return (
    <figure className={s.chart}>
      <div
        ref={box}
        className={s.plot}
        role="img"
        aria-label={label}
        onPointerDown={point}
        onPointerMove={(e) =>
          (e.pointerType === "mouse" || f !== null) && point(e)
        }
        onPointerLeave={() => setF(null)}
        onPointerUp={(e) => e.pointerType !== "mouse" && setF(null)}
        onPointerCancel={() => setF(null)}
      >
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <path className={s.limit} d={`M0 ${Y(limit)}H100`} />
          <path className={s.area} d={`${line}L${nx} 100L0 100Z`} />
          <path
            className={s.guess}
            d={`M${nx} ${Y(ahead[0].v)}L100 ${Y(ahead[1].v)}`}
          />
          <path className={s.line} d={line} />
          {tip && <path className={s.cross} d={`M${X(tip.t)} 8V100`} />}
        </svg>
        <span className={s.cap} style={{ top: `${Y(limit)}%` }}>
          free up to {amount(limit, unit)}
        </span>
        <i
          className={s.dot}
          style={{ left: `${nx}%`, top: `${Y(ahead[0].v)}%` }}
        />
        {hits && (
          <i
            className={s.hit}
            style={{ left: "100%", top: `${Y(ahead[1].v)}%` }}
          />
        )}
        {tip && (
          <span
            className={s.tip}
            style={{
              left: `${Math.min(80, Math.max(20, X(tip.t)))}%`,
              top: `${Math.max(16, Y(tip.v) - 12)}%`,
            }}
          >
            <b>
              {tip.guess && "about "}
              {amount(tip.v, unit)}
            </b>{" "}
            {say(tip.t, far && tip.guess)}
          </span>
        )}
      </div>
      <figcaption>
        <span>{say(t0, false)}</span>
        {nx > 12 && nx < 80 && (
          <span className={s.today} style={{ left: `${nx}%` }}>
            Today
          </span>
        )}
        <span>{nx >= 80 ? "Today" : say(t1, far)}</span>
      </figcaption>
    </figure>
  );
}
