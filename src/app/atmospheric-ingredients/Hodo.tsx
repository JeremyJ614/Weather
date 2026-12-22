"use client";

import type { Pastel } from "@/lib/ingredients/calc";
import s from "./Ing.module.css";

const HEIGHTS = ["Ground", "2,500 ft", "5,000 ft", "10,000 ft", "18,000 ft"];
const TONE: Pastel[] = ["rose", "coral", "peach", "yellow", "sky"];
const dir = (u: number, v: number) =>
  ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][
    Math.round((((Math.atan2(u, v) * 180) / Math.PI + 360) % 360) / 45) % 8
  ];

/** The wind at five heights, tip to tip (a hodograph): a long curve means shear and spin. */
export function Hodo({
  winds,
  move,
  tones,
}: {
  winds: [number, number][];
  move: [number, number];
  tones: Record<Pastel, string>;
}) {
  const top = Math.max(
    30,
    ...[...winds, move].map(([u, v]) => Math.hypot(u, v)),
  );
  const ring = top > 80 ? 40 : 20;
  const full = Math.ceil(top / ring) * ring;
  const k = 88 / full;
  const at = ([u, v]: [number, number]) => [100 + u * k, 100 - v * k];
  const pts = winds.map(at);
  const m = at(move);
  return (
    <div className={s.hodo}>
      <svg
        viewBox="0 0 200 200"
        role="img"
        aria-label={`Winds by height: ${winds.map(([u, v], i) => `${HEIGHTS[i]} ${Math.round(Math.hypot(u, v))} knots toward the ${dir(u, v)}`).join(", ")}`}
      >
        {Array.from({ length: full / ring }, (_, i) => (i + 1) * ring).map(
          (r) => (
            <g key={r}>
              <circle cx="100" cy="100" r={r * k} className={s.hodoRing} />
              <text x={102} y={100 - r * k + 8} className={s.hodoText}>
                {r}
              </text>
            </g>
          ),
        )}
        <path d="M100 8V192M8 100H192" className={s.hodoRing} />
        <polygon
          points={[m, ...pts].map((q) => q.join()).join(" ")}
          fill={tones.rose}
          opacity="0.1"
        />
        {pts.slice(1).map((q, i) => (
          <line
            key={i}
            x1={pts[i][0]}
            y1={pts[i][1]}
            x2={q[0]}
            y2={q[1]}
            stroke={tones[TONE[i + 1]]}
            className={s.hodoLine}
          />
        ))}
        {pts.map((q, i) => (
          <circle key={i} cx={q[0]} cy={q[1]} r="3.6" fill={tones[TONE[i]]} />
        ))}
        <circle cx={m[0]} cy={m[1]} r="5" className={s.hodoStorm} />
      </svg>
      <ul>
        {winds.map(([u, v], i) => (
          <li key={i}>
            <i style={{ background: tones[TONE[i]] }} />
            <span>{HEIGHTS[i]}</span>
            <b>
              {Math.round(Math.hypot(u, v) * 1.15078)} mph{" "}
              <small>{dir(-u, -v)}</small>
            </b>
          </li>
        ))}
        <li>
          <i className={s.stormDot} />
          <span>A storm would go</span>
          <b>
            {Math.round(Math.hypot(...move) * 1.15078)} mph{" "}
            <small>to {dir(...move)}</small>
          </b>
        </li>
      </ul>
    </div>
  );
}
