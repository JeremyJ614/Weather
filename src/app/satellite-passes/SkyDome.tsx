"use client";

import { useEffect, useRef, useState } from "react";
import { compassPoint } from "@/lib/sky/astro";
import type { Pass } from "@/lib/sky/passes";
import s from "./Passes.module.css";

/**
 * A pass drawn on the sky above you: the horizon as the outer ring, straight up in the middle,
 * north at the top. The part in sunlight is bright, the part in Earth's shadow is dashed, and a
 * dot flies the pass over and over (about six seconds for the whole pass).
 */
const R = 140;
const C = 160;
const at = (az: number, el: number) => {
  const r = ((90 - Math.max(0, el)) / 90) * R;
  return [
    C + r * Math.sin((az * Math.PI) / 180),
    C - r * Math.cos((az * Math.PI) / 180),
  ];
};
const hm = (t: number) =>
  new Date(t).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });

export function SkyDome({
  pass,
  color,
}: {
  pass: Pass;
  color: (k: string) => string;
}) {
  const [still] = useState(
    () =>
      typeof window !== "undefined" &&
      matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [run, setK] = useState(0);
  const raf = useRef(0);
  useEffect(() => {
    if (still) return;
    const t0 = performance.now();
    const step = (now: number) => {
      setK(((now - t0) / 6500) % 1.25);
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [pass, still]);
  const k = still ? 0.5 : run;

  const pts = pass.path.filter((p) => p.el >= 0);
  const seg: { lit: boolean; d: string }[] = [];
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = at(pts[i - 1].az, pts[i - 1].el);
    const [x1, y1] = at(pts[i].az, pts[i].el);
    const lit = pts[i].lit && pts[i - 1].lit;
    const last = seg[seg.length - 1];
    if (last && last.lit === lit)
      last.d += ` L${x1.toFixed(1)} ${y1.toFixed(1)}`;
    else
      seg.push({
        lit,
        d: `M${x0.toFixed(1)} ${y0.toFixed(1)} L${x1.toFixed(1)} ${y1.toFixed(1)}`,
      });
  }
  // Where the dot is now along the pass.
  const span = pass.set.t - pass.rise.t;
  const t = pass.rise.t + Math.min(1, k) * span;
  let j = pts.findIndex((p) => p.t >= t);
  if (j < 1) j = 1;
  const a = pts[j - 1];
  const b = pts[Math.min(j, pts.length - 1)];
  const f = b.t === a.t ? 0 : (t - a.t) / (b.t - a.t);
  const [dx, dy] = at(
    a.az + (((b.az - a.az + 540) % 360) - 180) * f,
    a.el + (b.el - a.el) * f,
  );
  const litNow = f < 0.5 ? a.lit : b.lit;
  const lit = color("lit");
  const iss = color("iss");
  const [px, py] = at(pass.peak.az, pass.peak.el);
  const [rx, ry] = at(pass.rise.az, 0);
  const [sx, sy] = at(pass.set.az, 0);
  return (
    <figure className={s.dome}>
      <svg
        viewBox="0 0 320 320"
        role="img"
        aria-label={`${pass.name} across the sky, rising in the ${compassPoint(pass.rise.az)} and setting in the ${compassPoint(pass.set.az)}`}
      >
        <defs>
          <radialGradient id="dome-sky" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="var(--surface)" />
            <stop offset="100%" stopColor="var(--bg)" />
          </radialGradient>
          <filter id="dome-glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="3.2" />
          </filter>
        </defs>
        <circle
          cx={C}
          cy={C}
          r={R}
          fill="url(#dome-sky)"
          stroke="var(--line)"
        />
        {[30, 60].map((e) => (
          <circle
            key={e}
            cx={C}
            cy={C}
            r={((90 - e) / 90) * R}
            fill="none"
            stroke="var(--line)"
            strokeDasharray="2 5"
          />
        ))}
        <line
          x1={C}
          y1={C - R}
          x2={C}
          y2={C + R}
          stroke="var(--line)"
          strokeDasharray="2 5"
        />
        <line
          x1={C - R}
          y1={C}
          x2={C + R}
          y2={C}
          stroke="var(--line)"
          strokeDasharray="2 5"
        />
        {(
          [
            ["N", C, C - R - 8],
            ["E", C + R + 10, C + 4],
            ["S", C, C + R + 16],
            ["W", C - R - 10, C + 4],
          ] as const
        ).map(([l, x, y]) => (
          <text key={l} x={x} y={y} textAnchor="middle" className={s.compass}>
            {l}
          </text>
        ))}
        <text x={C + 4} y={C - ((90 - 60) / 90) * R - 3} className={s.ring}>
          60°
        </text>
        <text x={C + 4} y={C - ((90 - 30) / 90) * R - 3} className={s.ring}>
          30°
        </text>
        {seg.map((q, i) =>
          q.lit ? (
            <g key={i}>
              <path
                d={q.d}
                fill="none"
                stroke={iss}
                strokeWidth={7}
                opacity={0.45}
                filter="url(#dome-glow)"
              />
              <path
                d={q.d}
                fill="none"
                stroke={lit}
                strokeWidth={2.6}
                strokeLinecap="round"
              />
            </g>
          ) : (
            <path
              key={i}
              d={q.d}
              fill="none"
              stroke={color("shade")}
              strokeWidth={2}
              strokeDasharray="4 5"
            />
          ),
        )}
        <circle cx={rx} cy={ry} r={4} fill={iss} />
        <circle
          cx={sx}
          cy={sy}
          r={4}
          fill="none"
          stroke={iss}
          strokeWidth={2}
        />
        <circle cx={px} cy={py} r={3} fill={lit} />
        <text x={px + 8} y={py - 6} className={s.tag}>
          {Math.round(pass.peak.el)}° · {hm(pass.peak.t)}
        </text>
        {k <= 1 && (
          <g>
            <circle
              cx={dx}
              cy={dy}
              r={12}
              fill={litNow ? iss : color("shade")}
              opacity={0.35}
              filter="url(#dome-glow)"
            />
            <circle
              cx={dx}
              cy={dy}
              r={5}
              fill={litNow ? lit : color("shade")}
            />
          </g>
        )}
      </svg>
      <figcaption>
        Rises {hm(pass.rise.t)} in the {compassPoint(pass.rise.az)} · highest{" "}
        {Math.round(pass.peak.el)}° in the {compassPoint(pass.peak.az)} · sets{" "}
        {hm(pass.set.t)} in the {compassPoint(pass.set.az)}. Bright line: in
        sunlight; dashed: in Earth&apos;s shadow (it vanishes there).
      </figcaption>
    </figure>
  );
}
